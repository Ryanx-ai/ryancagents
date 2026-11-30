import test from 'node:test';
import assert from 'node:assert/strict';
import {completionFromRecord,completionKey,reviewSheetState} from '../lib/completions.mjs';
import {newOfficeState,atomicOfficeUpdate,acknowledgeSelectedReviews,validateBulkReview,officeCompletions} from '../lib/office-store.mjs';
const NOW=Date.now(),at=offset=>new Date(NOW+offset).toISOString();
const output=(index,agentId='designer',text='Fixture complete',offset=-100000)=>completionFromRecord(agentId,{type:'event_msg',timestamp:at(offset+index*1000),payload:{type:'task_complete',last_agent_message:text}});
function fixture(initial){let value=structuredClone(initial),version=1,writes=0,attempts=0,beforeWrite;
 return {adapter:{async read(){return {value:structuredClone(value),etag:String(version)};},async write(next,etag){attempts++;if(beforeWrite){const fn=beforeWrite;beforeWrite=null;fn(value);version++;}if(etag!==String(version))throw Object.assign(Error('conflict'),{conflict:true});value=structuredClone(next);version++;writes++;},isConflict:error=>error.conflict===true},get state(){return value;},get writes(){return writes;},get attempts(){return attempts;},race(fn){beforeWrite=fn;}};
}
const update=(f,input)=>atomicOfficeUpdate(f.adapter,state=>acknowledgeSelectedReviews(state,input),{sleep:async()=>{}});
const filler=()=>Array.from({length:20},(_,i)=>output(i,'manager','Recent output',-20000));

test('Archive marks captured per-agent old outputs in one write, protects globalRecent20 and leaves other agents untouched',async()=>{
 const old=Array.from({length:200},(_,i)=>output(i,'designer','Archived output',-500000)),other=output(0,'jenn','Other agent',-600000),recent=filler();
 const f=fixture(newOfficeState([],{},[...old,other,...recent])),revision=f.state.queueRevision;
 const result=await update(f,{action:'archive',agentId:'designer',ids:[...old.map(item=>item.id),old[0].id]});
 assert.equal(result.acknowledged.length,200);assert.deepEqual(result.skipped,[]);assert.equal(f.writes,1);assert.equal(f.attempts,1);assert.equal(f.state.queueRevision,revision);assert.equal(f.state.completed[other.id],undefined);assert.ok(recent.every(item=>!f.state.completed[item.id]));
});

test('Archive skips current recent outputs while Reviews can acknowledge captured Recent outputs across agents',async()=>{
 const recent=[output(0,'jenn'),output(1,'designer')],f=fixture(newOfficeState([],{},recent));
 const archive=await update(f,{action:'archive',agentId:'jenn',ids:[recent[0].id]});assert.deepEqual(archive.acknowledged,[]);assert.deepEqual(archive.skipped,[{id:recent[0].id,reason:'recent'}]);assert.equal(f.writes,0);
 const reviews=await update(f,{action:'reviews',ids:recent.map(item=>item.id)});assert.deepEqual(reviews.acknowledged,recent.map(item=>item.id));assert.equal(f.writes,1);assert.ok(recent.every(item=>f.state.completed[item.id]));
});

test('all malformed and cross-agent Archive input is rejected before any mutation',async()=>{
 const old=output(0),other=output(0,'jenn'),f=fixture(newOfficeState([],{},[old,other,...filler()])),before=structuredClone(f.state);
 for(const bad of [{action:'archive',agentId:'designer',ids:[old.id,other.id]},{action:'reviews',ids:[old.id,'__proto__']},{action:'reviews',agentId:'designer',ids:[old.id]},{action:'reviews',ids:[]},{action:'reviews',ids:Array(10001).fill(old.id)},{action:'reviews',ids:['designer-0001']},{action:'archive',agentId:'unknown',ids:[old.id]},{action:'reviews',ids:[old.id],all:true}])await assert.rejects(update(f,bad),error=>error.code==='REVIEW_INPUT');
 assert.equal(f.writes,0);assert.deepEqual(f.state,before);
 assert.deepEqual(validateBulkReview({action:'reviews',ids:[old.id,old.id]}).ids,[old.id]);
});

