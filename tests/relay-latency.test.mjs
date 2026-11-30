import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {PromptRelay,RECEIPT_RETRY_MS} from '../scripts/prompt-relay.mjs';
const id='20261126-bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb';
const laterId='20261126-cccccccc-cccc-cccc-cccc-cccccccccccc';
const stamp=new Date().toISOString();
const command=(agentId='scheduler',messageId=id)=>({id:messageId,agentId,prompt:'Read-only fixture request',createdAt:stamp,status:'pending'});
async function relay(t,runner=async()=>{},planner){const dir=await mkdtemp(path.join(tmpdir(),'ryan-fast-relay-'));const r=new PromptRelay({codexPath:'/fixture/codex',agents:[{id:'scheduler',threadId:'fixture-chat'}]},path.join(dir,'journal.json'),runner,planner);t.after(async()=>{await r.receiptTask?.catch(()=>{});await r.saveChain?.catch(()=>{});await rm(dir,{recursive:true,force:true});});await r.load();return r;}

test('queue pickup flushes its receipt in the same tick and unchanged polls do not redispatch',async t=>{
 let dispatched=0;const r=await relay(t,async()=>{dispatched++;});const calls=[];
 r.request=async(method,body,query)=>{calls.push({method,body,query});return method==='GET'?(query.revision?{revision:'one',unchanged:true}:{revision:'one',messages:[command()]}):{ok:true};};
 await r.tick();assert.equal(dispatched,1);assert.equal(calls[0].query.recover,'1');assert.equal(calls[1].method,'PATCH');assert.equal(calls[1].body.status,'queued');assert.ok(calls[1].body.pickedUpAt);assert.ok(calls[1].body.queuedAt);
 await r.tick();assert.equal(dispatched,1);assert.equal(calls[2].query.recover,undefined);assert.equal(calls[2].query.revision,'one');assert.equal(calls.length,3);
});
test('periodic recovery runs even when the queue revision has not changed',async t=>{
 const r=await relay(t);const queries=[];r.request=async(method,body,query)=>{queries.push(query);return {revision:'one',messages:[]};};
 await r.tick();await r.tick();r.nextRecoveryAt=Date.now()-1;await r.tick();assert.equal(queries[0].recover,'1');assert.equal(queries[1].recover,undefined);assert.equal(queries[2].recover,'1');
});
test('a failed queue read retains its cursor and still flushes newly observed replies',async t=>{
 const r=await relay(t);r.queueRevision='before';r.entries[id]={...command(),status:'replied',reply:'Fixture result',dirty:true};let patched=false;
 r.request=async(method)=>{if(method==='GET')throw new Error('queue unavailable');patched=true;return {ok:true};};
 await assert.rejects(r.tick(),/queue unavailable/);await r.flushReceipts();assert.equal(r.queueRevision,'before');assert.equal(r.nextRecoveryAt,0);assert.equal(patched,true);assert.equal(r.entries[id].dirty,false);
});
test('a busy manager retains its next command even if subsequent revision checks are unchanged',async t=>{
 let release;const waiting=new Promise(resolve=>release=resolve);let plans=0;const r=await relay(t,undefined,async()=>{plans++;if(plans===1)await waiting;return {summary:'Fixture complete',assignments:[]};});
 r.request=async(method,body,query)=>method==='GET'?(query.revision?{revision:'one',unchanged:true}:{revision:'one',messages:[command('manager'),command('manager',laterId)]}):{ok:true};
 await r.tick();assert.equal(plans,1);assert.equal(r.pending.has(laterId),true);release();await r.managerTask;await r.tick();await r.managerTask;assert.equal(plans,2);assert.equal(r.entries[laterId].status,'replied');assert.equal(r.pending.size,0);
});
test('log observations arriving before queue CLI exits are not overwritten by a late queued status',async t=>{
 let r;r=await relay(t,async()=>{
  r.observe('scheduler',{type:'event_msg',timestamp:stamp,payload:{type:'user_message',message:command().prompt}});
  r.observe('scheduler',{type:'event_msg',timestamp:new Date(Date.parse(stamp)+1000).toISOString(),payload:{type:'task_complete',last_agent_message:'Fixture reply'}});
 });
 await r.dispatch(command());assert.equal(r.entries[id].status,'replied');assert.equal(r.entries[id].reply,'Fixture reply');assert.ok(r.entries[id].deliveredAt);assert.ok(r.entries[id].repliedAt);assert.ok(r.entries[id].queuedAt);
});
test('in-flight receipt writes cannot clear a newer observation',async t=>{
 const r=await relay(t);r.entries[id]={...command(),status:'queued',dirty:true};r.request=async()=>{r.entries[id].status='delivered';r.entries[id].deliveredAt=stamp;return {ok:true};};
 await r.flushReceipts();assert.equal(r.entries[id].dirty,true);assert.equal(r.entries[id].status,'delivered');
});
test('concurrent flush loops share one write and preserve a newer receipt for the next flush',async t=>{
 const r=await relay(t);let release;const blocked=new Promise(resolve=>release=resolve);const statuses=[];
 r.entries[id]={...command(),status:'queued',dirty:true};
 r.request=async(method,body)=>{statuses.push(body.status);if(statuses.length===1)await blocked;return {ok:true};};
 const first=r.flushReceipts(),overlapping=r.flushReceipts();assert.strictEqual(first,overlapping);assert.deepEqual(statuses,['queued']);
 r.entries[id].status='replied';r.entries[id].reply='Fixture reply';release();await first;assert.equal(r.entries[id].dirty,true);
 await r.flushReceipts();assert.deepEqual(statuses,['queued','replied']);assert.equal(r.entries[id].dirty,false);
 await r.flushReceipts();assert.equal(statuses.length,2);
});
test('partial receipt failure holds the flush guard until the remaining writes finish',async t=>{
 const r=await relay(t);let release;const blocked=new Promise(resolve=>release=resolve);let writes=0;
 r.entries[id]={...command(),status:'queued',dirty:true};r.entries[laterId]={...command('scheduler',laterId),status:'queued',dirty:true};
 r.request=async(method,body)=>{writes++;if(body.id===id)throw new Error('Fixture failure');await blocked;return {ok:true};};
 const first=r.flushReceipts();const rejected=assert.rejects(first,/Fixture failure/);await Promise.resolve();await Promise.resolve();
 assert.strictEqual(r.flushReceipts(),first);assert.equal(writes,2);release();await rejected;assert.equal(r.receiptTask,null);assert.equal(r.entries[id].dirty,true);assert.equal(r.entries[laterId].dirty,false);
});
test('bulk receipt recovery uses at most four concurrent writes and drains every dirty entry',async t=>{
 const r=await relay(t),releases=[];let inFlight=0,maximum=0,started=0;
 for(let i=0;i<13;i++)r.entries[`bulk-${i}`]={...command('scheduler',`bulk-${i}`),status:'replied',reply:`Result ${i}`,dirty:true};
 r.save=async()=>{};
 r.request=async()=>{started++;inFlight++;maximum=Math.max(maximum,inFlight);await new Promise(resolve=>releases.push(()=>{inFlight--;resolve();}));return {ok:true};};
 const flush=r.flushReceipts();assert.equal(started,4,'a recovery backlog cannot start an unbounded burst');assert.strictEqual(r.flushReceipts(),flush);
 for(let i=0;i<13;i++){assert.ok(releases.length>0);releases.shift()();await new Promise(resolve=>setImmediate(resolve));assert.ok(inFlight<=4);}
 await flush;assert.equal(started,13);assert.equal(maximum,4);assert.equal(inFlight,0);assert.ok(Object.values(r.entries).every(entry=>!entry.dirty));
});
test('a failed bulk flush stops starting requests, retains unsent/newer receipts, and waits for active writes before retry',async t=>{
 const r=await relay(t),requests=[],pending=[];let now=1000;
 r.receiptBackoff.now=()=>now;r.receiptBackoff.random=()=>0;r.save=async()=>{};
 for(let i=0;i<10;i++)r.entries[`bulk-${i}`]={...command('scheduler',`bulk-${i}`),status:'queued',dirty:true};
 r.request=async(method,body)=>{requests.push(body);return new Promise((resolve,reject)=>pending.push({resolve,reject}));};
 const first=r.flushReceipts(),rejected=assert.rejects(first,/busy/);assert.equal(requests.length,4);
 r.entries['bulk-0'].status='replied';r.entries['bulk-0'].reply='New result while the old receipt is in flight';
 pending[1].reject(Object.assign(new Error('busy'),{retryAfterMs:30000}));await Promise.resolve();await Promise.resolve();
 assert.strictEqual(r.flushReceipts(),first,'failed pool keeps its guard until remaining in-flight writes settle');
 pending[0].resolve({ok:true});pending[2].resolve({ok:true});pending[3].resolve({ok:true});await rejected;
 assert.equal(requests.length,4,'no queued worker starts after a known batch failure');assert.equal(r.receiptTask,null);
 assert.equal(r.entries['bulk-0'].dirty,true,'successful old write cannot clear a newer result');assert.equal(r.entries['bulk-1'].dirty,true);
 assert.ok(['bulk-2','bulk-3'].every(id=>r.entries[id].dirty===false));assert.ok(Array.from({length:6},(_,i)=>r.entries[`bulk-${i+4}`]).every(entry=>entry.dirty));
 await r.flushReceipts();assert.equal(requests.length,4,'backoff blocks an immediate retry storm');
 now+=30000;r.request=async(method,body)=>{requests.push(body);return {ok:true};};await r.flushReceipts();
 assert.equal(requests.length,12,'retry writes only the eight remaining/newer receipts');assert.equal(requests[4].status,'replied');assert.match(requests[4].reply,/New result/);assert.ok(Object.values(r.entries).every(entry=>!entry.dirty));
});
test('queue and receipt retries perform no network calls during their failure backoff',async t=>{
 const r=await relay(t);let now=1000;let reads=0,writes=0;
 r.queueBackoff.now=()=>now;r.queueBackoff.random=()=>0;r.receiptBackoff.now=()=>now;r.receiptBackoff.random=()=>0;
 r.entries[id]={...command(),status:'replied',reply:'Keep this reply',dirty:true};
 r.request=async method=>{if(method==='GET'){reads++;throw Object.assign(new Error('Storage unavailable'),{retryAfterMs:30000});}writes++;throw Object.assign(new Error('Storage unavailable'),{retryAfterMs:30000});};
 await assert.rejects(r.tick(),/Storage unavailable/);await r.receiptTask?.catch(()=>{});assert.equal(reads,1);assert.equal(writes,1);
 for(let i=0;i<10;i++){await r.tick();await r.flushReceipts();}assert.equal(reads,1);assert.equal(writes,1);assert.equal(r.entries[id].dirty,true);
 now+=30000;r.request=async method=>{if(method==='GET'){reads++;return {revision:'after',messages:[]};}writes++;return {ok:true};};
 await r.tick();await r.flushReceipts();assert.equal(reads,2);assert.equal(writes,2);assert.equal(r.entries[id].dirty,false);assert.equal(r.queueBackoff.failures,0);assert.equal(r.receiptBackoff.failures,0);
});

