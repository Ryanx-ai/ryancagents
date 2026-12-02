import {checkedCalendarSchedule} from './calendar-schedule.mjs';
import {OfficeStorageError} from './office-store.mjs';

const MINUTE=60000;
const object=value=>!!value&&typeof value==='object'&&!Array.isArray(value);
const keys=(value,allowed)=>object(value)&&Object.keys(value).every(key=>allowed.includes(key));
const text=(value,max)=>typeof value==='string'&&value.length>0&&value.length<=max&&!/[\u0000-\u001f\u007f]/.test(value);
const iso=value=>typeof value==='string'&&value.length<=40&&/^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d{1,9})?(?:Z|[+-](?:[01]\d|2[0-3]):[0-5]\d)$/.test(value)&&Number.isFinite(Date.parse(value))&&new Date(value.slice(0,10)+'T00:00:00Z').toISOString().slice(0,10)===value.slice(0,10);
const stamp=value=>new Date(value).toISOString();
const FIELDS=['schemaVersion','mode','status','appliedAt','verifiedAt','expiresAt','restoresAt','restorePolicy','cadenceMinutes','exceptions','calendarSchedule'];
export const USAGE_EXCEPTIONS=Object.freeze(['calendar_unchanged','daily_briefing_unchanged','finite_followups_unchanged','manual_tasks_available']);
function fail(message,code='USAGE_INPUT',status=400){throw new OfficeStorageError(code,message,status);}

export function validateUsageReceipt(value,now=Date.now()){
 if(!keys(value,FIELDS)||value.schemaVersion!==1||!['low_usage','normal'].includes(value.mode)||!['partial','verified'].includes(value.status)||!iso(value.appliedAt)||!iso(value.verifiedAt)||!(value.expiresAt===null||iso(value.expiresAt))||!(value.restoresAt===null||iso(value.restoresAt))||value.restorePolicy!=='manual'||!keys(value.cadenceMinutes,['outreach','calendar'])||!['outreach','calendar'].every(key=>key==='calendar'&&value.calendarSchedule&&value.cadenceMinutes[key]===null||Number.isSafeInteger(value.cadenceMinutes[key])&&value.cadenceMinutes[key]>=1&&value.cadenceMinutes[key]<=1440)||!Array.isArray(value.exceptions)||value.exceptions.length>USAGE_EXCEPTIONS.length||value.exceptions.some(item=>!USAGE_EXCEPTIONS.includes(item))||new Set(value.exceptions).size!==value.exceptions.length)fail('A complete verified source-usage receipt is required.');
 const calendarSchedule=value.calendarSchedule===undefined?undefined:checkedCalendarSchedule(value.calendarSchedule);
 if(calendarSchedule&&value.cadenceMinutes.calendar!==null)fail('Fixed Calendar times replace interval cadence.');
 const applied=Date.parse(value.appliedAt),verified=Date.parse(value.verifiedAt);
 if(applied>verified||verified>now+MINUTE||value.expiresAt!==null&&Date.parse(value.expiresAt)<applied||value.restoresAt!==null&&(value.mode!=='normal'||Date.parse(value.restoresAt)<applied||Date.parse(value.restoresAt)>verified))fail('Source-usage times must describe an applied, verified change. Automatic restoration is not supported.');
 return {...(calendarSchedule?{calendarSchedule}:{}),schemaVersion:1,mode:value.mode,status:value.status,appliedAt:stamp(value.appliedAt),verifiedAt:stamp(value.verifiedAt),expiresAt:value.expiresAt===null?null:stamp(value.expiresAt),restoresAt:value.restoresAt===null?null:stamp(value.restoresAt),restorePolicy:'manual',cadenceMinutes:{outreach:value.cadenceMinutes.outreach,calendar:value.cadenceMinutes.calendar},exceptions:USAGE_EXCEPTIONS.filter(item=>value.exceptions.includes(item))};
}

// Only this local adapter reads Manager's richer receipt. Its automation IDs,
// names, RRULEs, thread mappings and free-form scope never reach board storage.
export function normalizeManagerUsageReceipt(value,now=Date.now()){
 if(!keys(value,[...FIELDS,'sources','scope','newWave'])||!Array.isArray(value.sources)||value.sources.length<1||value.sources.length>50||!text(value.scope,2000)||!text(value.newWave,2000)||!Array.isArray(value.exceptions))fail('Manager source-usage readback is incomplete.');
 for(const source of value.sources)if(!keys(source,['automationId','name','rrule','status','targetThreadId','updatedAt'])||!text(source.automationId,200)||!text(source.name,300)||!text(source.rrule,1000)||!['ACTIVE','PAUSED'].includes(source.status)||!text(source.targetThreadId,200)||!Number.isSafeInteger(source.updatedAt)||source.updatedAt<0)fail('Manager automation readback is invalid.');
 const known=new Map([
  ['Scheduler stays at15minutes to protect appointment handling','calendar_unchanged'],
  ['Daily9ambriefing unchanged','daily_briefing_unchanged'],
  ['Finite OOO jobs unchanged','finite_followups_unchanged'],
  ['Active manual tasks remain available','manual_tasks_available'],
 ]);
 const exceptions=value.exceptions.map(item=>USAGE_EXCEPTIONS.includes(item)?item:known.get(item));
 if(exceptions.some(item=>!item))fail('Manager exceptions need explicit normalization before publication.');
 if(value.restorePolicy!=='manual'&&value.restorePolicy!=='No automatic restore authorised; Monday budget reset is context, not an instruction to restore cadence.')fail('Only an explicit manual restoration policy is supported.');
 return validateUsageReceipt(Object.fromEntries(FIELDS.map(key=>[key,key==='exceptions'?exceptions:key==='restorePolicy'?'manual':value[key]])),now);
}

export function checkedUsageReceipt(value){
 try{return validateUsageReceipt(value,Infinity);}catch{fail('Source-usage storage needs attention. Existing board data was kept.','USAGE_STORAGE_INVALID',503);}
}
export function usageView(value,now=Date.now()){
 return {...structuredClone(value),expired:value.expiresAt!==null&&Date.parse(value.expiresAt)<=now};
}
export function outreachFreshnessMinutes(value,now=Date.now()){
 return value?.mode==='low_usage'&&(!value.expiresAt||Date.parse(value.expiresAt)>now)?value.cadenceMinutes.outreach+10:25;
}
export function ingestBoardUsage(state,value,now=Date.now()){
 const input=validateUsageReceipt(value,now),previous=state.usage;
 if(previous){
  const last=Date.parse(previous.verifiedAt),next=Date.parse(input.verifiedAt);
  if(next<last||Date.parse(input.appliedAt)<Date.parse(previous.appliedAt))fail('A newer source-usage receipt is already published.','USAGE_STALE',409);
  if(next===last){if(JSON.stringify(input)===JSON.stringify(checkedUsageReceipt(previous)))return {changed:false,value:{ok:true,changed:false}};fail('Conflicting source-usage receipts have the same verification time.','USAGE_CONFLICT',409);}
 }
 state.usage=input;return {value:{ok:true,changed:true}};
}
