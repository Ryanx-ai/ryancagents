import {completionKey} from './completions.mjs';
import {chatHistoryViews} from './chat-history.mjs';

function identity(id){
 if(typeof id!=='string')return null;
 const match=/^(scheduler|outreach|contacts|manager|designer|proposal|jenn|research)-(\d+)$/.exec(id);
 if(!match)return null;
 const at=new Date(Number(match[2]));if(!Number.isFinite(at.getTime())||completionKey(match[1],at.toISOString())!==id)return null;
 return {agentId:match[1],at:at.toISOString()};
}

export function bulkReviewTargets(rows,agentId){
 return [...new Set(rows.filter(row=>!row.done&&row.kind!=='prompt'&&(!agentId||row.agentId===agentId)).map(row=>row.completionId||row.id).filter(id=>!!identity(id)))];
}

export function parseBulkReviewReceipt(value,request){
 const selected=new Set(request.ids);
 const invalid=()=>{throw new Error('The review result could not be verified. Refresh history before retrying.');};
 if(!value||value.ok!==true||value.action!==request.action||(request.action==='archive'&&value.agentId!==request.agentId)||!Array.isArray(value.acknowledged)||!Array.isArray(value.alreadyDone)||!Array.isArray(value.skipped))return invalid();
 if(value.acknowledged.some(id=>!selected.has(id)||!identity(id))||value.alreadyDone.some(id=>!value.acknowledged.includes(id))||value.skipped.some(item=>!item||!selected.has(item.id)||!['recent','inflight','unavailable'].includes(item.reason)||value.acknowledged.includes(item.id)))return invalid();
 const acknowledged=[...new Set(value.acknowledged)],alreadyDone=[...new Set(value.alreadyDone)];
 const accounted=new Set([...acknowledged,...value.skipped.map(item=>item.id)]);
 if(accounted.size!==selected.size)return invalid();
 const completed={},reviewed={};
 for(const id of acknowledged){const {agentId,at}=identity(id);completed[id]=true;if(!reviewed[agentId]||Date.parse(at)>Date.parse(reviewed[agentId]))reviewed[agentId]=at;}
 return {acknowledged,alreadyDone,skipped:value.skipped,completed,reviewed};
}

export function bulkReviewFeedback(receipt){
 const changed=receipt.acknowledged.length-receipt.alreadyDone.length;
 const parts=[changed?`${changed} output${changed===1?'':'s'} marked done or reviewed.`:receipt.alreadyDone.length?'These outputs were already reviewed.':'No outputs were changed.'];
 const labels={recent:'still recent',inflight:'in progress',unavailable:'currently unavailable'};
 for(const reason of Object.keys(labels)){const count=receipt.skipped.filter(item=>item.reason===reason).length;if(count)parts.push(`${count} ${labels[reason]}; left unchanged.`);}
 return parts.join(' ');
}

// The demo uses the same global Recent/Archive boundary and the same captured
// ID list as live review. It never calls an endpoint or modifies live state.
export function demoBulkReviewReceipt(request,{messages,history,completions,states=[],expired={}}){
 const known=new Map(completions.map(row=>[row.id,row]));
 const archive=request.action==='archive'?new Set(chatHistoryViews(request.agentId,messages,history,completions,states,expired).archive.map(entry=>entry.completionId).filter(Boolean)):null;
 const response={ok:true,action:request.action,...(request.action==='archive'?{agentId:request.agentId}:{}),acknowledged:[],alreadyDone:[],skipped:[]};
 for(const id of new Set(request.ids)){
  const item=known.get(id),who=identity(id);
  if(!who||request.action==='archive'&&who.agentId!==request.agentId)throw new Error('Invalid review selection.');
  if(!item){response.skipped.push({id,reason:'unavailable'});continue;}
  if(archive&&!archive.has(id)){response.skipped.push({id,reason:'recent'});continue;}
  response.acknowledged.push(id);if(item.done)response.alreadyDone.push(id);
 }
 return response;
}