test('a held receipt pool does not delay later queue reads or dispatch and still has only one writer per entry',async t=>{
 const r=await relay(t);let release,reads=0,writes=0;const held=new Promise(resolve=>{release=resolve;});
 r.entries[id]={...command(),status:'replied',reply:'Old receipt',dirty:true};r.save=async()=>{};
 r.request=async(method,body)=>{if(method==='GET'){reads++;return {revision:String(reads),messages:reads===2?[command('scheduler',laterId)]:[]};}writes++;if(body.id===id)await held;return {ok:true};};
 try{
  await r.tick();assert.equal(writes,1);const inFlight=r.receiptTask;
  await r.tick();assert.equal(reads,2);assert.equal(r.entries[laterId].status,'queued');
  assert.strictEqual(r.flushReceipts(),inFlight);assert.equal(writes,1,'the held pool cannot start duplicate writes');
 }finally{release();}
 await r.flushReceipts();await r.flushReceipts();assert.equal(writes,2);assert.equal(r.entries[laterId].dirty,false);
});

test('a permanently rejected receipt is retained on cooldown while other receipts finish',async t=>{
 const r=await relay(t),calls=[];r.save=async()=>{};let now=Date.now();t.mock.method(Date,'now',()=>now);
 for(let index=0;index<9;index++)r.entries[`receipt-${index}`]={...command('scheduler',`receipt-${index}`),status:'replied',reply:`Fixture ${index}`,dirty:true};
 r.request=async(method,body)=>{calls.push(body.id);if(body.id==='receipt-0')throw Object.assign(new Error('Message relay PATCH HTTP 404'),{status:404});return {ok:true};};
 await r.flushReceipts();assert.equal(calls.length,9);assert.equal(r.entries['receipt-0'].dirty,true);assert.equal(r.entries['receipt-0'].receiptFailure.status,404);
 assert.ok(Object.values(r.entries).slice(1).every(entry=>!entry.dirty));assert.equal(r.receiptBackoff.failures,0);
 await r.flushReceipts();assert.equal(calls.length,9,'a single rejected receipt cannot cause a retry storm');
 now+=RECEIPT_RETRY_MS;await r.flushReceipts();assert.equal(calls.length,10,'rejected receipt remains recoverable rather than silently discarded');
 r.entries['receipt-0'].reply='New corrected receipt';r.request=async(method,body)=>{calls.push(body.id);return {ok:true};};
 await r.flushReceipts();assert.equal(calls.length,11,'changed receipt bypasses its old rejection cooldown');assert.equal(r.entries['receipt-0'].dirty,false);assert.equal(r.entries['receipt-0'].receiptFailure,undefined);
});

