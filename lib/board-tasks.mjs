import {createHash} from 'node:crypto';
import {createBoardNote,validateBoardCreate,validDay,singaporeDay} from './board.mjs';
import {OfficeStorageError} from './office-store.mjs';

export const DAILY_TASK_LIMIT=40;
export const DAILY_TASK_BYTES=64000;
const object=v=>v&&typeof v==='object'&&!Array.isArray(v);
const keys=(v,allowed)=>object(v)&&Object.keys(v).every(k=>allowed.includes(k));
const clean=(v,max,required=false)=>typeof v==='string'&&v.length<=max&&(!required||v.trim().length>0)&&!/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(v);
const taskId=v=>typeof v==='string'&&/^[a-z0-9][a-z0-9_-]{0,119}$/.test(v);
function fail(message,code='DAILY_TASK_INPUT',status=400){throw new OfficeStorageError(code,message,status);}
function sourceUrl(value){
 if(typeof value!=='string'||value.length>800||/[\u0000-\u0020\u007f\\]/.test(value))return false;
 try{const u=new URL(value);return u.protocol==='https:'&&!u.username&&!u.password&&!u.port&&['mail.google.com','docs.google.com','calendar.google.com','meet.google.com'].includes(u.hostname);}catch{return false;}
}

// Namespace plus source identity, independent of title/date or later edits.
// The existing board accepts UUIDv4-shaped IDs; these are deterministic hashes.
export function dailyTaskNoteId(id){
 if(!taskId(id))fail('Daily task identity is invalid.');
 const bytes=createHash('sha256').update('ryan-hq-manager-task-v1\0'+id).digest().subarray(0,16);
 bytes[6]=(bytes[6]&15)|64;bytes[8]=(bytes[8]&63)|128;
 const hex=bytes.toString('hex');return `${hex.slice(0,8)}-${hex.slice(8,12)}-${hex.slice(12,16)}-${hex.slice(16,20)}-${hex.slice(20)}`;
}

export function validateDailyTasks(value,now=Date.now()){
 if(!keys(value,['schemaVersion','date','timeZone','preparedAt','source','mode','tasks','limits'])||value.schemaVersion!==1||value.mode!=='manual_daily_snapshot'||value.timeZone!=='Asia/Singapore'||!validDay(value.date)||!clean(value.source,240,true)||!clean(value.limits,1000)||!Array.isArray(value.tasks)||value.tasks.length>DAILY_TASK_LIMIT)fail('Use a dated Manager daily-task snapshot with at most 40 tasks.');
 const prepared=Date.parse(value.preparedAt);
 if(typeof value.preparedAt!=='string'||!/^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d{1,6})?(?:Z|[+-](?:[01]\d|2[0-3]):[0-5]\d)$/.test(value.preparedAt)||!validDay(value.preparedAt.slice(0,10))||!Number.isFinite(prepared)||prepared>now+60000||value.date!==singaporeDay(prepared)||value.date!==singaporeDay(now))fail('Publish a snapshot prepared for today in Singapore. Older tasks already on the board remain available.');
 for(const task of value.tasks){
  if(!keys(task,['id','title','owner','status','priority','detail','contact','time','sourceUrl'])||!taskId(task.id)||!clean(task.title,160,true)||task.owner!=='Ryan'||!['todo','waiting'].includes(task.status)||!(task.priority===undefined||['normal','high'].includes(task.priority))||!clean(task.detail,1400)||!(task.contact===undefined||clean(task.contact,240))||!(task.time===null||typeof task.time==='string'&&/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(task.time))||!(task.sourceUrl===undefined||sourceUrl(task.sourceUrl)))fail('A daily task has invalid fields. Completion is controlled by Ryan on the board.');
 }
 if(new Set(value.tasks.map(t=>t.id)).size!==value.tasks.length)fail('Daily task identities must be unique.');
 return structuredClone(value);
}

export function projectDailyTasks(value,now=Date.now()){
 const snapshot=validateDailyTasks(value,now);
 return snapshot.tasks.map(task=>validateBoardCreate({
  id:dailyTaskNoteId(task.id),date:snapshot.date,title:task.title.trim(),color:task.priority==='high'?'peach':'yellow',
  body:[`Manager snapshot · ${snapshot.date} · SGT`,`${task.status==='waiting'?'Waiting':'To do'}${task.priority==='high'?' · High priority':''}`,task.detail.trim(),task.contact?.trim(),task.time?`Planned time: ${task.time} SGT`:null,task.sourceUrl?`Source: ${task.sourceUrl}`:null,`Prepared: ${snapshot.preparedAt}`,`Manual daily snapshot. Done changes this board only; it does not resolve email, Calendar or CRM.`].filter(Boolean).join('\n\n'),
 }));
}

export function ingestDailyTasks(state,value,now=Date.now()){
 const snapshot=validateDailyTasks(value,now),notes=projectDailyTasks(snapshot,now),existing=new Map(state.manual.map(note=>[note.id,note]));
 // Stage the entire import so capacity/validation errors cannot leave half a list.
 const staged={manual:structuredClone(state.manual)};let added=0;
 for(const draft of notes){
  if(existing.has(draft.id))continue;
  createBoardNote(staged,draft,now);added++;
 }
 // The normal note creator prunes old completed history. Source identities in
 // this explicit import stay acknowledged even if they were edited long ago.
 for(const draft of notes){const old=existing.get(draft.id);if(old&&!staged.manual.some(n=>n.id===old.id))staged.manual.push(structuredClone(old));}
 if(staged.manual.length>200)fail('The board is full. Existing tasks and edits were kept.','BOARD_CAPACITY',409);
 const receipt={ok:true,changed:added>0,date:snapshot.date,mode:'manual_daily_snapshot',added,kept:notes.length-added,total:notes.length};
 if(!added)return {changed:false,value:receipt};
 state.manual=staged.manual;
 return {value:receipt};
}
