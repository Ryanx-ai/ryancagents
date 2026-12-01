import {createHash} from 'node:crypto';
import {OfficeStorageError} from './office-store.mjs';
const HOUR=3600000,DAY=86400000;
const object=value=>!!value&&typeof value==='object'&&!Array.isArray(value);
const keys=(value,allowed)=>object(value)&&Object.keys(value).every(key=>allowed.includes(key));
const text=(value,max,empty=false)=>typeof value==='string'&&value.length<=max&&(empty||value.trim().length>0)&&!/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(value);
const iso=value=>typeof value==='string'&&value.length<=40&&/^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d{1,9})?(?:Z|[+-](?:[01]\d|2[0-3]):[0-5]\d)$/.test(value)&&Number.isFinite(Date.parse(value))&&new Date(value.slice(0,10)+'T00:00:00Z').toISOString().slice(0,10)===value.slice(0,10);
const stamp=value=>new Date(value).toISOString();
const day=value=>new Date(Date.parse(value)+8*HOUR).toISOString().slice(0,10);
const hash=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
function fail(message,code='FOLLOWUP_INPUT',status=400){throw new OfficeStorageError(code,message,status);}
export const followupNoteId=value=>typeof value==='string'&&/^mail_[a-f0-9]{40}$/.test(value);
function sourceLink(value){
 try{const url=new URL(value);if(typeof value==='string'&&value.length<=2000&&!/[\u0000-\u0020\u007f\\]/.test(value)&&url.protocol==='https:'&&!url.username&&!url.password)return url.href;}catch{}
 fail('Follow-up source links must be valid HTTPS links.');
}
function task(value){
 if(!keys(value,['taskId','kind','company','contactDisplay','dueAt','timezone','status','reason','sourceCheckedAt','sourceRef','sourceScheduler','conditional','boardDoneCancelsSource'])||!text(value.taskId,200)||!['followup_email','availability_review'].includes(value.kind)||!text(value.company,160)||!text(value.contactDisplay,160,true)||!['scheduled','proposed','held','completed'].includes(value.status)||value.timezone!=='Asia/Singapore'||value.conditional!==true||value.boardDoneCancelsSource!==false||!text(value.reason,2000,true)||!iso(value.sourceCheckedAt)||(value.dueAt!==null&&!iso(value.dueAt))||(value.status==='scheduled'&&value.dueAt===null)||!keys(value.sourceScheduler,['automationId','itemKey'])||!(value.sourceScheduler.automationId===null||text(value.sourceScheduler.automationId,200))||!text(value.sourceScheduler.itemKey,200))fail('Follow-up rows must include actual source identity, state and qualified times. Scheduled rows require a due time.');
 return {...value,company:value.company.trim(),contactDisplay:value.contactDisplay.trim(),reason:value.reason.trim(),dueAt:value.dueAt===null?null:stamp(value.dueAt),sourceCheckedAt:stamp(value.sourceCheckedAt),sourceRef:sourceLink(value.sourceRef)};
}
export function validateFollowupSnapshot(value,now=Date.now()){
 if(!keys(value,['schemaVersion','ready','generatedAt','timezone','scope','readOnly','boardDoneCancelsSource','tasks'])||value.schemaVersion!==1||value.ready!==true||value.readOnly!==true||value.boardDoneCancelsSource!==false||value.timezone!=='Asia/Singapore'||!text(value.scope,500)||!iso(value.generatedAt)||!Array.isArray(value.tasks)||value.tasks.length>200)fail('A complete ready, read-only Outreach projection is required.');
 const generated=Date.parse(value.generatedAt);if(generated>now+60000||generated<now-2*HOUR)fail('Follow-up projection is not a recent source check.');
 const tasks=value.tasks.map(task);if(new Set(tasks.map(row=>row.taskId)).size!==tasks.length)fail('Follow-up task IDs must be unique.');
 if(tasks.some(row=>Date.parse(row.sourceCheckedAt)>generated+60000||Date.parse(row.sourceCheckedAt)<generated-2*HOUR))fail('Follow-up source checks must belong to this recent projection.');
 return {...value,generatedAt:stamp(value.generatedAt),tasks};
}
export function followupFingerprint(snapshot){return hash(snapshot.tasks.map(({sourceCheckedAt,...row})=>row).sort((a,b)=>a.taskId.localeCompare(b.taskId)));}
export function newFollowupProjection(){return {notes:[],flags:{},source:null};}
function validEmail(value){
 return keys(value,['taskId','kind','company','contactDisplay','state','dueAt','timeZone','conditional','sourceCheckedAt','sourceRef'])&&text(value.taskId,200)&&['followup_email','availability_review'].includes(value.kind)&&text(value.company,160)&&text(value.contactDisplay,160,true)&&['scheduled','proposed','held','completed'].includes(value.state)&&(value.dueAt===null||iso(value.dueAt))&&!(value.state==='scheduled'&&value.dueAt===null)&&value.timeZone==='Asia/Singapore'&&value.conditional===true&&iso(value.sourceCheckedAt)&&sourceLink(value.sourceRef)===value.sourceRef;
}
export function checkedFollowupProjection(value){
 try{
  if(!keys(value,['notes','flags','source'])||!Array.isArray(value.notes)||value.notes.length>200||!object(value.flags)||Object.keys(value.flags).length>2000)throw Error();
  const seen=new Set();
  for(const note of value.notes){
   if(!keys(note,['id','source','date','title','body','color','done','version','createdAt','updatedAt','email'])||!followupNoteId(note.id)||seen.has(note.id)||note.source!=='email'||!text(note.title,360)||!text(note.body,2000,true)||note.color!=='peach'||typeof note.done!=='boolean'||!Number.isSafeInteger(note.version)||note.version<1||!iso(note.createdAt)||!iso(note.updatedAt)||!validEmail(note.email)||note.date!==(note.email.dueAt?day(note.email.dueAt):null))throw Error();
   seen.add(note.id);const flag=value.flags[note.id];if(!flag||flag.done!==note.done||flag.version!==note.version)throw Error();
  }
  for(const [id,flag] of Object.entries(value.flags))if(!followupNoteId(id)||!keys(flag,['done','version','createdAt','updatedAt','lastSeenAt'])||typeof flag.done!=='boolean'||!Number.isSafeInteger(flag.version)||flag.version<1||!iso(flag.createdAt)||!iso(flag.updatedAt)||!iso(flag.lastSeenAt))throw Error();
  const source=value.source;if(source!==null&&(!keys(source,['observedAt','fingerprint'])||!iso(source.observedAt)||typeof source.fingerprint!=='string'||!/^[a-f0-9]{64}$/.test(source.fingerprint)))throw Error();
 }catch{fail('Follow-up storage needs attention. Existing board data was kept.','FOLLOWUP_STORAGE_INVALID',503);}
 return value;
}
export function followupView(projection,now=Date.now(),freshnessMinutes=25){
 const source=projection?.source;return {status:!source?'waiting':now-Date.parse(source.observedAt)>freshnessMinutes*60000?'stale':'current',observedAt:source?.observedAt??null};
}
export function ingestBoardFollowups(state,input,now=Date.now()){
 const projection=state.followups??newFollowupProjection(),previous=projection.source,observed=Date.parse(input.generatedAt),fingerprint=followupFingerprint(input),last=Date.parse(previous?.observedAt)||0;
 if(observed<last)fail('A newer follow-up check is already on the board.','FOLLOWUP_STALE',409);
 if(previous?.fingerprint===fingerprint&&observed-last<15*60000)return {changed:false,value:{ok:true,changed:false}};
 if(previous&&observed===last)fail('Conflicting follow-up checks used the same source time.','FOLLOWUP_CONFLICT',409);
 const old=new Map(projection.notes.map(note=>[note.id,note])),next=[];
 for(const row of input.tasks){
  const id='mail_'+hash(['outreach',row.taskId]).slice(0,40),prior=old.get(id),flag=projection.flags[id];
  const email={taskId:row.taskId,kind:row.kind,company:row.company,contactDisplay:row.contactDisplay,state:row.status,dueAt:row.dueAt,timeZone:row.timezone,conditional:true,sourceCheckedAt:row.sourceCheckedAt,sourceRef:row.sourceRef};
  const title=[row.company,row.contactDisplay].filter(Boolean).join(' · '),date=row.dueAt?day(row.dueAt):null;
  const meaningful=({sourceCheckedAt,...rest})=>rest;
  const changed=!prior||prior.title!==title||prior.body!==row.reason||JSON.stringify(meaningful(prior.email))!==JSON.stringify(meaningful(email));
  const note={id,source:'email',date,title,body:row.reason,color:'peach',done:flag?.done??false,version:flag?(changed?flag.version+1:flag.version):1,createdAt:flag?.createdAt??stamp(now),updatedAt:changed?stamp(now):flag.updatedAt,email};
  projection.flags[id]={done:note.done,version:note.version,createdAt:note.createdAt,updatedAt:note.updatedAt,lastSeenAt:input.generatedAt};next.push(note);
 }
 const active=new Set(next.map(note=>note.id));for(const [id,flag] of Object.entries(projection.flags))if(!active.has(id)&&Date.parse(flag.lastSeenAt)<now-180*DAY)delete projection.flags[id];
 if(Object.keys(projection.flags).length>2000)fail('Follow-up acknowledgement history needs maintenance. Existing data was kept.','FOLLOWUP_CAPACITY',409);
 state.followups={notes:next,flags:projection.flags,source:{observedAt:input.generatedAt,fingerprint}};return {value:{ok:true,changed:true}};
}
