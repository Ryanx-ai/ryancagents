import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {readFile,writeFile,rename} from 'node:fs/promises';
import {commandInput,messageText} from '../lib/game-state.mjs';
import {normalizeMessageText} from '../lib/message-content.mjs';
import {planWithCodex} from './manager.mjs';
import {randomUUID,createHash} from 'node:crypto';
import {RequestBackoff,responseError} from './backoff.mjs';
import {prepareImageAttachments,cleanLocalImageAttachments} from './image-attachments.mjs';
import {IMAGE_BRIDGE_CAPABILITY} from '../lib/image-attachments.mjs';
import {isPipelineEditCommand,PIPELINE_EDIT_CAPABILITY} from '../lib/pipeline-edit-command.mjs';
export const commandLifetime=command=>isPipelineEditCommand(command)?Infinity:command.source==='vercel-spending'?7*86400000:3600000;
const run=promisify(execFile);
export const MAX_RELAY_REPLY_BYTES=1024*1024;
export const RELAY_REQUEST_TIMEOUT_MS=20000;
export const RECEIPT_RETRY_MS=300000;
const receiptFingerprint=receipt=>createHash('sha256').update(JSON.stringify(receipt)).digest('hex');
const individualReceiptError=error=>[400,404,409,413,422].includes(error?.status);
const unconfirmedDispatchReply='The Mac could not confirm delivery to Codex. Check the original chat before retrying; this request will not be sent again automatically.';
const dispatchReplies=Object.freeze({
 'codex-missing':'The Mac could not find Codex. Open Codex and check the bridge setup. This request was not automatically retried.',
 'codex-denied':'The Mac could not access Codex. Check the app permissions and bridge setup before retrying. This request was not automatically retried.',
 timeout:unconfirmedDispatchReply,
 'delivery-unconfirmed':unconfirmedDispatchReply,
 'resume-unconfirmed':'Codex accepted the queued message, but the Mac could not confirm resuming its chat. Open the original Codex chat to check before retrying. This message will not be queued again automatically.',
});
function clearDispatchReply(entry){
 const diagnostic=dispatchReplies[entry.dispatchDiagnostic?.reason];
 if(typeof diagnostic==='string'&&entry.reply===diagnostic&&!entry.repliedAt&&!entry.completionAt)delete entry.reply;
}
function dispatchDiagnostic(error){
 const code=['ENOENT','EACCES','EPERM','ETIMEDOUT','ERR_CHILD_PROCESS_STDIO_MAXBUFFER'].includes(error?.code)?error.code:null;
 const signal=['SIGTERM','SIGKILL','SIGINT'].includes(error?.signal)?error.signal:null;
 const reason=code==='ENOENT'?'codex-missing':['EACCES','EPERM'].includes(code)?'codex-denied':error?.killed||code==='ETIMEDOUT'?'timeout':'delivery-unconfirmed';
 return {at:new Date().toISOString(),reason,...(code?{code}:{}),...(signal?{signal}:{}),...(Number.isInteger(error?.code)&&error.code>=0&&error.code<=255?{exitCode:error.code}:{})};
}
function resumeWarning(result){
 const failed=/\b(fail(?:ed|ure)?|unable|cannot|could not|not running|unavailable|timed out)\b/i;
 const resume=/\bresum(?:e|ing)\b/i;
 const lines=value=>typeof value==='string'?value.slice(0,128*1024).split(/\r?\n/):[];
 return lines(result?.stderr).some(line=>resume.test(line)&&(failed.test(line)||/\bwarn(?:ing)?\b/i.test(line)))||lines(result?.stdout).some(line=>resume.test(line)&&failed.test(line)&&/\bwarn(?:ing)?\b/i.test(line));
}
const recordText=record=>{try{return messageText(record);}catch{return null;}};
const entryPrompt=entry=>entry.dispatchPrompt||entry.prompt;
const userRecordKey=record=>typeof record.payload?.id==='string'?`item:${record.payload.id}`:Number.isFinite(record.ordinal)?`ordinal:${record.ordinal}`:`${record.type}:${record.timestamp}`;
const setReply=(entry,text)=>{
 // Keep the full answer in the private journal. An oversized server receipt is
 // an explicit failure, never a silently shortened successful answer.
 entry.reply=normalizeMessageText(String(text||''));
 entry.replyStorageError=Buffer.byteLength(entry.reply,'utf8')>MAX_RELAY_REPLY_BYTES?'The complete reply exceeds the dashboard’s 1 MiB storage limit. It remains in the original Codex chat or private Mac journal; no shortened reply was stored.':null;
 entry.status=entry.replyStorageError?'failed':'replied';
};
export class PromptRelay {
 constructor(config,journalPath,runner=run,planner=planWithCodex){this.config=config;this.path=journalPath;this.run=runner;this.plan=planner;this.entries={};this.pending=new Map();this.observations=new Map();this.historyObservations=new Map();this.nextRecoveryAt=0;this.queueBackoff=new RequestBackoff();this.receiptBackoff=new RequestBackoff();}
 async load(){
  try{this.entries=JSON.parse(await readFile(this.path,'utf8'));}catch(e){if(e.code!=='ENOENT')throw e;}
  for(const item of Object.values(this.entries)){
   if(item.status==='preparing'){item.status='failed';item.reply='Image preparation was interrupted before anything was queued. Send a new request with the images to try again.';item.dirty=true;}
   if(['dispatching','planning'].includes(item.status)){item.status='uncertain';item.dirty=true;}
   // The unmapped Manager has no session turn. Its persisted completed plan and
   // exact completedAt are the original completion evidence, including legacy
   // journals written before receipt timings were added.
   if(item.agentId==='manager'&&item.status==='replied'&&!item.matchedAt&&!item.completionAt&&typeof item.plan?.summary==='string'&&Array.isArray(item.plan?.assignments)&&typeof item.completedAt==='string'&&Number.isFinite(Date.parse(item.completedAt))&&Date.parse(item.completedAt)<=Date.now()+60000){item.completionAt=item.completedAt;item.repliedAt||=item.completedAt;item.dirty=true;}
  }
 }
 async save(){const data=JSON.stringify(this.entries);this.saveChain=(this.saveChain||Promise.resolve()).catch(()=>{}).then(async()=>{await writeFile(this.path+'.tmp',data,{mode:0o600});await rename(this.path+'.tmp',this.path);});return this.saveChain;}
 async request(method,body,query){
  const url=new URL('/api/messages',this.config.url);if(query)url.search=new URLSearchParams(query).toString();
  const conditional=method==='GET'&&query?.queue==='1',recover=conditional&&query?.recover==='1';
  const controller=new AbortController(),label=`Message relay ${method}`;
  let timer,expired=false;
  const timeout=Object.assign(new Error(`${label} timed out after 20 seconds`),{code:'RELAY_TIMEOUT',method});
  const deadline=new Promise((_,reject)=>{timer=setTimeout(()=>{expired=true;controller.abort();reject(timeout);},RELAY_REQUEST_TIMEOUT_MS);});
  // Race the complete response lifecycle, not just response headers. Some
  // transports/body readers can stall even after their signal was aborted.
  const operation=(async()=>{
   const response=await fetch(url,{method,headers:{Authorization:`Bearer ${this.config.bridgeKey}`,'Content-Type':'application/json','X-Office-Capabilities':IMAGE_BRIDGE_CAPABILITY,'X-Office-Pipeline-Edits':PIPELINE_EDIT_CAPABILITY,...(conditional&&!recover&&this.queueETag?{'If-None-Match':this.queueETag}:{})},...(body?{body:JSON.stringify(body)}:{}),signal:controller.signal});
   if(conditional&&response.status===304)return {response,result:{unchanged:true}};
   if(!response.ok)throw await responseError(response,label);
   return {response,result:await response.json()};
  })();
  let response,result;
  try{({response,result}=await Promise.race([operation,deadline]));}
  catch(error){
   if(expired)throw timeout;
   if(Number.isInteger(error?.status))throw error;
   throw Object.assign(new Error(`${label} ${error instanceof SyntaxError?'returned invalid JSON':'request failed'}`),{code:'RELAY_REQUEST_FAILED',method});
  }finally{clearTimeout(timer);}
  // Do not retain a validator until its body was successfully decoded. Keep it
  // in memory only. A timed-out body's late completion cannot update it.
  if(conditional&&response.status!==304)this.queueETag=response.headers.get('etag')||undefined;
  return result;
 }
 async dispatch(command){
  const input=commandInput(command);if(this.entries[input.id])return;
  // Authenticated queue GET is the lightweight online preflight. A recovered
  // local pending command cannot wake Network after a failed cloud read, and
  // waiting behind a long dispatch requires another fresh successful tick.
  if(command.source==='pipeline-edit'&&(!isPipelineEditCommand(command)||!this.lastQueueSuccessAt||Date.now()-Date.parse(this.lastQueueSuccessAt)>20000))return;
  if(input.agentId==='manager'&&!this.config.agents.some(a=>a.id==='manager'&&a.threadId)){
   if(this.managerTask)return;
   this.entries[input.id]={...input,createdAt:command.createdAt,pickedUpAt:new Date().toISOString(),status:'planning',dirty:true};await this.save();
   if(Date.now()-Date.parse(command.createdAt)>commandLifetime(command)){this.entries[input.id].status='expired';await this.save();return;}
   this.managerTask=this.runManager(input).catch(()=>{console.error('Manager journal could not be saved. Check the local bridge.');}).finally(()=>{this.managerTask=null;});return;
  }
  const agent=this.config.agents.find(a=>a.id===input.agentId);if(!agent?.threadId||!this.config.codexPath)throw new Error('Codex relay not configured');
  const expired=Date.now()-Date.parse(command.createdAt)>commandLifetime(command);
  this.entries[input.id]={...input,createdAt:command.createdAt,pickedUpAt:new Date().toISOString(),status:expired?'expired':input.attachments?.length?'preparing':'dispatching',dirty:true};await this.save();
  if(expired)return;
  if(input.attachments?.length){
   try{
    const prepared=await prepareImageAttachments(this.config,this.path,input),entry=this.entries[input.id];entry.dispatchPrompt=prepared.prompt;entry.status='dispatching';await this.save();
   }catch{
    const entry=this.entries[input.id];entry.status='failed';entry.reply='The images could not be prepared on the Mac. Nothing was queued to Codex. Send a new request with the images to try again.';entry.attachmentFailure={at:new Date().toISOString(),reason:'preparation-failed'};entry.dirty=true;await this.save();return;
   }
  }
  // At-most-once dispatch: a crash or ambiguous CLI result is never auto-retried.
  try{
   const result=await this.run(this.config.codexPath,['queue','--thread',agent.threadId,'--message',entryPrompt(this.entries[input.id]),'--resume'],{timeout:45000,maxBuffer:128*1024,env:{...process.env},windowsHide:true});
   const entry=this.entries[input.id];entry.queuedAt=new Date().toISOString();
   if(resumeWarning(result)){
    entry.dispatchDiagnostic={at:entry.queuedAt,reason:'resume-unconfirmed'};
    if(entry.status==='dispatching'){entry.status='uncertain';entry.reply=dispatchReplies['resume-unconfirmed'];}
   }else if(entry.status==='dispatching')entry.status='queued';
  }catch(error){
   const entry=this.entries[input.id];entry.dispatchDiagnostic=dispatchDiagnostic(error);
   if(entry.status==='dispatching'){
    entry.status='uncertain';
    entry.reply=dispatchReplies[entry.dispatchDiagnostic.reason];
   }
  }
  this.entries[input.id].dirty=true;await this.save();
 }
 async runManager(input){
  const entry=this.entries[input.id];
  try{
   const history=Object.values(this.entries).filter(e=>e.agentId==='manager'&&e.id!==input.id).slice(-5).map(e=>({request:e.prompt,response:e.reply||null}));
   const plan=await this.plan(this.config,input.prompt,{office:this.context,conversation:history});
   entry.plan=plan;entry.assignments=plan.assignments.map(a=>({...a,id:new Date().toISOString().slice(0,10).replaceAll('-','')+'-'+randomUUID()}));await this.save();
   for(const assignment of entry.assignments){await this.request('POST',{...assignment,parentId:input.id});assignment.queued=true;await this.save();}
   const names={scheduler:'Inbox Ryan',outreach:'Outreach Ryan',contacts:'Network Ryan',designer:'Designer Ryan',proposal:'Pipeline Ryan',jenn:'Secretary Jenn',research:'Research Ryan'};
   setReply(entry,plan.summary+(entry.assignments.length?'\n\n'+entry.assignments.map(a=>`→ ${names[a.agentId]}: ${a.prompt}`).join('\n\n'):''));
   entry.repliedAt=new Date().toISOString();if(entry.status==='replied'){entry.completedAt=entry.repliedAt;entry.completionAt=entry.completedAt;}entry.dirty=true;await this.save();
  }catch{entry.status='uncertain';entry.reply='I could not confirm the full request. Check the agent chats before retrying.';entry.dirty=true;await this.save();}
 }
 managerState(){const entries=Object.values(this.entries).filter(e=>e.agentId==='manager').sort((a,b)=>Date.parse(b.createdAt)-Date.parse(a.createdAt));const latest=entries[0];const completed=entries.find(e=>e.completedAt);return {id:'manager',status:latest?.status==='planning'?'working':latest?.status==='uncertain'?'waiting':'idle',activity:latest?.status==='planning'?'Planning next steps':latest?.status==='uncertain'?'Waiting for input':completed?'Work session finished':'Ready for the next task',updatedAt:latest?.completedAt||latest?.createdAt||null,completedAt:completed?.completedAt||null,result:latest?.reply?Buffer.from(latest.reply).subarray(0,4000).toString('utf8'):null};}
 historyRecord(agentId,record){
  const at=Date.parse(record?.timestamp);if(typeof record?.timestamp!=='string'||!Number.isFinite(at)||at>Date.now()+60000)return;
  const payload=record.payload||{},turnId=typeof payload.turn_id==='string'?payload.turn_id:null;
  let history=this.historyObservations.get(agentId);
  if(!history){history={turnId:null,turnAt:0,links:new Map()};this.historyObservations.set(agentId,history);}
  // Backfill has its own context so parsing an old file cannot redirect a live
  // prompt. Link only exact journal input timestamps and the enclosing turn.
  if((record.type==='turn_context'||record.type==='event_msg'&&payload.type==='task_started')&&turnId&&at>=history.turnAt){history.turnId=turnId;history.turnAt=at;return;}
  if(record.type==='event_msg'&&['task_complete','turn_aborted'].includes(payload.type)&&turnId){
   for(const link of history.links.values())if(link.turns.has(turnId)&&at>=Date.parse(link.matchedAt))link.completions.set(`${turnId}:${record.timestamp}:${payload.type}`,{turnId,at:record.timestamp,kind:payload.type,result:payload.last_agent_message});
   if(history.turnId===turnId&&at>=history.turnAt){history.turnId=null;history.turnAt=at;}return;
  }
  const text=recordText(record);if(text?.role!=='user'||at<history.turnAt)return;
  const owner=turnId||history.turnId;if(!owner)return;
  // Count every claimant, including already linked receipts, before selecting.
  // The old identical-prompt bug can give several entries the same matchedAt.
  const matches=Object.values(this.entries).filter(e=>e.agentId===agentId&&e.matchedAt===record.timestamp&&entryPrompt(e).trim()===text.text.trim());
  if(matches.length!==1||matches[0].completionAt||!['replied','delivered','uncertain'].includes(matches[0].status))return;
  const entry=matches[0];let link=history.links.get(entry.id);
  if(!link){link={matchedAt:entry.matchedAt,prompt:entry.prompt,turns:new Set(),recordKeys:new Set(),recordTypes:new Set(),completions:new Map()};history.links.set(entry.id,link);}
  link.turns.add(owner);link.recordKeys.add(userRecordKey(record));link.recordTypes.add(record.type);
 }
 finishHistory(agentId){
  const history=this.historyObservations.get(agentId);this.historyObservations.delete(agentId);if(!history)return 0;
  let linked=0;
  for(const [id,link] of history.links){
   const entry=this.entries[id];if(!entry||!['replied','delivered','uncertain'].includes(entry.status)||entry.completionAt||entry.matchedAt!==link.matchedAt||entry.prompt!==link.prompt||link.turns.size!==1||link.completions.size>1)continue;
   const turnId=link.turns.values().next().value,ending=link.completions.values().next().value;
   if(entry.matchedTurnId&&entry.matchedTurnId!==turnId||entry.status==='replied'&&ending?.kind!=='task_complete')continue;
   const before=JSON.stringify(entry);
   entry.matchedTurnId=turnId;entry.matchedUserKey||=link.recordKeys.values().next().value;
   entry.matchedRecordKeys=[...new Set([...(entry.matchedRecordKeys||[]),...link.recordKeys])];
   entry.matchedRecordTypes=[...new Set([...(entry.matchedRecordTypes||[]),...link.recordTypes])];
   if(entry.status==='replied')entry.completionAt=ending.at;
   else{
    entry.deliveredAt||=entry.matchedAt;
    if(ending?.kind==='task_complete'){
     setReply(entry,ending.result);entry.completionAt=ending.at;
     const replyAt=entry.finalObservedAt||entry.repliedAt;
     entry.repliedAt=Date.parse(replyAt)>=Date.parse(entry.matchedAt)&&Date.parse(replyAt)<=Date.parse(ending.at)?replyAt:ending.at;
    }else if(ending?.kind==='turn_aborted'){
     entry.status='failed';entry.reply='The Codex turn was interrupted. Check the original chat before deciding whether to retry.';
    }else{entry.status='delivered';clearDispatchReply(entry);}
   }
   if(JSON.stringify(entry)!==before){entry.dirty=true;linked++;}
  }
  return linked;
 }
 observe(agentId,record){
  const at=Date.parse(record?.timestamp);if(typeof record?.timestamp!=='string'||!Number.isFinite(at)||at>Date.now()+60000)return;
  const payload=record.payload||{},turnId=typeof payload.turn_id==='string'?payload.turn_id:null;
  let observed=this.observations.get(agentId)||{turnId:null,turnAt:0,userWindow:null};
  // Actual session messages omit turn_id; task_started/turn_context establish
  // their owning turn. An older context cannot rebind a newer conversation.
  if((record.type==='turn_context'||record.type==='event_msg'&&payload.type==='task_started')&&at>=observed.turnAt){
   if(turnId!==observed.turnId)observed={turnId,turnAt:at,userWindow:null};
   this.observations.set(agentId,observed);return;
  }
  const candidates=Object.values(this.entries).filter(e=>e.agentId===agentId&&['dispatching','queued','delivered','uncertain'].includes(e.status)&&at>=Date.parse(e.createdAt));
  const matchesTurn=e=>e.matchedAt&&at>=Date.parse(e.matchedAt)&&(turnId?e.matchedTurnId===turnId:observed.turnId?e.matchedTurnId===observed.turnId:!e.matchedTurnId&&e.matchedUserKey===observed.userWindow);
  if(record.type==='event_msg'&&['task_complete','turn_aborted'].includes(payload.type)){
   for(const e of candidates.filter(matchesTurn)){
    if(payload.type==='turn_aborted'){
     e.status='failed';e.reply='The Codex turn was interrupted. Check the original chat before deciding whether to retry.';
    }else{
     setReply(e,payload.last_agent_message);e.repliedAt=e.finalObservedAt&&Date.parse(e.finalObservedAt)<=at?e.finalObservedAt:record.timestamp;e.completionAt=record.timestamp;
    }
    e.dirty=true;
   }
   // An unrelated untagged ending establishes no observation boundary. In
   // particular it cannot suppress an earlier valid user record during replay.
   const closesObserved=turnId?turnId===observed.turnId:!!observed.turnId||!!observed.userWindow;
   if(closesObserved&&at>=observed.turnAt){observed={turnId:null,turnAt:at,userWindow:null};this.observations.set(agentId,observed);}
   return;
  }
  const text=recordText(record);if(!text||at<observed.turnAt)return;
  if(text.role==='user'){
   const prompt=text.text.trim();if(!prompt)return;
   if(turnId&&turnId!==observed.turnId)observed={turnId,turnAt:at,userWindow:null};
   const key=userRecordKey(record);
   const existing=Object.values(this.entries).find(e=>e.agentId===agentId&&entryPrompt(e).trim()===prompt&&(e.matchedUserKey===key||e.matchedRecordKeys?.includes(key)));
   if(existing){observed.userWindow=existing.matchedUserKey;this.observations.set(agentId,observed);return;}
   // Older logs may contain both event_msg and response_item for one input.
   // Each representation can bind once, rather than consuming the next copy of
   // an identical queued prompt. Separate same-kind items remain distinct.
   const mirror=observed.turnId&&candidates.find(e=>e.matchedTurnId===observed.turnId&&entryPrompt(e).trim()===prompt&&e.matchedRecordTypes&&!e.matchedRecordTypes.includes(record.type));
   if(mirror){mirror.matchedRecordKeys.push(key);mirror.matchedRecordTypes.push(record.type);mirror.dirty=true;observed.userWindow=mirror.matchedUserKey;this.observations.set(agentId,observed);return;}
   observed.userWindow=key;this.observations.set(agentId,observed);
   const e=candidates.filter(e=>!e.matchedAt&&entryPrompt(e).trim()===prompt).sort((a,b)=>Date.parse(a.createdAt)-Date.parse(b.createdAt))[0];
   if(e){e.matchedAt=record.timestamp;e.deliveredAt=record.timestamp;e.matchedTurnId=observed.turnId;e.matchedUserKey=key;e.matchedRecordKeys=[key];e.matchedRecordTypes=[record.type];e.status='delivered';clearDispatchReply(e);e.dirty=true;}
  }else if(text.role==='assistant'){
   // Keep the final-answer time, but wait for the matching task_complete before
   // issuing a completion receipt. That exact timestamp joins the durable output.
   for(const e of candidates.filter(matchesTurn)){e.finalObservedAt=record.timestamp;e.dirty=true;}
  }
 }
 receipt(e){return {id:e.id,status:e.status,reply:e.replyStorageError||e.reply||null,pickedUpAt:e.pickedUpAt,queuedAt:e.queuedAt,deliveredAt:e.deliveredAt,repliedAt:e.repliedAt,completionAt:e.completionAt};}
 flushReceipts(){
  if(this.receiptTask)return this.receiptTask;
  if(!this.receiptBackoff.ready())return Promise.resolve();
  const dirty=Object.values(this.entries).filter(e=>e.dirty&&!['dispatching','preparing'].includes(e.status)&&!(e.receiptFailure?.retryAt>Date.now()&&e.receiptFailure.fingerprint===receiptFingerprint(this.receipt(e))));
  if(!dirty.length)return Promise.resolve();
  this.receiptTask=(async()=>{
   // Recovery can enrich many old receipts at once. Bound competing CAS writes
   // and stop starting new ones on failure; unstarted entries remain dirty.
   // Keep the single-flight guard until every active write/save has settled.
   let next=0,failure=null;
   const worker=async()=>{
    while(!failure&&next<dirty.length){
     const e=dirty[next++],receipt=this.receipt(e);
     try{
      await this.request('PATCH',receipt);
      if(JSON.stringify(this.receipt(e))===JSON.stringify(receipt))e.dirty=false;
      delete e.receiptFailure;
      await this.save();
     }catch(error){
      if(individualReceiptError(error)){
       // A rejected old receipt must not starve unrelated valid replies. Keep
       // its journal data and retry later (or immediately if its receipt changes).
       e.receiptFailure={status:error.status,at:new Date().toISOString(),retryAt:Date.now()+RECEIPT_RETRY_MS,fingerprint:receiptFingerprint(receipt)};
       try{await this.save();}catch(saveError){failure??={error:saveError};}
       console.error(`Message relay PATCH HTTP ${error.status}; receipt retained for retry.`);
      }else failure??={error};
     }
    }
   };
   await Promise.all(Array.from({length:Math.min(4,dirty.length)},worker));
   if(failure)throw failure.error;
   this.receiptBackoff.success();
  })().catch(error=>{this.receiptBackoff.fail(error);throw error;}).finally(()=>{this.receiptTask=null;});
  return this.receiptTask;
 }
 async tick(){
  try {
   if(!this.queueBackoff.ready())return;
   const recovery=Date.now()>=this.nextRecoveryAt;
   const response=await this.request('GET',undefined,{queue:'1',revision:this.queueRevision||'',...(recovery?{recover:'1'}:{})});
   if(response.retainedImageMessages)try{await cleanLocalImageAttachments(this.path,response.retainedImageMessages);}catch{console.error('Private image cleanup deferred; unrelated messages continue.');}
   this.queueBackoff.success();this.lastQueueSuccessAt=new Date().toISOString();
   if(!response.unchanged){
    // A complete authenticated queue response is authoritative membership.
    // In particular, an explicitly reviewed source edit must not survive in
    // this local pending cache after the server closes its source attempt.
    this.pending=new Map((response.messages||[]).filter(command=>command.status==='pending').map(command=>[command.id,command]));
    this.queueRevision=response.revision;
   }
   if(recovery)this.nextRecoveryAt=Date.now()+60000;
   for(const [id,command] of this.pending){await this.dispatch(command);if(this.entries[id])this.pending.delete(id);}
  }catch(error){this.lastQueueFailureAt=new Date().toISOString();this.queueBackoff.fail(error);throw error;}finally{
   // Kick off receipts promptly, but a stalled upload must not hold queue
   // polling hostage. The bridge's receipt loop shares this same guarded task.
   void this.flushReceipts().catch(()=>{});
  }
 }
}
