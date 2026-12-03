import test from 'node:test';
import assert from 'node:assert/strict';
import {pipelineDate,pipelineChecked,pipelineMoney,pipelineStatus} from '../lib/pipeline-view.ts';
test('unknown money stays unknown; known zero and currency uncertainty remain distinct',()=>{
 assert.equal(pipelineMoney(null,'SGD'),'Unknown');assert.equal(pipelineMoney(0,'SGD'),'SGD 0.00');assert.equal(pipelineMoney(1287,'SGD'),'SGD 1,287.00');assert.equal(pipelineMoney(3300,null),'3,300.00 · currency unknown');
});
test('dates use Singapore time while preserving unknowns and status distinctions',()=>{
 assert.equal(pipelineDate(null),'Not recorded');assert.equal(pipelineDate('2026-12-02T17:00:00Z'),'3 Dec 2026 · 01:00 SGT');assert.equal(pipelineDate('2026-12-07'),'7 Dec 2026');assert.match(pipelineChecked('2026-12-02T17:00:00Z'),/3 Dec.*01:00 SGT/);assert.equal(pipelineStatus('issued'),'Issued');assert.equal(pipelineStatus('paid'),'Paid');
});