test('CLI failures keep only safe diagnostic fields and never automatically resend',async t=>{
 const cases=[{code:'ENOENT',reason:'codex-missing'},{code:'EACCES',reason:'codex-denied'},{code:null,killed:true,signal:'SIGTERM',reason:'timeout'},{code:1,reason:'delivery-unconfirmed'}];
 for(const failure of cases){
  let calls=0;const r=await relay(t,async()=>{calls++;throw Object.assign(new Error('PRIVATE argv and prompt'),failure,{stdout:'PRIVATE output',stderr:'PRIVATE error'});});
  await r.dispatch(command());await r.dispatch(command());
  const entry=r.entries[id];assert.equal(calls,1);assert.equal(entry.status,'uncertain');assert.equal(entry.queuedAt,undefined);
  assert.equal(entry.dispatchDiagnostic.reason,failure.reason);assert.ok(entry.dispatchDiagnostic.at);assert.doesNotMatch(JSON.stringify(entry.dispatchDiagnostic),/PRIVATE/);assert.doesNotMatch(entry.reply,/PRIVATE/);
  assert.match(entry.reply,/retry|retried/);
 }
});

test('successful queue with a resume warning stays honest and cannot downgrade an observed delivery',async t=>{
 const r=await relay(t,async()=>({stdout:'Queued fixture',stderr:'Warning: failed to resume thread: PRIVATE daemon details'}));
 await r.dispatch(command());assert.equal(r.entries[id].status,'uncertain');assert.ok(r.entries[id].queuedAt);assert.equal(r.entries[id].dispatchDiagnostic.reason,'resume-unconfirmed');assert.match(r.entries[id].reply,/accepted the queued message/);assert.doesNotMatch(JSON.stringify(r.entries[id]),/PRIVATE/);
 const observed=await relay(t,async()=>{observed.observe('scheduler',{type:'event_msg',timestamp:stamp,payload:{type:'user_message',message:command().prompt}});return {stderr:'Warning: failed to resume thread'};});
 await observed.dispatch(command());assert.equal(observed.entries[id].status,'delivered');assert.equal(observed.entries[id].reply,undefined);
 const unrelated=await relay(t,async()=>({stdout:'Please resume failed work',stderr:'Warning: unrelated deprecated setting'}));
 await unrelated.dispatch(command());assert.equal(unrelated.entries[id].status,'queued');
});

