import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {CompletionArchive,ARCHIVE_REQUEST_TIMEOUT_MS} from '../scripts/completion-archive.mjs';

const ending=offset=>({type:'event_msg',timestamp:new Date(Date.now()-10000+offset).toISOString(),payload:{type:'task_complete',last_agent_message:`Fixture output ${offset}`}});
async function fixture(t,request){
 const dir=await mkdtemp(path.join(tmpdir(),'hq-archive-http-')),file=path.join(dir,'archive.json');
 const archive=new CompletionArchive({url:'https://fixture.invalid',bridgeKey:'fixture'},file,request);
 t.after(async()=>{await archive.saveChain?.catch(()=>{});await rm(dir,{recursive:true,force:true});});
 await archive.load();return {archive,file};
}

for(const phase of ['fetch','success-body','error-body'])test(`archive deadline releases a stalled ${phase}, retains durable outputs and permits a safe retry`,async t=>{
 let started,release,signal,calls=0;
 const began=new Promise(resolve=>{started=resolve;}),held=new Promise(resolve=>{release=resolve;});
 const {archive,file}=await fixture(t,async(url,options)=>{
  calls++;signal=options.signal;started();
  if(phase==='fetch')return held;
  return {ok:phase!=='error-body',status:phase==='error-body'?503:200,headers:new Headers(),json:()=>held};
 });
 archive.observe('designer',ending(0));const ids=[...archive.pending.keys()];
 t.mock.timers.enable({apis:['setTimeout']});
 const first=archive.flush(),failure=assert.rejects(first,error=>error.code==='ARCHIVE_TIMEOUT'&&/Output history POST timed out/.test(error.message));
 await began;const shared=archive.inflight;
 const overlap=archive.flush(),overlapFailure=assert.rejects(overlap,error=>error.code==='ARCHIVE_TIMEOUT');
 assert.strictEqual(archive.inflight,shared);assert.equal(calls,1);
 assert.deepEqual(JSON.parse(await readFile(file,'utf8')).pending.map(item=>item.id),ids,'pending is saved before the upload starts');
 t.mock.timers.tick(ARCHIVE_REQUEST_TIMEOUT_MS);await failure;await overlapFailure;
 assert.equal(signal.aborted,true);assert.equal(archive.inflight,null);assert.equal(archive.pending.size,1);assert.deepEqual(archive.acknowledged,{});
 await archive.flush();assert.equal(calls,1,'the timed-out batch obeys retry backoff');
 const accepted={ok:true,accepted:ids};release(phase==='fetch'?{ok:true,status:200,json:async()=>accepted}:phase==='error-body'?{code:'STORAGE_UNAVAILABLE'}:accepted);
 for(let i=0;i<8;i++)await Promise.resolve();
 assert.equal(archive.pending.size,1,'late acceptance from an expired attempt cannot clear pending');assert.deepEqual(archive.acknowledged,{});
 assert.equal(JSON.parse(await readFile(file,'utf8')).pending.length,1);
 archive.request=async()=>{calls++;return Response.json(accepted);};archive.backoff.until=0;
 await archive.flush();assert.equal(calls,2);assert.equal(archive.pending.size,0);assert.equal(Object.keys(archive.acknowledged).length,1);assert.equal(archive.backoff.failures,0);
 const saved=JSON.parse(await readFile(file,'utf8'));assert.equal(saved.pending.length,0);assert.ok(saved.acknowledged[ids[0]]);
});

test('new outputs observed during a stalled upload survive both timeout and eventual retry',async t=>{
 let started;const began=new Promise(resolve=>{started=resolve;});
 const {archive,file}=await fixture(t,async()=>{started();return new Promise(()=>{});});
 archive.observe('designer',ending(0));t.mock.timers.enable({apis:['setTimeout']});
 const first=archive.flush(),failure=assert.rejects(first,error=>error.code==='ARCHIVE_TIMEOUT');await began;
 archive.observe('jenn',ending(1));t.mock.timers.tick(ARCHIVE_REQUEST_TIMEOUT_MS);await failure;assert.equal(archive.pending.size,2);
 archive.request=async(url,options)=>{const batch=JSON.parse(options.body).completions;assert.equal(JSON.parse(await readFile(file,'utf8')).pending.length,2);return Response.json({ok:true,accepted:batch.map(item=>item.id)});};
 archive.backoff.until=0;await archive.flush();assert.equal(archive.pending.size,0);assert.equal(Object.keys(archive.acknowledged).length,2);
});

test('invalid or incomplete archive receipts keep every output, with safe operation labels',async t=>{
 const {archive}=await fixture(t,async()=>new Response('PRIVATE invalid response'));
 archive.observe('designer',ending(0));
 await assert.rejects(archive.flush(),error=>error.message==='Output history POST returned invalid JSON. The local batch was kept.');assert.equal(archive.pending.size,1);assert.deepEqual(archive.acknowledged,{});
 archive.request=async()=>Response.json({ok:true,accepted:[]});archive.backoff.until=0;
 await assert.rejects(archive.flush(),/receipt was incomplete/);assert.equal(archive.pending.size,1);assert.deepEqual(archive.acknowledged,{});
 archive.request=async()=>{throw new Error('PRIVATE network details');};archive.backoff.until=0;
 await assert.rejects(archive.flush(),error=>error.message==='Output history POST request failed. The local batch was kept.');assert.equal(archive.pending.size,1);
});
