import {createHash} from 'node:crypto';
import {OfficeStorageError} from './office-store.mjs';

export const PIPELINE_BYTES=384000;
export const PIPELINE_RECORDS=150;
export const PIPELINE_VISIBILITY_LIMIT=1000;
const visibilityStates=['visible','hidden','removed'];
export const PIPELINE_QUOTE_STATUSES=['unknown','draft','review','sent','accepted','declined','superseded'];
export const PIPELINE_INVOICE_STATUSES=['unknown','not_issued','draft','issued','part_paid','paid','cancelled'];
const object=v=>v!==null&&typeof v==='object'&&!Array.isArray(v);
const keys=(v,allowed)=>object(v)&&Object.keys(v).every(k=>allowed.includes(k));
const text=(v,max,required=false)=>typeof v==='string'&&v.length<=max&&(!required||!!v.trim())&&!/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(v);
const nullableText=(v,max)=>v===null||text(v,max,true);
const day=v=>typeof v==='string'&&/^20\d{2}-\d{2}-\d{2}$/.test(v)&&Number.isFinite(Date.parse(v))&&new Date(v).toISOString().slice(0,10)===v;
const stamp=v=>typeof v==='string'&&v.length<=40&&/^20\d{2}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d{1,9})?(?:Z|[+-](?:0\d|1[0-4]):[0-5]\d)$/.test(v)&&day(v.slice(0,10))&&Number.isFinite(Date.parse(v));
const date=v=>v===null||day(v)||stamp(v);
const amount=v=>v===null||typeof v==='number'&&Number.isFinite(v)&&v>=0&&v<=1e12;
const currency=v=>v===null||typeof v==='string'&&/^[A-Z]{3}$/.test(v);
const stableId=v=>typeof v==='string'&&/^[a-zA-Z0-9][a-zA-Z0-9_.:-]{2,119}$/.test(v);
function validVisibility(v){return object(v)&&Object.keys(v).length<=PIPELINE_VISIBILITY_LIMIT&&Object.entries(v).every(([id,flag])=>stableId(id)&&keys(flag,['state','version','updatedAt'])&&visibilityStates.includes(flag.state)&&Number.isSafeInteger(flag.version)&&flag.version>=1&&stamp(flag.updatedAt));}
function fail(message,status=400){throw new OfficeStorageError('PIPELINE_INPUT',message,status);}
function url(v){
 if(v===null)return true;
 if(typeof v!=='string'||v.length>2000||/[\u0000-\u0020\u007f\\]/.test(v))return false;
 try{const u=new URL(v);return u.protocol==='https:'&&!u.username&&!u.password;}catch{return false;}
}
function source(v,checkedAt){
 return keys(v,['kind','label','ref','url','checkedAt'])&&['sheet','file','email','user_report'].includes(v.kind)&&text(v.label,160,true)&&text(v.ref,2000,true)&&!/[\r\n]/.test(v.ref)&&url(v.url)&&stamp(v.checkedAt)&&Date.parse(v.checkedAt)<=Date.parse(checkedAt);
}
function record(v,checkedAt){
 if(!keys(v,['id','company','contact','email','stage','quote','invoice','nextAction','details','sourceCheckedAt','sources'])||!stableId(v.id)||!text(v.company,240,true)||!nullableText(v.contact,320)||!nullableText(v.email,320)||!text(v.stage,240,true)||!text(v.details,4000)||!stamp(v.sourceCheckedAt)||Date.parse(v.sourceCheckedAt)>Date.parse(checkedAt)||!Array.isArray(v.sources)||v.sources.length<1||v.sources.length>8||v.sources.some(s=>!source(s,v.sourceCheckedAt)))return false;
 const q=v.quote,i=v.invoice,n=v.nextAction;
 if(!keys(q,['status','reference','sentAt','followUpAt','tcv','customerPayable','currency'])||!PIPELINE_QUOTE_STATUSES.includes(q.status)||!nullableText(q.reference,160)||!date(q.sentAt)||!date(q.followUpAt)||!amount(q.tcv)||!amount(q.customerPayable)||!currency(q.currency)||q.currency===null&&(q.tcv!==null||q.customerPayable!==null))return false;
 if(!keys(i,['status','reference','dueAt','outstanding','currency'])||!PIPELINE_INVOICE_STATUSES.includes(i.status)||!nullableText(i.reference,160)||!date(i.dueAt)||!amount(i.outstanding)||!currency(i.currency)||i.currency===null&&i.outstanding!==null)return false;
 return keys(n,['text','owner','dueAt'])&&text(n.text,1500,true)&&nullableText(n.owner,240)&&date(n.dueAt);
}
export function validatePipelineSnapshot(v,now=Date.now()){
 if(!keys(v,['schemaVersion','generatedAt','sourceCheckedAt','sourceStatus','limitations','records'])||v.schemaVersion!==1||!stamp(v.generatedAt)||!stamp(v.sourceCheckedAt)||Date.parse(v.generatedAt)>now||Date.parse(v.sourceCheckedAt)>Date.parse(v.generatedAt)||!['current','partial'].includes(v.sourceStatus)||!Array.isArray(v.limitations)||v.limitations.length>12||v.limitations.some(s=>!text(s,1000,true))||v.sourceStatus==='partial'&&!v.limitations.length||!Array.isArray(v.records)||v.records.length>PIPELINE_RECORDS||Buffer.byteLength(JSON.stringify(v))>PIPELINE_BYTES)fail('Invalid bounded Pipeline snapshot.');
 if(v.records.some(r=>!record(r,v.sourceCheckedAt)))fail('Invalid Pipeline record. Keep unknown values null and supply verified sources.');
 if(new Set(v.records.map(r=>r.id)).size!==v.records.length)fail('Pipeline record identities must be unique.');
 return structuredClone(v);
}
export function pipelineFingerprint(snapshot){return createHash('sha256').update(JSON.stringify(snapshot)).digest('hex');}
export function validatePipelineFailure(v,now=Date.now()){
 if(!keys(v,['attemptedAt','error'])||!stamp(v.attemptedAt)||Date.parse(v.attemptedAt)>now||!text(v.error,500,true))fail('Invalid Pipeline refresh failure.');
 return structuredClone(v);
}
export function checkedPipeline(v){
 if(!keys(v,['snapshot','revision','publishedAt','lastAttemptAt','lastError','visibility'])||!stamp(v.publishedAt)||!stamp(v.lastAttemptAt)||!(v.lastError===null||text(v.lastError,500,true))||typeof v.revision!=='string'||!/^[a-f0-9]{64}$/.test(v.revision))fail('Pipeline storage needs attention. Existing records were kept.',503);
 if(v.visibility!==undefined&&!validVisibility(v.visibility))fail('Pipeline visibility storage needs attention. Existing records were kept.',503);
 validatePipelineSnapshot(v.snapshot);
 if(pipelineFingerprint(v.snapshot)!==v.revision||Date.parse(v.lastAttemptAt)<Date.parse(v.snapshot.sourceCheckedAt))fail('Pipeline storage needs attention. Existing records were kept.',503);
 return v;
}
export function pipelineView(v){
 return {...structuredClone(v.snapshot),revision:v.revision,publishedAt:v.publishedAt,lastAttemptAt:v.lastAttemptAt,lastError:v.lastError,status:v.lastError?'error':v.snapshot.sourceStatus,visibility:structuredClone(v.visibility||{})};
}
export function ingestPipeline(state,input,now=Date.now()){
 const incoming=validatePipelineSnapshot(input,now),old=state.pipeline;
 if(old)checkedPipeline(old);
 let snapshot=incoming;
 if(old&&incoming.sourceStatus==='partial'){
  const rows=new Map(old.snapshot.records.map(r=>[r.id,r]));
  for(const row of incoming.records){const prior=rows.get(row.id);if(prior&&Date.parse(row.sourceCheckedAt)<Date.parse(prior.sourceCheckedAt))fail('A newer source check is required for this Pipeline record.',409);rows.set(row.id,row);}
  snapshot=validatePipelineSnapshot({...incoming,records:[...rows.values()]},now);
 }
 const revision=pipelineFingerprint(snapshot);
 if(old&&revision===old.revision)return {changed:false,value:{ok:true,changed:false,revision,records:old.snapshot.records.length,sourceStatus:old.snapshot.sourceStatus}};
 if(old){
  if(Date.parse(incoming.generatedAt)<=Date.parse(old.snapshot.generatedAt)||Date.parse(incoming.sourceCheckedAt)<Date.parse(old.snapshot.sourceCheckedAt)||Date.parse(incoming.generatedAt)<=Date.parse(old.lastAttemptAt))fail('A newer Pipeline source check is required.',409);
  const prior=new Map(old.snapshot.records.map(r=>[r.id,r]));
  for(const row of incoming.records){const previous=prior.get(row.id);if(previous&&JSON.stringify(row)!==JSON.stringify(previous)&&Date.parse(row.sourceCheckedAt)<Date.parse(previous.sourceCheckedAt))fail('Older Pipeline facts cannot replace current records.',409);}
 }
 state.pipeline={...(old?.visibility?{visibility:old.visibility}:{}),snapshot,revision,publishedAt:new Date(now).toISOString(),lastAttemptAt:incoming.generatedAt,lastError:null};
 return {value:{ok:true,changed:true,revision,records:snapshot.records.length,sourceStatus:snapshot.sourceStatus}};
}
export function reportPipelineFailure(state,input,now=Date.now()){
 const failure=validatePipelineFailure(input,now),old=state.pipeline;
 if(!old)fail('No published Pipeline snapshot exists yet.',404);
 if(failure.attemptedAt===old.lastAttemptAt&&failure.error===old.lastError)return {changed:false,value:{ok:true,changed:false,revision:old.revision,retainedRecords:old.snapshot.records.length}};
 if(Date.parse(failure.attemptedAt)<=Date.parse(old.lastAttemptAt))fail('An older Pipeline attempt cannot replace current health.',409);
 old.lastAttemptAt=failure.attemptedAt;old.lastError=failure.error;
 return {value:{ok:true,changed:true,revision:old.revision,retainedRecords:old.snapshot.records.length}};
}

