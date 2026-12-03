import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,writeFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {newBoardState,checkedBoardState,boardView,atomicBoardUpdate,createBoardNote} from '../lib/board.mjs';
import {validatePipelineSnapshot,validatePipelineFailure,ingestPipeline,reportPipelineFailure,pipelineView,checkedPipeline,PIPELINE_RECORDS} from '../lib/pipeline.mjs';

const base=Date.parse('2026-12-01T01:00:00Z'),iso=t=>new Date(t).toISOString();
const row=(id='source-quotation-a',time=base)=>({id,company:'Example company',contact:'Example contact',email:null,stage:'Quotation review',quote:{status:'review',reference:'QUO-DEMO',sentAt:null,followUpAt:null,tcv:5000,customerPayable:2500,currency:'SGD'},invoice:{status:'unknown',reference:null,dueAt:null,outstanding:null,currency:null},nextAction:{text:'Review the quotation',owner:'Ryan',dueAt:null},details:'Synthetic source record only.',sourceCheckedAt:iso(time),sources:[{kind:'file',label:'Example quotation',ref:'/private/synthetic/quotation.pdf',url:null,checkedAt:iso(time)}]});
const snapshot=(records=[row()],time=base)=>({schemaVersion:1,generatedAt:iso(time),sourceCheckedAt:iso(time),sourceStatus:'current',limitations:[],records});

test('Pipeline keeps unknown amounts distinct from zero and quotation amounts distinct from invoice/payment facts',()=>{
 const state=newBoardState(),input=snapshot();ingestPipeline(state,input,base);const result=pipelineView(state.pipeline);
 assert.equal(result.records[0].quote.tcv,5000);assert.equal(result.records[0].quote.customerPayable,2500);assert.equal(result.records[0].invoice.outstanding,null);assert.equal(result.records[0].invoice.status,'unknown');
 const issued=row('source-quotation-a',base+1000);issued.invoice={status:'issued',reference:'INV-DEMO',dueAt:'2026-12-10',outstanding:0,currency:'SGD'};ingestPipeline(state,snapshot([issued],base+1000),base+1000);
 assert.equal(state.pipeline.snapshot.records[0].invoice.status,'issued','zero outstanding never promotes issued to paid');
 assert.equal(state.pipeline.snapshot.records[0].invoice.outstanding,0);
 assert.deepEqual(input,snapshot(),'input is not mutated');checkedBoardState(state);
 assert.equal(boardView(state,'2026-12-01',base+1000).pipeline.records.length,1);
});

test('strict validation rejects malformed amounts, timestamps, unsupported fields and unsafe source links',()=>{
 for(const value of [-1,NaN,Infinity,'2500']){const v=snapshot();v.records[0].quote.tcv=value;assert.throws(()=>validatePipelineSnapshot(v,base));}
 const missingCurrency=snapshot();missingCurrency.records[0].quote.currency=null;assert.throws(()=>validatePipelineSnapshot(missingCurrency,base));
 for(const bad of ['2026-02-30','2026-12-01T09:00:00','2026-12-01T25:00:00Z']){const v=snapshot();v.records[0].quote.sentAt=bad;assert.throws(()=>validatePipelineSnapshot(v,base));}
 for(const link of ['javascript:alert(1)','file:///private/doc','http://example.com','https://user:pass@example.com','https://example.com/\nsecret']){const v=snapshot();v.records[0].sources[0].url=link;assert.throws(()=>validatePipelineSnapshot(v,base));}
 const commands=snapshot();commands.records[0].sendEmail=true;assert.throws(()=>validatePipelineSnapshot(commands,base));
 const noProof=snapshot();noProof.records[0].sources=[];assert.throws(()=>validatePipelineSnapshot(noProof,base));
 const future=snapshot();future.sourceCheckedAt=iso(base+1000);assert.throws(()=>validatePipelineSnapshot(future,base));
 const invalidProof=snapshot();invalidProof.records[0].sources[0].checkedAt=iso(base+1000);assert.throws(()=>validatePipelineSnapshot(invalidProof,base));
 assert.throws(()=>validatePipelineSnapshot(snapshot([row(),row()]),base));
 assert.throws(()=>validatePipelineSnapshot(snapshot(Array.from({length:PIPELINE_RECORDS+1},(_,n)=>row('source-'+n))),base));
});

