import {completionKey} from './completions.mjs';
import {normalizeMessageText} from './message-content.mjs';

export const PROMPT_VISIBILITY_KEY='ryan-prompt-visibility-v1';
export const RECENT_CHAT_LIMIT=20;
export const ARCHIVE_RENDER_BATCH=50;
const modes=new Set(['expanded','collapsed','hidden']);
const validId=id=>typeof id==='string'&&!['__proto__','constructor','prototype'].includes(id)&&/^[a-zA-Z0-9._:-]{1,180}$/.test(id);
const stamp=at=>Number.isFinite(Date.parse(at))?Date.parse(at):0;

// Identity, not text, joins an archived output to its delivery receipt. Two
// different tasks are allowed to produce exactly the same response.
const sameTimeOrder=(a,b)=>a.kind===b.kind?a.id.localeCompare(b.id):a.kind==='prompt'?-1:1;
// Parse timestamps once, rather than once for every comparison in the sort.
const sortedTimeline=entries=>entries.map(entry=>({entry,time:stamp(entry.at)})).sort((a,b)=>a.time-b.time||sameTimeOrder(a.entry,b.entry)).map(item=>item.entry);
function timelineEntries(agentId,messages=[],history=[],completions=[],current=null,expired={}) {
 const outputs=new Map();
 for(const item of history){
  if(item.agentId!==agentId||!['completed','waiting'].includes(item.kind))continue;
  const id=completionKey(item.agentId,item.at);if(!id)continue;
  if(expired[id])continue;
  outputs.set(id,{id:`output-${id}`,agentId,kind:'output',outputKind:item.kind,at:item.at,text:item.result||'',title:item.title||'Agent response',completionId:id,completedAt:item.at,messageId:item.messageId,done:false});
 }
 for(const row of completions){
  if(row.agentId!==agentId||expired[row.id])continue;
  const existing=outputs.get(row.id);
  outputs.set(row.id,{...existing,id:`output-${row.id}`,agentId,kind:'output',outputKind:existing?.outputKind||row.kind||'completed',at:row.completedAt,text:existing?.text||row.result||'',title:row.title||existing?.title||'Completed task',completionId:row.id,completedAt:row.completedAt,done:row.done});
 }
 // Attention timestamps describe status, not result provenance. A later tool
 // error/approval must not turn a previous task's result into a new reply.
 // Actual waiting outputs arrive in the durable history above.
 const linkedMessages=new Set([...outputs.values()].map(item=>item.messageId).filter(Boolean));
 const outputTimes=new Set([...outputs.values()].map(item=>stamp(item.at)));
 const entries=[];
 for(const message of messages){
  if(message.agentId!==agentId)continue;
  entries.push({id:`prompt-${message.id}`,agentId,messageId:message.id,kind:'prompt',at:message.createdAt,text:message.prompt,status:message.status,...(message.attachments?.length?{attachments:message.attachments}:{})});
  const outputAt=message.completionAt||message.repliedAt;
  if(message.reply&&!expired[completionKey(agentId,outputAt)]&&!linkedMessages.has(message.id)&&!(stamp(outputAt)&&outputTimes.has(stamp(outputAt)))){
   entries.push({id:`reply-${message.id}`,agentId,kind:'output',outputKind:'reply',at:outputAt||message.createdAt,text:message.reply,title:'Reply',done:false});
  }
 }
 return [...entries,...outputs.values()];
}

export function chatTimeline(agentId,messages=[],history=[],completions=[],current=null,expired={}) {
 return sortedTimeline(timelineEntries(agentId,messages,history,completions,current,expired));
}

export function globalChatTimeline(messages=[],history=[],completions=[],states=[],expired={}) {
 const groups=new Map();
 const group=id=>{if(!groups.has(id))groups.set(id,{messages:[],history:[],completions:[],state:null});return groups.get(id);};
 for(const item of messages)group(item.agentId).messages.push(item);
 for(const item of history)group(item.agentId).history.push(item);
 for(const item of completions)group(item.agentId).completions.push(item);
 for(const state of states)group(state.id).state=state;
 const entries=[];
 for(const [agentId,items] of groups)for(const entry of timelineEntries(agentId,items.messages,items.history,items.completions,items.state,expired))entries.push(entry);
 return sortedTimeline(entries);
}

