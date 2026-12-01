import {normalizeMessageText} from './message-content.mjs';
import {parseRecord,LABELS} from './telemetry.mjs';
const agentIds=new Set(['scheduler','outreach','contacts','manager','designer','proposal','jenn','research']);
export const MAX_COMPLETION_BYTES=1024*1024;

export function completionKey(agentId,at) {
 const time=Date.parse(at);
 return agentIds.has(agentId)&&Number.isFinite(time)?`${agentId}-${time}`:null;
}

export function knownCompletion(snapshot,agentId,at,history=[]) {
 const key=completionKey(agentId,at);
 if(!key)return false;
 return history.some(item=>['completed','waiting'].includes(item.kind)&&item.id===key)||(snapshot?.agents||[]).some(a=>completionKey(a.id,a.completedAt)===key)||
  (snapshot?.events||[]).some(e=>e.kind==='completed'&&completionKey(e.agentId,e.at)===key);
}

export function completionOwnsLatestResult(agent) {
 return Number.isFinite(Date.parse(agent?.completedAt))&&!(Date.parse(agent?.attentionAt)>Date.parse(agent.completedAt));
}

// Each completion has its own acknowledgement. A newer review must never hide
// an older unreviewed item, or acknowledge future work by the same agent.
export function completionRows(states,events,reviewed={},completed={},history=[],expired={}) {
 const rows=new Map();
 for(const item of history)if(['completed','waiting'].includes(item.kind)&&!expired[item.id]&&item.id===completionKey(item.agentId,item.at))rows.set(item.id,{id:item.id,agentId:item.agentId,completedAt:item.at,title:item.title,result:item.result,kind:item.kind,current:false,...(item.messageId?{messageId:item.messageId}:{})});
 for(const e of events){
  const id=completionKey(e.agentId,e.at);
  if(e.kind==='completed'&&id&&!expired[id]&&!rows.has(id))rows.set(id,{id,agentId:e.agentId,completedAt:e.at,title:e.label,kind:'completed',current:false});
 }
 for(const a of states){
  const id=completionKey(a.id,a.completedAt);
  // The latest agent result may be a newer request for input, not the text of
  // this completion. Keep that request out of an older completion's receipt.
  if(id&&!expired[id])rows.set(id,{...rows.get(id),id,agentId:a.id,completedAt:a.completedAt,title:rows.get(id)?.title||'Completed task',result:rows.get(id)?.result??(completionOwnsLatestResult(a)?a.result||null:null),kind:rows.get(id)?.kind||'completed',current:true});
 }
 return [...rows.values()].map(r=>({...r,done:!!completed[r.id]||completionKey(r.agentId,reviewed[r.agentId])===r.id})).sort((a,b)=>Date.parse(b.completedAt)-Date.parse(a.completedAt));
}

export function reviewSheetState(states,events,reviewed={},completed={},online=true,filter='review',history=[],expired={}) {
 const rows=completionRows(states,events,reviewed,completed,history,expired);
 const attention=online?states.filter(a=>a.status==='waiting'||a.status==='error'):[];
 return {
  rows,toReview:rows.filter(row=>!row.done),attention,
  visible:rows.filter(row=>filter==='all'||(filter==='done'?row.done:!row.done)),
  // Acknowledging completed work never acknowledges a current input request.
  visibleAttention:filter==='done'?[]:attention,
 };
}

// Only explicit task endings enter the durable transcript. Commentary, user
// messages, reasoning and tool payloads never become archived output records.
export function completionFromRecord(agentId,record,now=Date.now()) {
 if(record?.type!=='event_msg'||record.payload?.type!=='task_complete')return null;
 const parsed=parseRecord(record);if(!['completed','waiting'].includes(parsed?.kind))return null;
 const at=record.timestamp,id=completionKey(agentId,at);
 if(!id||typeof at!=='string'||Date.parse(at)>now+60000)return null;
 return validateCompletion({id,agentId,at:new Date(at).toISOString(),kind:parsed.kind,title:LABELS[parsed.kind],result:normalizeMessageText(record.payload.last_agent_message)},now);
}
export function validateCompletion(value,now=Date.now()) {
 const invalid=()=>{const e=new Error('Invalid archived output. Existing history was kept.');e.code='COMPLETION_INPUT';e.status=400;throw e;};
 if(!value||typeof value!=='object'||Array.isArray(value)||Object.keys(value).some(key=>!['id','agentId','at','title','result','kind'].includes(key))||typeof value.id!=='string'||typeof value.at!=='string'||!Number.isFinite(Date.parse(value.at))||Date.parse(value.at)>now+60000||value.id!==completionKey(value.agentId,value.at)||!['completed','waiting'].includes(value.kind)||value.title!==LABELS[value.kind]||typeof value.result!=='string')return invalid();
 if(new TextEncoder().encode(value.result).byteLength>MAX_COMPLETION_BYTES){const error=new Error('An output exceeds the 1 MiB archive limit. It remains in the original Codex chat.');error.code='COMPLETION_CAPACITY';error.status=413;throw error;}
 return {id:value.id,agentId:value.agentId,at:new Date(value.at).toISOString(),title:value.title,result:normalizeMessageText(value.result),kind:value.kind};
}

export function reviewWatermarks(legacy,completed) {
 const result={...legacy};
 for(const key of Object.keys(completed)){
  const match=/^(scheduler|outreach|contacts|manager|designer|proposal|jenn|research)-(\d+)$/.exec(key);
  if(!match)continue;
  const [,agentId,stamp]=match;const ms=Number(stamp);
  if(!Number.isFinite(ms)||!Number.isFinite(new Date(ms).getTime()))continue;
  if(!result[agentId]||Date.parse(result[agentId])<ms)result[agentId]=new Date(ms).toISOString();
 }
 return result;
}