// Viewer-owned presentation only. Source publications never replace these flags.
export function validatePipelineVisibility(value){
 if(!keys(value,['id','version','state'])||!stableId(value.id)||!Number.isSafeInteger(value.version)||value.version<0||!visibilityStates.includes(value.state))fail('Invalid Pipeline visibility change.');
 return structuredClone(value);
}
export function updatePipelineVisibility(state,input,now=Date.now()){
 const change=validatePipelineVisibility(input),pipeline=state.pipeline;
 if(!pipeline)fail('No published Pipeline snapshot exists yet.',404);
 checkedPipeline(pipeline);
 const flags=pipeline.visibility||{},previous=Object.hasOwn(flags,change.id)?flags[change.id]:null;
 if(!pipeline.snapshot.records.some(row=>row.id===change.id))fail('This Pipeline account is no longer in the published source. Refresh the tracker.',404);
 const current=previous||{state:'visible',version:0,updatedAt:null};
 if(change.version!==current.version)fail('This Pipeline visibility changed elsewhere. Refresh before retrying.',409);
 if(change.state===current.state)return {changed:false,value:{ok:true,changed:false,id:change.id,visibility:structuredClone(current)}};
 if(!previous&&Object.keys(flags).length>=PIPELINE_VISIBILITY_LIMIT)fail('Pipeline visibility storage is full. Existing choices were kept.',409);
 if(current.version>=Number.MAX_SAFE_INTEGER)fail('Pipeline visibility version needs attention. Existing choices were kept.',409);
 const next={state:change.state,version:current.version+1,updatedAt:new Date(now).toISOString()};
 pipeline.visibility={...flags,[change.id]:next};
 return {value:{ok:true,changed:true,id:change.id,visibility:structuredClone(next)}};
}
