import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {createReminderClient} from '../lib/reminder-client.mjs';
import {newReminderState,createReminder} from '../lib/reminders.mjs';
const NOW=Date.parse('2026-11-30T05:00:00Z');
const row=()=>createReminder(newReminderState(),{id:randomUUID(),prompt:'Fixture reminder',dueAt:new Date(NOW+3600000).toISOString()},NOW).value.reminder;
const json=(body,status=200,headers={})=>new Response(JSON.stringify(body),{status,headers:{'Content-Type':'application/json',...headers}});
const deferred=()=>{let resolve,reject;const promise=new Promise((a,b)=>{resolve=a;reject=b;});return {promise,resolve,reject};};
const settle=async()=>{for(let i=0;i<12;i++)await Promise.resolve();};
function harness(request){let now=0,state,shown=true,id=0;const timers=new Map();return {
 client:createReminderClient({request,onChange:value=>{state=value;},visible:()=>shown,now:()=>now,setTimer(fn,delay){timers.set(++id,{fn,at:now+delay});return id;},clearTimer(key){timers.delete(key);}}),
 get state(){return state;},get timers(){return timers.size;},set shown(value){shown=value;},advance(ms){now+=ms;for(const [key,timer] of [...timers])if(timer.at<=now){timers.delete(key);timer.fn();}},
 };}
test('closed panels load once; only visible open panels poll and unchanged reads retain data',async()=>{
 let calls=0;const saved=row(),h=harness(async()=>++calls===1?json({version:1,reminders:[saved]},200,{ETag:'"fixture"'}):new Response(null,{status:304}));
 await h.client.start();assert.equal(calls,1);assert.equal(h.timers,0);h.client.setOpen(true);h.advance(1000);await settle();assert.equal(calls,2);assert.deepEqual(h.state.reminders,[saved]);assert.equal(h.timers,1);
 h.shown=false;h.client.visibilityChanged();assert.equal(h.timers,0);h.advance(60000);assert.equal(calls,2);
 h.shown=true;h.client.visibilityChanged();await settle();assert.equal(calls,3);h.client.setOpen(false);assert.equal(h.timers,0);h.client.stop();
});
test('an older GET cannot erase a successful reminder creation',async()=>{
 const read=deferred(),saved=row(),h=harness(async(_url,init)=>init.method==='POST'?json({reminder:saved,created:true},201):read.promise);
 const pending=h.client.start();await settle();await h.client.create({id:saved.id,prompt:saved.prompt,dueAt:saved.dueAt});
 read.resolve(json({version:1,reminders:[]},200,{ETag:'"older"'}));await pending;
 assert.deepEqual(h.state.reminders,[saved]);h.client.stop();
});
test('a changed reminder from another screen is reconciled without reporting success',async()=>{
 const saved=row(),cancelled={...saved,version:2,cancelledAt:new Date(NOW+10).toISOString()},h=harness(async(_url,init)=>init.method?json({error:'Changed elsewhere',current:cancelled},409):json({version:1,reminders:[saved]}));
 await h.client.start();await assert.rejects(h.client.update(saved,'acknowledge'),/Changed elsewhere/);assert.equal(h.state.reminders[0].cancelledAt,cancelled.cancelledAt);assert.equal(h.state.busy,null);h.client.stop();
});
test('save failures preserve saved reminders and retry the same request ID',async()=>{
 const saved=row(),next=row(),ids=[],h=harness(async(_url,init)=>{if(!init.method)return json({version:1,reminders:[saved]});ids.push(JSON.parse(init.body).id);return json({error:'Storage unavailable'},503,{'Retry-After':'30'});});
 await h.client.start();const input={id:next.id,prompt:next.prompt,dueAt:next.dueAt};await assert.rejects(h.client.create(input),/Storage unavailable/);assert.deepEqual(h.state.reminders,[saved]);
 await assert.rejects(h.client.create(input),/asked us to wait/);assert.equal(ids.length,1);h.advance(30000);await assert.rejects(h.client.create(input),/Storage unavailable/);assert.deepEqual(ids,[next.id,next.id]);h.client.stop();
});
test('locking aborts pending work and late bodies never repopulate private state',async()=>{
 const body=deferred(),saved=row();let signal,changes=0;
 const client=createReminderClient({request:async(_url,init)=>{signal=init.signal;return {status:200,ok:true,headers:new Headers(),json:()=>body.promise};},onChange:()=>{changes++;}});
 const pending=client.start();await settle();client.stop();const before=changes;assert.equal(signal.aborted,true);body.resolve({version:1,reminders:[saved]});await pending;assert.equal(changes,before);
});
test('malformed responses do not replace a valid reminder list or validator',async()=>{
 const saved=row();let calls=0;const h=harness(async()=>++calls===1?json({version:1,reminders:[saved]},200,{ETag:'"valid"'}):json({version:1,reminders:[null]},200,{ETag:'"invalid"'}));
 await h.client.start();h.advance(1000);await h.client.refresh();assert.deepEqual(h.state.reminders,[saved]);assert.match(h.state.error,/completely/);h.client.stop();
});
