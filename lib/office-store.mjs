import {randomUUID} from 'node:crypto';
import {completionFromRecord,completionKey,knownCompletion,validateCompletion} from './completions.mjs';
import {globalChatTimeline} from './chat-history.mjs';
import {checkedImageAttachments,requireMessageAttachments,sameAttachments,pruneImageAttachments} from './image-attachments.mjs';
import {isPipelineEditCommand} from './pipeline-edit-command.mjs';

export const OFFICE_STATE_PATH='office/state-v2.json';
export const OFFICE_RETENTION=Object.freeze({recentLimit:20,archiveDays:30});
const receiptRank={pending:0,planning:1,queued:2,uncertain:2.5,delivered:3,failed:4,expired:4,replied:5};
export class OfficeStorageError extends Error {
 constructor(code,message,status=503){super(message);this.name='OfficeStorageError';this.code=code;this.status=status;}
}
// Compressed HTTP representations can expose a weak ETag. Never strip W/ and
// pretend it is strong; the version must come from an identity-encoded read.
export function requireStrongETag(etag){
 if(typeof etag!=='string'||!etag.trim()||/^W\//i.test(etag))throw new OfficeStorageError('STORAGE_VALIDATOR','Office storage version could not be verified. Retry shortly.');
 return etag;
}
export function newOfficeState(messages=[],completed={},completions=[]){
 return {version:2,revision:randomUUID(),queueRevision:randomUUID(),updatedAt:new Date().toISOString(),messages,completed,completions};
}
export function checkedState(value){
 if(!value)throw new OfficeStorageError('STORAGE_MIGRATION_REQUIRED','Office storage is being upgraded. Try again shortly.');
 if(value.version!==2||!Array.isArray(value.messages)||!value.completed||typeof value.completed!=='object'||typeof value.queueRevision!=='string')throw new OfficeStorageError('STORAGE_INVALID','Office storage needs attention. Your requests have not been discarded.');
 if(value.completions!==undefined){
  try{if(!Array.isArray(value.completions)||new Set(value.completions.map(item=>item.id)).size!==value.completions.length)throw Error();for(const item of value.completions)validateCompletion(item);}catch{throw new OfficeStorageError('STORAGE_INVALID','Office output history needs attention. Existing records were kept.');}
 }
 if(value.expired!==undefined&&(!value.expired||typeof value.expired!=='object'||Array.isArray(value.expired)||Object.entries(value.expired).some(([key,flag])=>flag!==true||!/^(scheduler|outreach|contacts|manager|designer|proposal|jenn|research)-\d+$/.test(key))))throw new OfficeStorageError('STORAGE_INVALID','Office review history needs attention. Existing records were kept.');
 try{checkedImageAttachments(value);}catch{throw new OfficeStorageError('STORAGE_INVALID','Office image history needs attention. Existing records were kept.');}
 return value;
}
/** Retry only an ETag conflict. A successful write is the sole commit point. */
export async function atomicOfficeUpdate(adapter,mutate,{attempts=8,sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms))}={}){
 for(let attempt=0;attempt<attempts;attempt++){
  const current=await adapter.read();
  const state=structuredClone(checkedState(current?.value));
  const result=mutate(state),pruned=pruneOfficeHistory(state);
  if(result?.changed===false&&!pruned.changed)return result.value;
  // Keep global Recent20 and every unreviewed/inflight task. Only reviewed
  // archive content past30days expires; acknowledgement tombstones survive.
  state.revision=randomUUID();state.updatedAt=new Date().toISOString();
  if(Buffer.byteLength(JSON.stringify(state))>8*1024*1024)throw new OfficeStorageError('STORAGE_CAPACITY','Office history needs maintenance before accepting more work.');
  try{await adapter.write(state,current.etag);return result?.value;}
  catch(error){if(!adapter.isConflict(error))throw error;if(attempt===attempts-1)throw new OfficeStorageError('STORAGE_BUSY','Office storage is busy. Retry this request.');await sleep(Math.min(250,15*2**attempt)+Math.floor(Math.random()*20));}
 }
}
export function queueOfficeMessage(state,message,requireManagerParent=false,bridgeReady=true){
 const existing=state.messages.find(m=>m.id===message.id);
 if(existing){
  if(existing.agentId!==message.agentId||existing.prompt!==message.prompt||existing.parentId!==message.parentId||!sameAttachments(existing.attachments,message.attachments))throw new OfficeStorageError('MESSAGE_ID_CONFLICT','Message ID already used',409);
  return {changed:false,value:{message:existing,created:false}};
 }
 if(!bridgeReady)throw new OfficeStorageError('BRIDGE_OFFLINE','Mac bridge offline. Open Codex and try again.');
 if(requireManagerParent&&!state.messages.some(m=>m.id===message.parentId&&m.agentId==='manager'))throw new OfficeStorageError('MANAGER_REQUEST_REQUIRED','Manager request required',403);
 requireMessageAttachments(state,message);
 state.messages.push(message);state.queueRevision=randomUUID();
 return {value:{message,created:true}};
}
export function saveOfficeReceipt(state,id,receipt){
 const index=state.messages.findIndex(m=>m.id===id);
 if(index<0)throw new OfficeStorageError('MESSAGE_NOT_FOUND','Unknown message',404);
 const current=state.messages[index];
 // A delayed queued/delivered HTTP request must never erase a finished reply.
 if((receiptRank[receipt.status]??-1)<(receiptRank[current.status]??0))return {changed:false,value:{ok:true}};
 const next={...current,...receipt};
 if(JSON.stringify(next)===JSON.stringify(current))return {changed:false,value:{ok:true}};
 state.messages[index]=next;
 return {value:{ok:true}};
}
export function saveOfficeReview(state,key){
 if(state.completed[key])return {changed:false,value:{ok:true,id:key}};
 state.completed[key]=true;return {value:{ok:true,id:key}};
}

