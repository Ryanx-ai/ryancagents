import test from 'node:test';
import assert from 'node:assert/strict';
import {pollRetryDelay,pollRetryAfter,createVisiblePoller} from '../lib/polling.mjs';
test('browser polling slows exponentially after repeated failures and caps ordinary backoff',()=>{
 assert.deepEqual([1,2,3,4,5,6,7,99].map(n=>pollRetryDelay(n,null)),[10000,20000,40000,80000,160000,300000,300000,300000]);
 assert.equal(pollRetryDelay(1,null),10000);
});
test('numeric and date Retry-After headers can extend the five-minute backoff',()=>{
 const now=Date.parse('2026-11-26T09:00:00Z');
 assert.equal(pollRetryDelay(1,'60',now),60000);assert.equal(pollRetryDelay(1,'1800',now),1800000);
 assert.equal(pollRetryDelay(2,'Thu, 26 Nov 2026 09:10:00 GMT',now),600000);assert.equal(pollRetryDelay(99,'7200',now),3600000);
});
test('invalid or expired Retry-After values do not collapse the polling delay',()=>{
 const now=Date.parse('2026-11-26T09:00:00Z');
 for(const value of ['bad','-5','0','Thu, 26 Nov 2026 08:00:00 GMT'])assert.equal(pollRetryDelay(3,value,now),40000);
 assert.equal(pollRetryDelay(NaN,'bad',now),10000);
});

function clock(){let time=0,next=0;const timers=new Map();return {now:()=>time,setTimer(fn,delay){timers.set(++next,{fn,at:time+delay});return next;},clearTimer(id){timers.delete(id);},advance(ms){time+=ms;for(const [id,timer] of [...timers])if(timer.at<=time){timers.delete(id);timer.fn();}},get timers(){return timers.size;},get nextAt(){return Math.min(...[...timers.values()].map(t=>t.at));}};}
const settle=async()=>{for(let i=0;i<8;i++)await Promise.resolve();};
test('timer, focus and reconnect wakes share an in-flight request and enforce minimum spacing',async()=>{
 const c=clock();let calls=0,release;const poller=createVisiblePoller({...c,task:()=>{calls++;return new Promise(resolve=>{release=resolve;});}});
 const first=poller.start();await settle();assert.equal(calls,1);assert.equal(poller.wake(),first);assert.equal(poller.visibilityChanged(),first);
 release(10000);await first;await poller.wake();assert.equal(calls,1);assert.equal(c.nextAt,1000);
 c.advance(1000);await settle();assert.equal(calls,2);release(10000);await settle();poller.stop();assert.equal(c.timers,0);
});
test('hidden tabs have no polling timer and wake safely on return without resetting Retry-After',async()=>{
 const c=clock();let shown=true,calls=0;const poller=createVisiblePoller({...c,visible:()=>shown,task:async()=>{calls++;return {delay:300000,retryAfterMs:30000};}});
 await poller.start();shown=false;await poller.visibilityChanged();assert.equal(c.timers,0);c.advance(10000);await poller.wake();assert.equal(calls,1);
 shown=true;await poller.visibilityChanged();assert.equal(calls,1);assert.equal(c.nextAt,30000);
 c.advance(20000);await settle();assert.equal(calls,2);poller.stop();
});
test('reconnect can recover ordinary backoff but cannot bypass an explicit server hold',async()=>{
 const c=clock();let calls=0;const poller=createVisiblePoller({...c,task:async()=>{calls++;return {delay:300000,retryAfterMs:calls===1?0:60000};}});
 await poller.start();c.advance(2000);await poller.wake();assert.equal(calls,2);c.advance(2000);await poller.wake();assert.equal(calls,2);assert.equal(c.nextAt,62000);poller.stop();
 assert.equal(pollRetryAfter('1800'),1800000);assert.equal(pollRetryAfter('invalid'),0);
});
test('stopping while a request settles never installs another timer',async()=>{
 const c=clock();let release;const poller=createVisiblePoller({...c,task:()=>new Promise(resolve=>{release=resolve;})});
 const pending=poller.start();await settle();poller.stop();release(1500);await pending;assert.equal(c.timers,0);await poller.wake();assert.equal(c.timers,0);
});
