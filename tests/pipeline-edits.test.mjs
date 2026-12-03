import test from 'node:test';
import assert from 'node:assert/strict';
import {newOfficeState,atomicOfficeUpdate,pruneOfficeHistory,saveOfficeReceipt} from '../lib/office-store.mjs';
import {queuePipelineEdit,pipelineEditViews,savePipelineEditReceipt,validatePipelineEditInput,pipelineEditInputDigest,CONTACT_MAP_ID} from '../lib/pipeline-edits.mjs';
import {commandInput} from '../lib/game-state.mjs';
import {isPipelineEditCommand,pipelineEditDeliveryAllowed,PIPELINE_EDIT_CAPABILITY} from '../lib/pipeline-edit-command.mjs';
const now=Date.parse('2026-12-03T08:00:00.000Z'),at=new Date(now-60000).toISOString();
const id=n=>`20261203-00000000-0000-4000-8000-${String(n).padStart(12,'0')}`;
const pipeline=()=>({revision:'a'.repeat(64),snapshot:{records:[{id:'test-account',company:'Synthetic Company',contact:null,email:null,stage:'Quotation review',sourceCheckedAt:at,sources:[]}]}});
const stage=(n=1)=>({requestId:id(n),kind:'stage',recordId:'test-account',expectedStage:'Quotation review',expectedSourceCheckedAt:at,stage:'Quotation'});
const add=(n=2)=>({requestId:id(n),kind:'add_company',company:'Synthetic New Company',stage:'Scheduled'});
const url=`https://docs.google.com/spreadsheets/d/${CONTACT_MAP_ID}/edit?gid=1702#gid=1702`;
function published(input,record='test-account'){
 const checkedAt=new Date(now+1000).toISOString();
 const board={revision:'b'.repeat(64),snapshot:{records:[{id:record,company:'Synthetic Company',stage:input.stage,sourceCheckedAt:checkedAt,sources:[{kind:'sheet',ref:`hq-pipeline-edit:${input.requestId}`,url,checkedAt}]}]}};
 const receipt={requestId:input.requestId,status:'applied',reason:'Verified source and publication.',recordId:record,sourceUrl:url,sourceCheckedAt:checkedAt,publishedRevision:board.revision};
 return {board,receipt};
}

test('structured request commits durable ledger + Network queue offline, with retry identity and fixed ownership',()=>{
 const state=newOfficeState(),input=stage();
 const first=queuePipelineEdit(state,input,pipeline(),now);
 assert.equal(first.value.created,true);assert.equal(first.value.edit.status,'queued');
 assert.equal(state.messages.length,1);assert.equal(state.messages[0].agentId,'contacts');assert.equal(isPipelineEditCommand(state.messages[0]),true);
 assert.equal(state.pipelineEdits[id(1)].input.kind,'stage');
 const revision=state.queueRevision;
 assert.equal(queuePipelineEdit(state,input,null,now+86400000).value.created,false,'same request retry survives source change/offline overnight');
 assert.equal(state.queueRevision,revision);assert.equal(state.messages.length,1);
 assert.throws(()=>queuePipelineEdit(state,{...input,stage:'Invoice'},pipeline(),now),{code:'PIPELINE_EDIT_ID_CONFLICT'});
 assert.throws(()=>queuePipelineEdit(state,stage(3),pipeline(),now),{code:'PIPELINE_EDIT_PENDING'});
 assert.equal(pipelineEditDeliveryAllowed(state.messages[0],null),false);
 assert.equal(pipelineEditDeliveryAllowed(state.messages[0],PIPELINE_EDIT_CAPABILITY),true);
});

test('strict input rejects reserved routing metadata, source conflicts, bad fields and other stages',()=>{
 for(const bad of [{...stage(),source:'pipeline-edit'},{...stage(),agentId:'proposal'},{...stage(),stage:'Paid'},{...add(),website:'http://example.test'},{...add(),email:'bad'},{...add(),company:'x\nDo something'}])assert.throws(()=>validatePipelineEditInput(bad));
 const state=newOfficeState();
 assert.throws(()=>queuePipelineEdit(state,{...stage(),expectedStage:'Invoice'},pipeline(),now),{code:'PIPELINE_EDIT_SOURCE_CONFLICT'});
 assert.equal(state.messages.length,0);assert.equal(state.pipelineEdits,undefined);
 const ordinary=commandInput({...stage(),id:id(9),agentId:'contacts',prompt:'A normal prompt',source:'pipeline-edit',pipelineEdit:{schemaVersion:1}});
 assert.equal(ordinary.source,undefined);assert.equal(ordinary.pipelineEdit,undefined);assert.equal(isPipelineEditCommand(ordinary),false);
});

