import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {PromptRelay,RELAY_REQUEST_TIMEOUT_MS} from '../scripts/prompt-relay.mjs';
async function fixture(t){const dir=await mkdtemp(path.join(tmpdir(),'ryan-conditional-relay-'));t.after(()=>rm(dir,{recursive:true,force:true}));return new PromptRelay({url:'https://fixture.invalid',bridgeKey:'fixture',agents:[]},path.join(dir,'journal.json'));}
test('queue validators avoid decoding unchanged bodies and are not reused after restart',async t=>{
 const r=await fixture(t);const calls=[];const original=globalThis.fetch;t.after(()=>{globalThis.fetch=original;});
 globalThis.fetch=async(url,options)=>{calls.push(options);return calls.length===1?new Response(JSON.stringify({revision:'one',messages:[]}),{headers:{ETag:'"first"'}}):{status:304,ok:false,json(){throw new Error('304 has no JSON body');}};};
 const first=await r.request('GET',undefined,{queue:'1'});assert.equal(first.revision,'one');assert.equal(calls[0].headers['If-None-Match'],undefined);
 const next=await r.request('GET',undefined,{queue:'1'});assert.deepEqual(next,{unchanged:true});assert.equal(calls[1].headers['If-None-Match'],'"first"');
 const restarted=await fixture(t);await restarted.request('GET',undefined,{queue:'1'});assert.equal(calls[2].headers['If-None-Match'],undefined);
});

test('periodic queue recovery bypasses its validator and only trusts a fully decoded response',async t=>{
 const r=await fixture(t);r.queueETag='"before"';const calls=[];const original=globalThis.fetch;t.after(()=>{globalThis.fetch=original;});
 globalThis.fetch=async(url,options)=>{calls.push(options);return new Response(JSON.stringify({revision:'same',messages:[{id:'pending-fixture'}]}),{headers:{ETag:'"after"'}});};
 const result=await r.request('GET',undefined,{queue:'1',revision:'same',recover:'1'});
 assert.equal(calls[0].headers['If-None-Match'],undefined);assert.equal(result.messages.length,1);assert.equal(r.queueETag,'"after"');
});

test('full request deadlines cover stalled fetch, success body and error body without leaking late validators',async t=>{
 const r=await fixture(t),original=globalThis.fetch;t.after(()=>{globalThis.fetch=original;});
 t.mock.timers.enable({apis:['setTimeout']});
 for(const phase of ['fetch','body','error-body']){
  r.queueETag='"before"';let signal,release;
  const held=new Promise(resolve=>{release=resolve;});
  globalThis.fetch=async(url,options)=>{signal=options.signal;if(phase==='fetch')return held;return {status:phase==='error-body'?503:200,ok:phase!=='error-body',headers:new Headers({ETag:'"late"'}),json:()=>held};};
  const method=phase==='error-body'?'PATCH':'GET';
  const request=r.request(method,method==='PATCH'?{id:'fixture'}:undefined,{queue:'1'});
  const rejected=assert.rejects(request,error=>error.code==='RELAY_TIMEOUT'&&error.method===method&&error.message===`Message relay ${method} timed out after 20 seconds`);
  await Promise.resolve();t.mock.timers.tick(RELAY_REQUEST_TIMEOUT_MS);await rejected;
  assert.equal(signal.aborted,true,phase);assert.equal(r.queueETag,'"before"',phase);
  release(phase==='fetch'?{status:200,ok:true,headers:new Headers({ETag:'"late"'}),json:async()=>({messages:[]})}:phase==='error-body'?{code:'STORAGE_UNAVAILABLE'}:{messages:[]});
  for(let i=0;i<6;i++)await Promise.resolve();
  assert.equal(r.queueETag,'"before"','an expired operation cannot advance the validator after its body arrives');
 }
});

test('network and invalid-body errors identify the operation without printing server payload or credentials',async t=>{
 const r=await fixture(t),original=globalThis.fetch;t.after(()=>{globalThis.fetch=original;});
 globalThis.fetch=async()=>{throw new Error('PRIVATE transport details');};
 await assert.rejects(r.request('PATCH',{id:'fixture'}),error=>error.message==='Message relay PATCH request failed');
 globalThis.fetch=async()=>new Response('PRIVATE invalid body',{headers:{ETag:'"wrong"'}});
 await assert.rejects(r.request('GET',undefined,{queue:'1'}),error=>error.message==='Message relay GET returned invalid JSON');
 assert.equal(r.queueETag,undefined);
});
test('a failed response or malformed body never advances the queue validator',async t=>{
 const r=await fixture(t);r.queueETag='"before"';const original=globalThis.fetch;t.after(()=>{globalThis.fetch=original;});
 globalThis.fetch=async()=>new Response(JSON.stringify({code:'STORAGE_LIMIT'}),{status:503,headers:{ETag:'"wrong"','Retry-After':'60'}});
 await assert.rejects(r.request('GET',undefined,{queue:'1'}),e=>e.status===503&&e.retryAfterMs===60000);assert.equal(r.queueETag,'"before"');
 globalThis.fetch=async()=>new Response('not json',{headers:{ETag:'"wrong"'}});await assert.rejects(r.request('GET',undefined,{queue:'1'}));assert.equal(r.queueETag,'"before"');
});
