import test from 'node:test';
import assert from 'node:assert/strict';
import {createHqRefresh,emptyHqRefresh} from '../lib/hq-refresh.mjs';

const urls=['/api/activity','/api/messages','/api/board?followups=1&day=2026-12-03','/api/reminders'];
const bodies=[{connection:'connected',snapshot:null},{messages:[],completions:[],completed:{},reviewed:{}},{version:1,day:'2026-12-03',notes:[]},{version:1,reminders:[]}];
const response=body=>new Response(JSON.stringify(body),{headers:{'content-type':'application/json'}});
function setup(){
 const changes=[],timers=new Map();let timerId=0;
 const control=createHqRefresh({onChange:value=>changes.push(value),setTimer:fn=>{timers.set(++timerId,fn);return timerId;},clearTimer:id=>timers.delete(id)});
 return {control,changes,timers,timeout(){for(const fn of [...timers.values()])fn();},get state(){return changes.at(-1)||emptyHqRefresh();}};
}

test('a resolved poller wake is not a refresh receipt; actual validated reads finish the refresh',async()=>{
 const h=setup();let wakes=0;
 assert.equal(h.control.start(urls.map(()=>async()=>{wakes++;})),true);
 await Promise.resolve();assert.equal(wakes,4);assert.equal(h.state.busy,true);
 assert.equal(h.control.start([()=>{wakes++;}]),false);assert.equal(wakes,4);
 for(let i=0;i<urls.length;i++){
  const r=response(bodies[i]);await h.control.response(urls[i],r);
  assert.deepEqual(await r.json(),bodies[i],'observation leaves the original response readable');
  assert.equal(h.state.busy,i<urls.length-1);
 }
 assert.equal(h.state.result,'success');assert.match(h.state.message,/Source check times remain unchanged/);assert.equal(h.timers.size,0);
});

test('conditional 304 receipts count without parsing an empty response or bypassing server holds',async()=>{
 const h=setup();h.control.start([]);
 for(const url of urls.slice(0,3))await h.control.response(url,new Response(null,{status:304}));
 assert.equal(h.state.busy,true);
 h.timeout();assert.equal(h.state.result,'error');assert.match(h.state.message,/Reminders/);assert.match(h.state.message,/delayed or unavailable/);
 await h.control.response(urls[3],new Response(null,{status:304}));assert.equal(h.state.result,'error','a late response cannot turn a timed-out refresh green');
});

test('HTTP, network and malformed responses give a partial error instead of false success',async()=>{
 const h=setup();h.control.start([]);
 await h.control.response(urls[0],new Response('Unavailable',{status:503}));
 h.control.failed(urls[1]);
 await h.control.response(urls[2],response({...bodies[2],day:'2026-12-02'}));
 await h.control.response(urls[3],response(bodies[3]));
 assert.equal(h.state.result,'error');assert.match(h.state.message,/Agent activity/);assert.match(h.state.message,/Chat history and reviews/);assert.match(h.state.message,/Calendar, tasks and pipeline/);assert.match(h.state.message,/Previously loaded data is kept/);assert.doesNotMatch(h.state.message,/Reminders/);
});

test('invalid review state and reminder rows cannot produce a success receipt',async()=>{
 const h=setup();h.control.start([]);
 await h.control.response(urls[0],response(bodies[0]));
 await h.control.response(urls[1],response({...bodies[1],completed:{task:false}}));
 await h.control.response(urls[2],response(bodies[2]));
 await h.control.response(urls[3],response({version:1,reminders:[{id:'invalid'}]}));
 assert.equal(h.state.result,'error');assert.match(h.state.message,/Chat history and reviews; Reminders/);
});

test('lock/unmount invalidates pending body reads and cannot affect the next session',async()=>{
 const h=setup();h.control.start([]);let release;
 const pending=h.control.response(urls[0],{ok:true,status:200,clone:()=>({json:()=>new Promise(resolve=>{release=resolve;})})});
 h.control.stop();assert.equal(h.timers.size,0);
 h.control.start([]);const count=h.changes.length;release(bodies[0]);await pending;
 assert.equal(h.changes.length,count);
 for(const url of urls.slice(1))await h.control.response(url,new Response(null,{status:304}));
 assert.equal(h.state.busy,true,'the old session receipt must not satisfy the new run');
 await h.control.response(urls[0],response(bodies[0]));assert.equal(h.state.result,'success');
});

test('a mutation interrupts the check; unrelated reads do not count and retry remains available',async()=>{
 const h=setup();h.control.start([]);await h.control.response('/api/other',response({ok:true}));assert.equal(h.state.busy,true);
 h.control.interrupted();assert.equal(h.state.result,'error');assert.match(h.state.message,/change is being saved/);assert.equal(h.timers.size,0);
 assert.equal(h.control.start([]),true);for(const url of urls)await h.control.response(url,new Response(null,{status:304}));assert.equal(h.state.result,'success');
});