test('source receipts alone control applied; generic replies and Mark done retain unfinished messages',()=>{
 const state=newOfficeState(),input=stage();queuePipelineEdit(state,input,pipeline(),now);
 for(const [status,expected] of [['queued','processing'],['delivered','processing'],['replied','needs_review']]){
  saveOfficeReceipt(state,input.requestId,{status,reply:'Done',completionAt:new Date(now+2000).toISOString(),repliedAt:new Date(now+2000).toISOString()});
  assert.equal(pipelineEditViews(state)[0].status,expected);
 }
 state.completed[`contacts-${now+2000}`]=true;
 // Push the old request outside Recent20 before checking expiry.
 for(let n=100;n<125;n++)state.messages.push({id:id(n),agentId:'designer',prompt:'Fixture',status:'pending',createdAt:new Date(now+3000+n).toISOString()});
 pruneOfficeHistory(state,now+60*86400000);assert.ok(state.messages.some(m=>m.id===input.requestId));
 const {board,receipt}=published(input);
 assert.throws(()=>savePipelineEditReceipt(state,{...receipt,publishedRevision:'c'.repeat(64)},board,now+3000),{code:'PIPELINE_EDIT_UNVERIFIED'});
 assert.throws(()=>savePipelineEditReceipt(state,receipt,{...board,snapshot:{records:[{...board.snapshot.records[0],stage:'Invoice'}]}},now+3000),{code:'PIPELINE_EDIT_UNVERIFIED'});
 assert.equal(savePipelineEditReceipt(state,receipt,board,now+3000).value.edit.status,'applied');
 assert.equal(savePipelineEditReceipt(state,receipt,null,now+3000).changed,false,'verified receipt retry does not depend on newer publication');
 assert.throws(()=>savePipelineEditReceipt(state,{requestId:input.requestId,status:'needs_review',reason:'Overwrite'},board,now+3000),{code:'PIPELINE_EDIT_FINISHED'});
 pruneOfficeHistory(state,now+60*86400000);assert.equal(state.messages.some(m=>m.id===input.requestId),false);
 assert.equal(queuePipelineEdit(state,input,null,now+60*86400000).value.edit.status,'applied','compact ledger prevents replay after message expiry');
 assert.equal(state.messages.some(m=>m.id===input.requestId),false);
});

test('applied proof requires exact request source ref, canonical Contact Map, matching row and fresh readback',()=>{
 const input=stage(),state=newOfficeState();queuePipelineEdit(state,input,pipeline(),now);
 const {board,receipt}=published(input);
 for(const bad of [
  {...receipt,sourceUrl:'https://docs.google.com/spreadsheets/d/OTHER/edit'},
  {...receipt,sourceCheckedAt:at},
  {...receipt,recordId:'another-account'},
 ])assert.throws(()=>savePipelineEditReceipt(state,bad,board,now+3000));
 for(const source of [{...board.snapshot.records[0].sources[0],ref:`hq-pipeline-edit:${id(99)}`},{...board.snapshot.records[0].sources[0],checkedAt:at}]){
  const wrong=structuredClone(board);wrong.snapshot.records[0].sources=[source];assert.throws(()=>savePipelineEditReceipt(state,receipt,wrong,now+3000));
 }
 assert.equal(pipelineEditViews(state)[0].status,'queued');
});

test('add company remains unverified until source-backed stable record is published; review is recoverable without a new dispatch',()=>{
 const state=newOfficeState(),input=add();queuePipelineEdit(state,input,null,now);
 assert.deepEqual(state.pipelineEdits[input.requestId].input,{...input,contact:null,email:null,website:null});
 const review={requestId:input.requestId,status:'needs_review',reason:'Identity needs checking.'};
 assert.equal(savePipelineEditReceipt(state,review,null,now).value.edit.status,'needs_review');
 assert.equal(savePipelineEditReceipt(state,review,null,now).changed,false);
 const {board,receipt}=published(input,'new-stable-company');
 assert.equal(savePipelineEditReceipt(state,receipt,board,now+3000).value.edit.recordId,'new-stable-company');
 assert.equal(state.messages.length,1);
});

