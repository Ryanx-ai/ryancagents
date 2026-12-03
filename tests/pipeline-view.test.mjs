import test from 'node:test';
import assert from 'node:assert/strict';
import {pipelineDate,pipelineChecked,pipelineMoney,pipelineStatus} from '../lib/pipeline-view.ts';
test('unknown money stays unknown; known zero and currency uncertainty remain distinct',()=>{
 assert.equal(pipelineMoney(null,'SGD'),'Unknown');assert.equal(pipelineMoney(0,'SGD'),'SGD 0.00');assert.equal(pipelineMoney(1287,'SGD'),'SGD 1,287.00');assert.equal(pipelineMoney(3300,null),'3,300.00 · currency unknown');
});
test('dates use Singapore time while preserving unknowns and status distinctions',()=>{
 assert.equal(pipelineDate(null),'Not recorded');assert.equal(pipelineDate('2026-12-02T17:00:00Z'),'3 Dec 2026 · 01:00 SGT');assert.equal(pipelineDate('2026-12-07'),'7 Dec 2026');assert.match(pipelineChecked('2026-12-02T17:00:00Z'),/3 Dec.*01:00 SGT/);assert.equal(pipelineStatus('issued'),'Issued');assert.equal(pipelineStatus('paid'),'Paid');
});

import {PIPELINE_STAGES,pipelineStage,orderPipeline} from '../lib/pipeline-view.ts';
test('pipeline sorts highest stage first without promoting a prepared invoice document',()=>{
 const source=[{id:'proposal',company:'A company',stage:'Proposal review'},{id:'sp',company:'Singapore Polytechnic',stage:'Quotation review',invoice:{status:'unknown',reference:'VI96399'}},{id:'negotiation',company:'Z company',stage:'Negotiation'},{id:'early',company:'Early',stage:'Discovery'},{id:'hold',company:'A deferred company',stage:'Deferred'}];
 assert.deepEqual(orderPipeline(source).map(r=>r.id),['sp','negotiation','proposal','early','hold']);assert.equal(source[0].id,'proposal');
 assert.deepEqual(orderPipeline(PIPELINE_STAGES.map(stage=>({id:stage,company:stage,stage}))).map(r=>r.stage),['Handover','Invoice','Quotation','Negotiation','Proposal','Scheduled']);
});
test('stage grouping keeps unsupported and paused source statuses distinct',()=>{
 assert.equal(pipelineStage('Proposal review'),'Proposal');assert.equal(pipelineStage('Discovery'),'Scheduled');assert.equal(pipelineStage('Internal draft paused'),'Other');assert.equal(pipelineStage('Not invoiced'),'Other');assert.equal(pipelineStage('Deferred'),'Other');
 assert.deepEqual(orderPipeline([{id:'z',company:'Z',stage:'Negotiation'},{id:'a',company:'A',stage:'Negotiation'}]).map(r=>r.id),['a','z']);
});

test('queued stage changes re-sort without mutating source facts; verified updates re-sort normally',()=>{
 const records=[{id:'a',company:'Alpha',stage:'Scheduled'},{id:'b',company:'Beta',stage:'Quotation'}];
 assert.deepEqual(orderPipeline(records).map(r=>r.id),['b','a']);
 assert.deepEqual(orderPipeline(records,new Map([['a','Handover']])).map(r=>r.id),['a','b']);
 assert.equal(records[0].stage,'Scheduled');
 assert.deepEqual(orderPipeline(records.map(r=>r.id==='a'?{...r,stage:'Handover'}:r)).map(r=>r.id),['a','b']);
 assert.deepEqual(orderPipeline(records,new Map([['a','Proposal']])).map(r=>r.id),['b','a']);
});
