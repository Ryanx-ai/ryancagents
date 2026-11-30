import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {newReminderState,checkedReminderState,checkedReminderView,validateReminderCreate,createReminder,updateReminder,reminderView,reminderStatus,atomicReminderUpdate,singaporeReminderInput} from '../lib/reminders.mjs';

const NOW=Date.parse('2026-11-30T05:00:00Z'),DAY=86400000;
const input=(extra={})=>({id:randomUUID(),prompt:'Fixture reminder',dueAt:new Date(NOW+3600000).toISOString(),...extra});
function fixture(initial=null){let value=initial?structuredClone(initial):null,revision=0,writes=0,lose=false,unavailable=false;return {
 adapter:{async read(){return value?{value:structuredClone(value),etag:String(revision)}:null;},async write(next,etag){if(unavailable)throw Error('Storage unavailable');if(etag!==(value?String(revision):null))throw Object.assign(Error('Conflict'),{conflict:true});value=structuredClone(next);revision++;writes++;if(lose){lose=false;throw Error('Lost response');}},isConflict:error=>error.conflict===true},
 get state(){return value;},get writes(){return writes;},loseNext(){lose=true;},fail(){unavailable=true;}};
}
const update=(f,fn)=>atomicReminderUpdate(f.adapter,fn,{sleep:async()=>{},now:()=>NOW});

test('explicit Singapore dates normalize correctly and ambiguous or impossible inputs are rejected',()=>{
 assert.equal(singaporeReminderInput('2026-12-01T00:15'),'2026-11-30T16:15:00.000Z');
 for(const value of ['tomorrow','2026-02-30T09:00','2026-11-30T24:00','2026-11-30T09:00Z'])assert.equal(singaporeReminderInput(value),null);
 assert.equal(validateReminderCreate(input({dueAt:'2026-11-30T14:00:00+08:00'})).dueAt,'2026-11-30T06:00:00.000Z');
 for(const extra of [{dueAt:'2026-11-30T14:00'},{dueAt:'2026-02-30T14:00:00Z'},{prompt:' '},{prompt:'x'.repeat(1001)},{prompt:'Hidden\0text'},{id:'__proto__'},{agentId:'manager'},{execute:true}])assert.throws(()=>validateReminderCreate(input(extra)));
 assert.throws(()=>createReminder(newReminderState(),input({dueAt:new Date(NOW).toISOString()}),NOW),error=>error.code==='REMINDER_PAST');
});
test('a due reminder survives offline time and reload without claiming execution or a delivery write',()=>{
 const state=newReminderState(),row=createReminder(state,input(),NOW).value.reminder;
 assert.equal(reminderStatus(row,NOW),'scheduled');assert.equal(reminderStatus(row,NOW+3600000),'due');
 const before=JSON.stringify(state),reloaded=checkedReminderState(JSON.parse(before));
 const view=reminderView(reloaded,NOW+90*DAY);assert.equal(view.reminders.length,1);assert.equal(reminderStatus(view.reminders[0],NOW+90*DAY),'due');
 assert.equal(JSON.stringify(state),before);assert.doesNotMatch(JSON.stringify(view),/executed|dispatched|delivered|completedAt/);checkedReminderView(view);
});
test('simultaneous first creates and independent cancellations preserve all reminders',async()=>{
 const f=fixture(),a=input(),b=input();await Promise.all([update(f,s=>createReminder(s,a,NOW)),update(f,s=>createReminder(s,b,NOW))]);
 assert.equal(f.state.reminders.length,2);assert.equal(f.writes,2);
 await Promise.all([update(f,s=>updateReminder(s,{id:a.id,version:1,action:'cancel'},NOW+1)),update(f,s=>updateReminder(s,{id:b.id,version:1,action:'cancel'},NOW+2))]);
 assert.ok(f.state.reminders.every(row=>row.cancelledAt));assert.equal(f.writes,4);
});
test('lost create response and retry after cancellation never recreate a reminder',async()=>{
 const f=fixture(),value=input();f.loseNext();const created=await update(f,s=>createReminder(s,value,NOW));assert.equal(created.created,false);assert.equal(f.writes,1);
 await update(f,s=>updateReminder(s,{id:value.id,version:1,action:'cancel'},NOW+1));
 const retry=await update(f,s=>createReminder(s,value,NOW+2));assert.equal(retry.created,false);assert.ok(retry.reminder.cancelledAt);assert.equal(f.writes,2);
 await assert.rejects(update(f,s=>createReminder(s,{...value,prompt:'Changed after timeout'},NOW)),error=>error.code==='REMINDER_ID_CONFLICT');
});
test('racing cancel versus acknowledge has one winner and reports current state',async()=>{
 const f=fixture(),value=input();await update(f,s=>createReminder(s,value,NOW));
 const results=await Promise.allSettled(['cancel','acknowledge'].map(action=>update(f,s=>updateReminder(s,{id:value.id,version:1,action},NOW+3600001))));
 assert.equal(results.filter(result=>result.status==='fulfilled').length,1);
 const failure=results.find(result=>result.status==='rejected').reason;assert.equal(failure.code,'REMINDER_CONFLICT');assert.equal(failure.current.version,2);
 const row=f.state.reminders[0],action=row.cancelledAt?'cancel':'acknowledge',writes=f.writes;
 await update(f,s=>updateReminder(s,{id:row.id,version:1,action},NOW+3600002));assert.equal(f.writes,writes);
 assert.ok(!!row.cancelledAt!==!!row.acknowledgedAt);
});
test('only due reminders can be acknowledged; unfinished rows never expire at capacity',()=>{
 const state=newReminderState(),old=input({dueAt:new Date(NOW-40*DAY).toISOString()});
 const pending=createReminder(state,old,NOW-41*DAY).value.reminder;
 const finished=createReminder(state,input({dueAt:new Date(NOW-40*DAY).toISOString()}),NOW-41*DAY).value.reminder;
 updateReminder(state,{id:finished.id,version:1,action:'acknowledge'},NOW-39*DAY);
 const future=createReminder(state,input(),NOW).value.reminder;
 assert.throws(()=>updateReminder(state,{id:future.id,version:1,action:'acknowledge'},NOW),/not due/);
 assert.ok(state.reminders.some(row=>row.id===pending.id));assert.ok(!state.reminders.some(row=>row.id===finished.id));
 while(state.reminders.length<200)createReminder(state,input(),NOW);
 assert.throws(()=>createReminder(state,input(),NOW),error=>error.code==='REMINDER_CAPACITY');assert.equal(state.reminders.length,200);
});
test('corrupt envelopes, quota failures and missing actions never overwrite prior data',async()=>{
 for(const broken of [{version:2},{...newReminderState(),privateUnknown:'preserve'},{...newReminderState(),reminders:[null]}]){
  const f=fixture(broken);await assert.rejects(update(f,s=>createReminder(s,input(),NOW)),error=>error.code==='REMINDER_STORAGE_INVALID');assert.equal(f.writes,0);assert.deepEqual(f.state,broken);
 }
 const f=fixture();await assert.rejects(update(f,s=>updateReminder(s,{id:randomUUID(),version:1,action:'cancel'},NOW)),error=>error.code==='REMINDER_NOT_FOUND');assert.equal(f.writes,0);
 await update(f,s=>createReminder(s,input(),NOW));const before=structuredClone(f.state);f.fail();await assert.rejects(update(f,s=>createReminder(s,input(),NOW)),/Storage unavailable/);assert.deepEqual(f.state,before);assert.equal(f.writes,1);
});