export function officeCompletions(state){
 const result=new Map((state.completions||[]).filter(item=>!state.expired?.[item.id]).map(item=>[item.id,{...item}])),matches=new Map();
 for(const message of state.messages){
  if(message.status!=='replied'||typeof message.reply!=='string')continue;
  const at=message.completionAt||message.repliedAt,key=completionKey(message.agentId,at);if(!key||state.expired?.[key])continue;
  const ids=matches.get(key)||[];ids.push(message.id);matches.set(key,ids);
  // Legacy receipts are retained output evidence when no canonical session
  // ending has arrived. The archive always wins over a truncated old receipt.
  if(message.completionAt&&!result.has(key)){
   const item=completionFromRecord(message.agentId,{type:'event_msg',timestamp:at,payload:{type:'task_complete',last_agent_message:message.reply}});
   if(item)result.set(key,item);
  }
 }
 for(const [key,ids] of matches)if(ids.length===1&&result.has(key))result.get(key).messageId=ids[0];
 return [...result.values()].sort((a,b)=>Date.parse(a.at)-Date.parse(b.at)||a.id.localeCompare(b.id));
}
export function mergeOfficeCompletions(state,records){
 const normalized=records.map(item=>validateCompletion(item)),byId=new Map((state.completions||[]).map(item=>[item.id,validateCompletion(item)]));let changed=false;
 for(const item of normalized){
  if(state.expired?.[item.id])continue;
  const old=byId.get(item.id);
  if(old&&JSON.stringify(old)!==JSON.stringify(item))throw new OfficeStorageError('COMPLETION_CONFLICT','An archived output has conflicting content. Existing history was kept.',409);
  if(!old){byId.set(item.id,item);changed=true;}
 }
 if(changed)state.completions=[...byId.values()].sort((a,b)=>Date.parse(a.at)-Date.parse(b.at)||a.id.localeCompare(b.id));
 return {changed,value:{ok:true,accepted:normalized.map(item=>item.id),changed}};
}
export function acknowledgeKnownCompletion(state,key,snapshot){
 if(state.completed[key])return saveOfficeReview(state,key);
 const match=/^([a-z]+)-(\d+)$/.exec(key),at=match&&new Date(Number(match[2])).toISOString();
 if(!match||!knownCompletion(snapshot,match[1],at,officeCompletions(state)))throw new OfficeStorageError('COMPLETION_NOT_FOUND','This task is not in the retained completion history. Refresh and try again.',409);
 return saveOfficeReview(state,key);
}

