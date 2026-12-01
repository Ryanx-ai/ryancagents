import test from 'node:test';import assert from 'node:assert/strict';
import {activityPollInterval,historyPollInterval,parseLowPower} from '../lib/low-power.mjs';
import {createVisiblePoller} from '../lib/polling.mjs';
test('low power slows idle reads only; open chats and waiting replies retain responsive cadence',()=>{
 assert.equal(activityPollInterval(true),60000);assert.equal(historyPollInterval(true),60000);
 for(const low of [true,false]){assert.equal(activityPollInterval(low,true),10000);assert.equal(historyPollInterval(low,true),1500);assert.equal(historyPollInterval(low,false,true),10000);}
 assert.equal(activityPollInterval(false),10000);assert.equal(historyPollInterval(false),10000);
});
test('preference defaults on and accepts only a versioned boolean without silently overwriting malformed data',()=>{
 assert.deepEqual(parseLowPower(null),{enabled:true,error:''});assert.deepEqual(parseLowPower('{"version":1,"enabled":false}'),{enabled:false,error:''});
 for(const value of ['bad','{"version":2,"enabled":false}','{"version":1,"enabled":"false"}']){assert.equal(parseLowPower(value).enabled,true);assert.ok(parseLowPower(value).error);}
});
test('manual wake replaces the low-power wait and a pending reply uses the fast interval',async t=>{
 t.mock.timers.enable({apis:['setTimeout']});let now=0,pending=false,visible=true,calls=0;
 const poller=createVisiblePoller({task:async()=>{calls++;return historyPollInterval(true,pending);},visible:()=>visible,now:()=>now});
 await poller.start();assert.equal(calls,1);now=1500;pending=true;await poller.wake();assert.equal(calls,2);
 now+=1500;t.mock.timers.tick(1500);await Promise.resolve();await Promise.resolve();assert.equal(calls,3);
 visible=false;await poller.visibilityChanged();now+=60000;t.mock.timers.tick(60000);assert.equal(calls,3);poller.stop();
});