test('wellformed unavailable IDs skip without blocking available selected tasks and new arrivals never join the selection',async()=>{
 const old=output(0),later=output(1,'jenn'),unknown=completionKey('designer',at(-5000)),f=fixture(newOfficeState([],{},[old,later,...filler()]));
 const result=await update(f,{action:'reviews',ids:[old.id,unknown]});assert.deepEqual(result.acknowledged,[old.id]);assert.deepEqual(result.skipped,[{id:unknown,reason:'unavailable'}]);assert.equal(f.state.completed[later.id],undefined);assert.equal(f.writes,1);
});

test('known inflight receipts skip and reviewing waiting output leaves current attention separate',async()=>{
 const waiting=output(0,'scheduler','Please approve the next step.'),inflight=output(1,'designer'),message={id:'inflight',agentId:'designer',status:'delivered',prompt:'Pending',createdAt:at(-110000),completionAt:inflight.at};
 const f=fixture(newOfficeState([message],{},[waiting,inflight,...filler()]));
 const result=await update(f,{action:'reviews',ids:[waiting.id,inflight.id]});assert.deepEqual(result.acknowledged,[waiting.id]);assert.deepEqual(result.skipped,[{id:inflight.id,reason:'inflight'}]);assert.deepEqual(f.state.messages,[message]);
 const attention={id:'scheduler',status:'waiting',attentionAt:waiting.at,result:waiting.result};assert.deepEqual(reviewSheetState([attention],[],{},f.state.completed,true,'review',officeCompletions(f.state)).visibleAttention,[attention]);
});

test('repeated selected IDs and already expired reviewed output are idempotent without another write',async()=>{
 const old=output(0),expired=output(0,'jenn','Previously reviewed',-40*86400000),state=newOfficeState([],{},[old,...filler()]);state.expired={[expired.id]:true};state.completed[expired.id]=true;const f=fixture(state);
 const input={action:'reviews',ids:[old.id,expired.id,old.id]};const first=await update(f,input);assert.deepEqual(first.alreadyDone,[expired.id]);assert.equal(f.writes,1);
 const second=await update(f,input);assert.deepEqual(second.acknowledged,[old.id,expired.id]);assert.deepEqual(second.alreadyDone,[old.id,expired.id]);assert.equal(f.writes,1);
});

test('CAS retry recomputes the current archive boundary and never acknowledges a newly arrived unselected output',async()=>{
 const old=output(0),recent=filler(),newArrival=output(0,'jenn','Arrived while saving',0),f=fixture(newOfficeState([],{},[old,...recent]));
 f.race(state=>{state.completions=[old,newArrival];});
 const result=await update(f,{action:'archive',agentId:'designer',ids:[old.id]});assert.deepEqual(result.acknowledged,[]);assert.deepEqual(result.skipped,[{id:old.id,reason:'recent'}]);assert.equal(f.state.completed[old.id],undefined);assert.equal(f.state.completed[newArrival.id],undefined);assert.equal(f.writes,0);assert.equal(f.attempts,1);
});

test('marking eligible old Archive tasks applies the existing30day expiry and leaves safe retry tombstones',async()=>{
 const old=output(0,'designer','Old archive',-40*86400000),f=fixture(newOfficeState([],{},[old,...filler()])),input={action:'archive',agentId:'designer',ids:[old.id]};
 const first=await update(f,input);assert.deepEqual(first.acknowledged,[old.id]);assert.equal(f.state.completed[old.id],true);assert.equal(f.state.expired[old.id],true);assert.ok(!f.state.completions.some(item=>item.id===old.id));assert.equal(f.writes,1);
 const retry=await update(f,input);assert.deepEqual(retry.alreadyDone,[old.id]);assert.equal(f.writes,1);
});