export function validateBulkReview(value){
 const invalid=()=>{throw new OfficeStorageError('REVIEW_INPUT','Choose valid task IDs for this review action.',400);};
 if(!value||typeof value!=='object'||Array.isArray(value)||!['archive','reviews'].includes(value.action)||Object.keys(value).some(key=>!['action','agentId','ids'].includes(key))||!Array.isArray(value.ids)||!value.ids.length||value.ids.length>10000)return invalid();
 if(value.action==='archive'?!completionKey(value.agentId,'1970-01-01T00:00:00.000Z'):value.agentId!==undefined)return invalid();
 const ids=[];
 for(const id of value.ids){
  if(typeof id!=='string')return invalid();
  const match=/^(scheduler|outreach|contacts|manager|designer|proposal|jenn|research)-(\d{1,16})$/.exec(id),time=match&&Number(match[2]);
  if(!match||!Number.isSafeInteger(time)||!Number.isFinite(new Date(time).getTime())||completionKey(match[1],new Date(time).toISOString())!==id||value.action==='archive'&&match[1]!==value.agentId)return invalid();
  ids.push(id);
 }
 return {action:value.action,...(value.action==='archive'?{agentId:value.agentId}:{}),ids:[...new Set(ids)]};
}
export function acknowledgeSelectedReviews(state,value){
 const input=validateBulkReview(value),history=officeCompletions(state),known=new Map(history.map(item=>[item.id,item]));
 // Compute the archive boundary from the state used by this CAS attempt, not
 // the client's older view. Never expand the captured list to new arrivals.
 const recent=input.action==='archive'?globalChatTimeline(state.messages,history).slice(-OFFICE_RETENTION.recentLimit):[];
 const recentOutputs=new Set(recent.filter(row=>row.id.startsWith('output-')).map(row=>row.id.slice(7))),recentMessages=new Set(recent.map(row=>row.messageId).filter(Boolean));
 const inflight=new Set(state.messages.filter(message=>message.status!=='replied').map(message=>completionKey(message.agentId,message.completionAt||message.repliedAt)).filter(Boolean));
 const acknowledged=[],alreadyDone=[],skipped=[],mark=[];
 for(const id of input.ids){
  if(state.completed[id]===true||state.expired?.[id]===true){acknowledged.push(id);alreadyDone.push(id);continue;}
  const item=known.get(id);
  if(!item){skipped.push({id,reason:'unavailable'});continue;}
  if(recentOutputs.has(id)||item.messageId&&recentMessages.has(item.messageId)){skipped.push({id,reason:'recent'});continue;}
  if(inflight.has(id)){skipped.push({id,reason:'inflight'});continue;}
  acknowledged.push(id);mark.push(id);
 }
 // Validation and eligibility are complete before mutating the acknowledgement
 // ledger. No source status, pending command or output body is changed here.
 for(const id of mark)state.completed[id]=true;
 return {changed:mark.length>0,value:{ok:true,action:input.action,...(input.agentId?{agentId:input.agentId}:{}),acknowledged,alreadyDone,skipped}};
}

export function officeHistoryExpiry(state,now=Date.now()){
 const history=officeCompletions(state),recent=globalChatTimeline(state.messages,history).slice(-OFFICE_RETENTION.recentLimit),cutoff=now-OFFICE_RETENTION.archiveDays*86400000;
 const protectedMessages=new Set(recent.map(row=>row.messageId).filter(Boolean)),protectedOutputs=new Set(recent.filter(row=>row.id.startsWith('output-')).map(row=>row.id.slice(7)));
 const messagesByOutput=new Map();
 for(const message of state.messages){const id=completionKey(message.agentId,message.completionAt||message.repliedAt);if(id){const entries=messagesByOutput.get(id)||[];entries.push(message);messagesByOutput.set(id,entries);}}
 // A generic chat completion/Mark done is not a source-write receipt. Keep
 // unresolved edits indefinitely; the compact operation ledger survives normal
 // reviewed-chat expiry to prevent request-ID replay after thirty days.
 const oldReviewedMessage=(message,id)=>(!isPipelineEditCommand(message)||Boolean(state.pipelineEdits?.[message.id]?.receipt))&&message.status==='replied'&&state.completed[id]===true&&!protectedMessages.has(message.id)&&Date.parse(message.createdAt)<cutoff&&Date.parse(message.completionAt||message.repliedAt)<cutoff;
 const outputIds=new Set(history.filter(item=>state.completed[item.id]===true&&Date.parse(item.at)<cutoff&&!protectedOutputs.has(item.id)&&(messagesByOutput.get(item.id)||[]).every(message=>oldReviewedMessage(message,item.id))).map(item=>item.id));
 const messageIds=new Set(state.messages.filter(message=>{const id=completionKey(message.agentId,message.completionAt||message.repliedAt);return id&&(outputIds.has(id)||state.expired?.[id])&&oldReviewedMessage(message,id);}).map(message=>message.id));
 return {outputIds,messageIds};
}
export function pruneOfficeHistory(state,now=Date.now()){
 const {outputIds,messageIds}=officeHistoryExpiry(state,now),imagesChanged=pruneImageAttachments(state,messageIds,now);if(!outputIds.size&&!messageIds.size)return {changed:imagesChanged};
 state.completions=(state.completions||[]).filter(item=>!outputIds.has(item.id));state.messages=state.messages.filter(message=>!messageIds.has(message.id));
 state.expired={...state.expired};for(const id of outputIds)state.expired[id]=true;
 return {changed:true,outputs:outputIds.size,messages:messageIds.size};
}
