export const REMINDERS_PATH='office/reminders-v1.json';
export const REMINDER_LIMIT=200;
export const REMINDER_TEXT_LIMIT=1000;
export const REMINDER_HISTORY_DAYS=30;
const DAY=86400000;
const object=value=>!!value&&typeof value==='object'&&!Array.isArray(value);
const keys=(value,allowed)=>object(value)&&Object.keys(value).every(key=>allowed.includes(key));
const uuid=value=>typeof value==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
const iso=value=>typeof value==='string'&&/^20\d{2}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d{1,3})?(?:Z|[+-](?:[01]\d|2[0-3]):[0-5]\d)$/.test(value)&&Number.isFinite(Date.parse(value))&&new Date(value.slice(0,10)+'T00:00:00Z').toISOString().slice(0,10)===value.slice(0,10);
const canonical=value=>iso(value)&&new Date(value).toISOString()===value;
const promptText=value=>typeof value==='string'&&value.trim().length>0&&value.length<=REMINDER_TEXT_LIMIT&&!/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(value);
function fail(message,code='REMINDER_INPUT',status=400,current){const error=new Error(message);error.name='OfficeStorageError';Object.assign(error,{code,status,...(current?{current:structuredClone(current)}:{})});throw error;}
export function newReminderState(){return {version:1,revision:'initial',updatedAt:null,reminders:[]};}
function validReminder(row){
 return keys(row,['id','agentId','prompt','dueAt','timeZone','createdAt','updatedAt','version','cancelledAt','acknowledgedAt'])&&uuid(row.id)&&row.agentId==='jenn'&&promptText(row.prompt)&&canonical(row.dueAt)&&row.timeZone==='Asia/Singapore'&&canonical(row.createdAt)&&canonical(row.updatedAt)&&Number.isSafeInteger(row.version)&&row.version>=1&&(row.cancelledAt===null||canonical(row.cancelledAt))&&(row.acknowledgedAt===null||canonical(row.acknowledgedAt))&&!(row.cancelledAt&&row.acknowledgedAt);
}
export function checkedReminderState(value){
 if(!keys(value,['version','revision','updatedAt','reminders'])||value.version!==1||typeof value.revision!=='string'||value.revision.length>100||(value.updatedAt!==null&&!canonical(value.updatedAt))||!Array.isArray(value.reminders)||value.reminders.length>REMINDER_LIMIT||value.reminders.some(row=>!validReminder(row))||new Set(value.reminders.map(row=>row.id)).size!==value.reminders.length)fail('Reminder storage needs attention. Existing reminders were not replaced.','REMINDER_STORAGE_INVALID',503);
 return value;
}
export function validateReminderCreate(value){
 if(!keys(value,['id','prompt','dueAt'])||!uuid(value.id)||!promptText(value.prompt)||!iso(value.dueAt))fail('Enter a reminder, a complete date and time with a timezone, and a valid request ID.');
 return {id:value.id.toLowerCase(),prompt:value.prompt.trim(),dueAt:new Date(value.dueAt).toISOString()};
}
export function validateReminderUpdate(value){
 if(!keys(value,['id','version','action'])||!uuid(value.id)||!Number.isSafeInteger(value.version)||value.version<1||!['cancel','acknowledge'].includes(value.action))fail('Choose a saved reminder and a valid action.');
 return {id:value.id.toLowerCase(),version:value.version,action:value.action};
}
function retained(row,now){const finished=row.cancelledAt||row.acknowledgedAt;return !finished||Date.parse(finished)>=now-REMINDER_HISTORY_DAYS*DAY;}
export function reminderStatus(row,now=Date.now()){return row.cancelledAt?'cancelled':row.acknowledgedAt?'acknowledged':Date.parse(row.dueAt)<=now?'due':'scheduled';}
export function reminderView(state,now=Date.now()){
 return {version:1,reminders:state.reminders.filter(row=>retained(row,now)).map(row=>structuredClone(row)).sort((a,b)=>Date.parse(a.dueAt)-Date.parse(b.dueAt)||a.id.localeCompare(b.id))};
}
export function checkedReminderView(value){
 if(!keys(value,['version','reminders'])||value.version!==1||!Array.isArray(value.reminders)||value.reminders.length>REMINDER_LIMIT||value.reminders.some(row=>!validReminder(row))||new Set(value.reminders.map(row=>row.id)).size!==value.reminders.length)fail('Reminders could not be loaded completely. Try again shortly.','REMINDER_RESPONSE_INVALID',503);
 return value;
}
export function createReminder(state,value,now=Date.now()){
 const input=validateReminderCreate(value),existing=state.reminders.find(row=>row.id===input.id);
 if(existing){if(existing.prompt!==input.prompt||existing.dueAt!==input.dueAt)fail('This request ID already belongs to another reminder.','REMINDER_ID_CONFLICT',409,existing);return {changed:false,value:{reminder:structuredClone(existing),created:false}};}
 if(Date.parse(input.dueAt)<=now)fail('Choose a reminder time in the future.','REMINDER_PAST',400);
 state.reminders=state.reminders.filter(row=>retained(row,now));
 if(state.reminders.length>=REMINDER_LIMIT)fail('All 200 reminder slots are retained. Acknowledged and cancelled reminders expire after 30 days; unfinished reminders are always kept.','REMINDER_CAPACITY',409);
 const at=new Date(now).toISOString(),reminder={...input,agentId:'jenn',timeZone:'Asia/Singapore',version:1,createdAt:at,updatedAt:at,cancelledAt:null,acknowledgedAt:null};
 state.reminders.push(reminder);return {value:{reminder:structuredClone(reminder),created:true}};
}
export function updateReminder(state,value,now=Date.now()){
 const input=validateReminderUpdate(value),reminder=state.reminders.find(row=>row.id===input.id);
 if(!reminder)fail('This reminder is no longer retained. Refresh the list.','REMINDER_NOT_FOUND',404);
 const field=input.action==='cancel'?'cancelledAt':'acknowledgedAt';
 if(reminder[field])return {changed:false,value:{reminder:structuredClone(reminder)}};
 if(reminder.version!==input.version||reminder.cancelledAt||reminder.acknowledgedAt)fail('This reminder changed on another screen. Review its latest status.','REMINDER_CONFLICT',409,reminder);
 if(input.action==='acknowledge'&&Date.parse(reminder.dueAt)>now)fail('This reminder is not due yet. Cancel it if it is no longer needed.');
 const at=new Date(now).toISOString();Object.assign(reminder,{[field]:at,updatedAt:at,version:reminder.version+1});
 return {value:{reminder:structuredClone(reminder)}};
}
export async function atomicReminderUpdate(adapter,mutate,{attempts=8,sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms)),now=Date.now}={}){
 for(let attempt=0;attempt<attempts;attempt++){
  const current=await adapter.read(),state=structuredClone(current?checkedReminderState(current.value):newReminderState());
  const result=mutate(state);if(result?.changed===false)return result.value;
  state.reminders=state.reminders.filter(row=>retained(row,now()));state.revision=crypto.randomUUID();state.updatedAt=new Date(now()).toISOString();checkedReminderState(state);
  try{await adapter.write(state,current?.etag??null);return result?.value;}
  catch(error){
   // A first create may commit before a lost response or race another writer.
   // Re-read only the initial-object case; invalid storage must never be reset.
   const conflict=adapter.isConflict(error)||!current&&!!(await adapter.read());
   if(!conflict)throw error;
   if(attempt===attempts-1)fail('Reminder storage is busy. Retry with the same request ID.','REMINDER_STORAGE_BUSY',503);
   await sleep(Math.min(250,15*2**attempt));
  }
 }
}
export function singaporeReminderInput(value){
 if(typeof value!=='string'||!/^20\d{2}-\d{2}-\d{2}T[0-2]\d:[0-5]\d$/.test(value))return null;
 const at=value+':00+08:00';return iso(at)?new Date(at).toISOString():null;
}
