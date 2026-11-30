import test from 'node:test';
import assert from 'node:assert/strict';
import {completionKey} from '../lib/completions.mjs';
import {chatHistoryViews} from '../lib/chat-history.mjs';
import {bulkReviewTargets,parseBulkReviewReceipt,demoBulkReviewReceipt,bulkReviewFeedback} from '../lib/bulk-review.mjs';
const at=index=>new Date(1800000000000+index*1000).toISOString();
function fixture(){
 const history=Array.from({length:26},(_,index)=>({id:completionKey(index%2?'manager':'outreach',at(index)),agentId:index%2?'manager':'outreach',at:at(index),title:'Output',result:'Result',kind:index===2?'waiting':'completed'}));
 const completions=history.map(item=>({id:item.id,agentId:item.agentId,completedAt:item.at,title:item.title,result:item.result,kind:item.kind,done:item.id===history[0].id,current:false}));
 return {messages:[],history,completions,states:[]};
}
test('Archive candidates include only unreviewed outputs for the current agent, outside globalRecent20',()=>{
 const data=fixture(),views=chatHistoryViews('outreach',data.messages,data.history,data.completions,[]);
 assert.deepEqual(bulkReviewTargets(views.archive,'outreach'),[data.history[2].id,data.history[4].id]);
 const request={action:'archive',agentId:'outreach',ids:[data.history[2].id,data.history[4].id,data.history[24].id]};
 const response=parseBulkReviewReceipt(demoBulkReviewReceipt(request,data),request);
 assert.deepEqual(response.acknowledged,[data.history[2].id,data.history[4].id]);
 assert.deepEqual(response.skipped,[{id:data.history[24].id,reason:'recent'}]);
 assert.equal(response.completed[data.history[24].id],undefined);
 assert.equal(data.completions[2].done,false);
});
test('Reviews captures every unreviewed agent output including Recent, without acknowledging future arrivals',()=>{
 const data=fixture(),ids=bulkReviewTargets(data.completions);
 assert.equal(ids.length,25);assert.ok(ids.includes(data.history[25].id));
 const request={action:'reviews',ids};
 const future={id:completionKey('designer',at(30)),agentId:'designer',at:at(30),kind:'completed',title:'New arrival',result:'Future'};
 data.history.push(future);data.completions.push({...future,completedAt:future.at,done:false,current:false});
 const response=parseBulkReviewReceipt(demoBulkReviewReceipt(request,data),request);
 assert.equal(response.acknowledged.length,25);assert.equal(response.completed[future.id],undefined);
 assert.equal(response.completed[data.history[0].id],undefined);
});
test('only exact server acknowledgements merge; skipped outputs and unselected IDs cannot be cleared',()=>{
 const data=fixture(),ids=[data.history[2].id,data.history[4].id],request={action:'reviews',ids};
 const response=parseBulkReviewReceipt({ok:true,action:'reviews',acknowledged:[ids[0]],alreadyDone:[],skipped:[{id:ids[1],reason:'inflight'}]},request);
 assert.deepEqual(response.completed,{[ids[0]]:true});assert.match(bulkReviewFeedback(response),/1 in progress; left unchanged/);
 assert.throws(()=>parseBulkReviewReceipt({ok:true,action:'reviews',acknowledged:[data.history[25].id],alreadyDone:[],skipped:[]},request));
 assert.throws(()=>parseBulkReviewReceipt({ok:true,action:'reviews',acknowledged:[ids[0]],alreadyDone:[],skipped:[]},request));
});
test('prompt rows and unmatched replies cannot become bulk review targets; valid repeated receipts are idempotent',()=>{
 const data=fixture(),id=data.history[0].id;
 assert.deepEqual(bulkReviewTargets([{id:'prompt-id',kind:'prompt',agentId:'outreach',done:false},{id:'reply-id',kind:'output',outputKind:'reply',agentId:'outreach',done:false}]),[]);
 const request={action:'reviews',ids:[id]},receipt=parseBulkReviewReceipt(demoBulkReviewReceipt(request,data),request);
 assert.deepEqual(receipt.alreadyDone,[id]);assert.match(bulkReviewFeedback(receipt),/already reviewed/);
});