test('exact observed delivery clears only its dispatch warning, retaining diagnostics and later real results',async t=>{
 for(const warning of [true,false]){
  const r=await relay(t,async()=>{if(warning)return {stderr:'Warning: failed to resume thread'};throw Object.assign(new Error('Fixture timeout'),{killed:true});});
  await r.dispatch(command());const entry=r.entries[id],diagnostic=structuredClone(entry.dispatchDiagnostic),initialReply=entry.reply;
  r.observe('scheduler',{type:'event_msg',timestamp:stamp,payload:{type:'user_message',message:'Unrelated request'}});
  assert.equal(entry.reply,initialReply);assert.equal(entry.status,'uncertain');
  r.observe('scheduler',{type:'event_msg',timestamp:new Date(Date.parse(stamp)+1).toISOString(),payload:{type:'user_message',message:command().prompt}});
  assert.equal(entry.status,'delivered');assert.equal(r.receipt(entry).reply,null);assert.deepEqual(entry.dispatchDiagnostic,diagnostic);
  r.observe('scheduler',{type:'event_msg',timestamp:new Date(Date.parse(stamp)+2).toISOString(),payload:{type:'task_complete',last_agent_message:'Actual Codex result'}});
  assert.equal(entry.status,'replied');assert.equal(entry.reply,'Actual Codex result');assert.deepEqual(entry.dispatchDiagnostic,diagnostic);
 }
});

test('exact open-turn recovery clears dispatch warnings but preserves real saved results',async t=>{
 for(const savedResult of [null,'Actual saved result']){
  const r=await relay(t,async()=>({stderr:'Warning: failed to resume thread'}));await r.dispatch(command());
  const entry=r.entries[id];entry.matchedAt=stamp;if(savedResult)entry.reply=savedResult;
  const diagnostic=structuredClone(entry.dispatchDiagnostic);
  r.historyRecord('scheduler',{type:'event_msg',timestamp:stamp,payload:{type:'task_started',turn_id:'fixture-turn'}});
  r.historyRecord('scheduler',{type:'response_item',timestamp:stamp,payload:{type:'message',role:'user',content:[{type:'input_text',text:command().prompt}]}});
  assert.equal(r.finishHistory('scheduler'),1);assert.equal(entry.status,'delivered');assert.equal(r.receipt(entry).reply,savedResult);assert.deepEqual(entry.dispatchDiagnostic,diagnostic);
 }
});