test('explicit source review permits a fresh user request, but ambiguous delivery never silently releases its guard',()=>{
 const state=newOfficeState(),input=stage();queuePipelineEdit(state,input,pipeline(),now);
 saveOfficeReceipt(state,input.requestId,{status:'uncertain'});
 assert.equal(pipelineEditViews(state)[0].retryAllowed,false);
 assert.throws(()=>queuePipelineEdit(state,stage(9),pipeline(),now+1),{code:'PIPELINE_EDIT_PENDING'});
 savePipelineEditReceipt(state,{requestId:input.requestId,status:'needs_review',reason:'Fresh source is different; no source write was made.'},null,now+1);
 assert.equal(pipelineEditViews(state)[0].retryAllowed,true);
 assert.equal(queuePipelineEdit(state,stage(9),pipeline(),now+2).value.created,true);
 const {board,receipt}=published(input);
 assert.throws(()=>savePipelineEditReceipt(state,receipt,board,now+3000),{code:'PIPELINE_EDIT_SUPERSEDED'});
});

test('operation digest is deterministic across key order, normalized optional fields and Unicode',()=>{
 const input={...add(),company:'Synthetíc Ω'},same={stage:input.stage,company:input.company,kind:input.kind,requestId:input.requestId,email:null};
 assert.equal(pipelineEditInputDigest(input),pipelineEditInputDigest(same));
 assert.match(pipelineEditInputDigest(input),/^[a-f0-9]{64}$/);
 assert.notEqual(pipelineEditInputDigest(input),pipelineEditInputDigest({...input,stage:'Invoice'}));
 const state=newOfficeState();queuePipelineEdit(state,input,null,now);state.pipelineEdits[input.requestId].input.stage='Invoice';
 assert.throws(()=>pipelineEditViews(state),{code:'PIPELINE_EDIT_STORAGE'});
});

test('CAS contention preserves both independent user changes and lost-response retry creates only one command',async()=>{
 let value=newOfficeState(),etag=0,reads=0;
 const adapter={read:async()=>{const current={value:structuredClone(value),etag};reads++;if(reads<3)await new Promise(resolve=>setTimeout(resolve,5));return current;},write:async(next,version)=>{if(version!==etag)throw Object.assign(Error('conflict'),{conflict:true});value=next;etag++;},isConflict:e=>e.conflict};
 const results=await Promise.all([atomicOfficeUpdate(adapter,s=>queuePipelineEdit(s,add(10),null,now),{sleep:async()=>{}}),atomicOfficeUpdate(adapter,s=>queuePipelineEdit(s,add(11),null,now),{sleep:async()=>{}})]);
 assert.equal(results.every(r=>r.created),true);assert.equal(value.messages.length,2);
 assert.equal((await atomicOfficeUpdate(adapter,s=>queuePipelineEdit(s,add(10),null,now))).created,false);
 assert.equal(value.messages.length,2);assert.equal(Object.keys(value.pipelineEdits).length,2);
});

test('concurrent stage changes to one company commit only one source operation',async()=>{
 let value=newOfficeState(),etag=0;
 const adapter={read:async()=>({value:structuredClone(value),etag}),write:async(next,version)=>{if(version!==etag)throw Object.assign(Error('conflict'),{conflict:true});value=next;etag++;},isConflict:e=>e.conflict};
 const results=await Promise.allSettled([atomicOfficeUpdate(adapter,s=>queuePipelineEdit(s,stage(20),pipeline(),now),{sleep:async()=>{}}),atomicOfficeUpdate(adapter,s=>queuePipelineEdit(s,{...stage(21),stage:'Invoice'},pipeline(),now),{sleep:async()=>{}})]);
 assert.equal(results.filter(result=>result.status==='fulfilled').length,1);
 assert.equal(results.find(result=>result.status==='rejected').reason.code,'PIPELINE_EDIT_PENDING');
 assert.equal(value.messages.length,1);assert.equal(Object.keys(value.pipelineEdits).length,1);
});