test('partial read upserts checked rows while preserving absent rows and their original freshness',()=>{
 const state=newBoardState(),old=snapshot([row('source-a'),row('source-b')]);ingestPipeline(state,old,base);
 const updated=row('source-a',base+1000);updated.stage='Negotiation';const partial={...snapshot([updated,row('source-c',base+1000)],base+1000),sourceStatus:'partial',limitations:['A source was unavailable; omitted rows retained.']};
 ingestPipeline(state,partial,base+1000);const result=pipelineView(state.pipeline);
 assert.equal(result.status,'partial');assert.deepEqual(result.records.map(r=>r.id),['source-a','source-b','source-c']);assert.equal(result.records[1].sourceCheckedAt,iso(base));assert.equal(result.records[0].stage,'Negotiation');
 assert.equal(ingestPipeline(state,partial,base+1000).changed,false,'retry of merged partial snapshot is idempotent');
 assert.throws(()=>validatePipelineSnapshot({...partial,limitations:[]},base+1000));
 ingestPipeline(state,snapshot([row('source-a',base+2000)],base+2000),base+2000);assert.equal(state.pipeline.snapshot.records.length,1,'a complete source-owned replacement may remove absent source rows');
});

test('failure health retains last good facts, publication time and source check; older attempts cannot erase it',()=>{
 const state=newBoardState();ingestPipeline(state,snapshot(),base);const old=structuredClone(state.pipeline);
 const error={attemptedAt:iso(base+1000),error:'Source temporarily unavailable'};reportPipelineFailure(state,error,base+1000);const view=pipelineView(state.pipeline);
 assert.equal(view.status,'error');assert.equal(view.sourceCheckedAt,old.snapshot.sourceCheckedAt);assert.equal(view.publishedAt,old.publishedAt);assert.deepEqual(view.records,old.snapshot.records);assert.equal(view.lastAttemptAt,error.attemptedAt);
 assert.equal(reportPipelineFailure(state,error,base+2000).changed,false);assert.equal(ingestPipeline(state,snapshot(),base+2000).changed,false);assert.equal(state.pipeline.lastError,error.error,'replaying an older successful snapshot does not hide a newer failure');
 assert.throws(()=>reportPipelineFailure(state,{...error,attemptedAt:iso(base)},base+2000),e=>e.status===409);
 assert.throws(()=>ingestPipeline(state,snapshot([row('source-a',base+500)],base+500),base+2000),e=>e.status===409);
 ingestPipeline(state,snapshot([row('source-a',base+3000)],base+3000),base+3000);assert.equal(pipelineView(state.pipeline).status,'current');assert.equal(state.pipeline.lastError,null);
 assert.throws(()=>validatePipelineFailure({...error,records:[]},base+2000));
});

test('older record facts cannot replace fresher facts inside a newer envelope',()=>{
 const state=newBoardState();ingestPipeline(state,snapshot([row('source-a',base+1000)],base+1000),base+1000);
 const older=row('source-a');older.quote.tcv=100;assert.throws(()=>ingestPipeline(state,snapshot([older],base+2000),base+2000),e=>e.status===409);
 assert.throws(()=>ingestPipeline(state,{...snapshot([older],base+2000),sourceStatus:'partial',limitations:['Partial']},base+2000),e=>e.status===409);
 assert.equal(state.pipeline.snapshot.records[0].quote.tcv,5000);
});

test('Pipeline state corruption fails closed instead of hiding or resetting board data',()=>{
 const state=newBoardState();ingestPipeline(state,snapshot(),base);state.pipeline.snapshot.records[0].quote.tcv=999;
 assert.throws(()=>checkedPipeline(state.pipeline),e=>e.status===503);assert.throws(()=>checkedBoardState(state),e=>e.status===503);
});

test('Pipeline publication and manual board writes share CAS without discarding each other',async()=>{
 let value=newBoardState(),version=0;
 const adapter={read:async()=>({value:structuredClone(value),etag:String(version)}),write:async(next,etag)=>{if(etag!==String(version))throw Object.assign(Error('Conflict'),{conflict:true});value=structuredClone(next);version++;},isConflict:e=>e.conflict};
 await Promise.all([
  atomicBoardUpdate(adapter,s=>ingestPipeline(s,snapshot(),base),{sleep:async()=>{}}),
  atomicBoardUpdate(adapter,s=>createBoardNote(s,{id:'00000000-0000-4000-8000-000000000001',date:'2026-12-01',title:'Keep this note',body:'',color:'yellow'},base),{sleep:async()=>{}}),
 ]);
 assert.equal(value.manual.length,1);assert.equal(value.pipeline.snapshot.records.length,1);assert.equal(value.calendar.length,0);checkedBoardState(value);
});

test('publisher dry-run validates a private snapshot without bridge configuration or network',async()=>{
 const directory=await mkdtemp(path.join(tmpdir(),'hq-pipeline-test-'));
 try{const file=path.join(directory,'snapshot.json');await writeFile(file,JSON.stringify(snapshot()));const {stdout}=await promisify(execFile)(process.execPath,['scripts/publish-pipeline.mjs','--input',file,'--dry-run'],{cwd:new URL('../',import.meta.url),env:{...process.env,OFFICE_BRIDGE_CONFIG:path.join(directory,'missing.json')}});const result=JSON.parse(stdout);assert.equal(result.valid,true);assert.equal(result.writes,false);assert.equal(result.records,1);}
 finally{await rm(directory,{recursive:true,force:true});}
});