export function chatHistoryViews(agentId,messages=[],history=[],completions=[],states=[],expired={}) {
 const global=globalChatTimeline(messages,history,completions,states,expired);
 const recentIds=new Set(global.slice(-RECENT_CHAT_LIMIT).map(entry=>entry.id));
 const all=global.filter(entry=>entry.agentId===agentId);
 return {all,recent:all.filter(entry=>recentIds.has(entry.id)),archive:all.filter(entry=>!recentIds.has(entry.id))};
}

// Rendering is progressive only. The complete archive remains the source for
// counts and bulk review; revealing a task expands enough to include that ID.
export function archiveRenderWindow(entries,requested=ARCHIVE_RENDER_BATCH,focusId=null,startId=null){
 let count=Number.isSafeInteger(requested)&&requested>0?requested:ARCHIVE_RENDER_BATCH;
 if(focusId){const index=entries.findIndex(entry=>entry.completionId===focusId);if(index>=0)count=Math.max(count,Math.ceil((entries.length-index)/ARCHIVE_RENDER_BATCH)*ARCHIVE_RENDER_BATCH);}
 // New arrivals must not evict the oldest entry someone is already reading.
 if(startId){const index=entries.findIndex(entry=>entry.id===startId);if(index>=0)count=Math.max(count,entries.length-index);}
 count=Math.min(count,entries.length);
 const hidden=entries.length-count;
 return {entries:entries.slice(hidden),hidden,count};
}

export function taskActivityRows(completions=[],states=[],online=true) {
 const summary=text=>normalizeMessageText(text||'').trim().split(/\n/).find(line=>line.trim())?.replace(/\[([^\]]+)\]\([^)]+\)/g,'$1').replace(/^#{1,6}\s*/,'').replace(/[*_`]/g,'').trim().slice(0,180)||'Completed task';
 const rows=completions.filter(row=>row.kind!=='waiting').map(row=>({id:row.id,agentId:row.agentId,at:row.completedAt,title:summary(row.result||row.title),kind:'completed',done:row.done,completionId:row.id}));
 if(online)for(const state of states)if(['waiting','error'].includes(state.status))rows.push({id:`attention-${state.id}`,agentId:state.id,at:state.attentionAt||state.updatedAt,title:summary(currentAttentionText(state,completions)),kind:'attention',done:false});
 return rows.sort((a,b)=>stamp(b.at)-stamp(a.at)||a.id.localeCompare(b.id));
}

export function currentAttentionText(state,history=[]) {
 if(state.status==='error')return state.activity;
 const key=completionKey(state.id,state.attentionAt||state.updatedAt);
 const output=history.find(item=>item.kind==='waiting'&&completionKey(item.agentId,item.at||item.completedAt)===key);
 return output?.result||state.activity;
}

export function unfinishedByAgent(rows=[]) {
 const counts={};for(const row of rows)if(!row.done)counts[row.agentId]=(counts[row.agentId]||0)+1;return counts;
}

export function parsePromptVisibility(raw) {
 if(raw==null)return {};
 if(typeof raw!=='string'||raw.length>250000)throw new Error('Saved prompt preferences are unavailable.');
 const data=JSON.parse(raw);
 if(!data||typeof data!=='object'||Array.isArray(data)||data.version!==1||Object.keys(data).some(key=>!['version','prompts'].includes(key))||!data.prompts||typeof data.prompts!=='object'||Array.isArray(data.prompts))throw new Error('Saved prompt preferences use an unsupported format.');
 const entries=Object.entries(data.prompts);
 if(entries.length>3000||entries.some(([id,mode])=>!validId(id)||!modes.has(mode)))throw new Error('Saved prompt preferences are invalid.');
 return Object.fromEntries(entries);
}

export function readPromptVisibility(storage) {
 try{return {prompts:parsePromptVisibility(storage.getItem(PROMPT_VISIBILITY_KEY)),error:null};}
 catch{return {prompts:null,error:'Prompt preferences could not be loaded. Existing saved preferences were preserved.'};}
}

export function savePromptVisibility(storage,id,mode) {
 if(!validId(id)||!modes.has(mode))return {prompts:null,error:'Invalid prompt preference.'};
 try{
  const prompts=parsePromptVisibility(storage.getItem(PROMPT_VISIBILITY_KEY));
  if(mode==='expanded')delete prompts[id];else prompts[id]=mode;
  if(Object.keys(prompts).length>3000)throw new Error('Capacity');
  const serialized=JSON.stringify({version:1,prompts});if(serialized.length>250000)throw new Error('Capacity');
  storage.setItem(PROMPT_VISIBILITY_KEY,serialized);
  return {prompts,error:null};
 }catch{return {prompts:null,error:'This view changed for this visit. Prompt preferences could not be saved.'};}
}
