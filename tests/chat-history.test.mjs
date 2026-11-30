import test from 'node:test';
import assert from 'node:assert/strict';
import {chatTimeline,globalChatTimeline,chatHistoryViews,taskActivityRows,RECENT_CHAT_LIMIT,ARCHIVE_RENDER_BATCH,archiveRenderWindow,unfinishedByAgent,PROMPT_VISIBILITY_KEY,parsePromptVisibility,savePromptVisibility,readPromptVisibility} from '../lib/chat-history.mjs';
import {bulkReviewTargets} from '../lib/bulk-review.mjs';
import {completionKey} from '../lib/completions.mjs';
const at=n=>`2026-11-30T0${n}:00:00.000Z`;
const output=(n,text='Same result',extra={})=>({id:completionKey('outreach',at(n)),agentId:'outreach',at:at(n),kind:'completed',title:'Completed task',result:text,...extra});
const row=(n,done=false)=>({id:completionKey('outreach',at(n)),agentId:'outreach',completedAt:at(n),title:'Completed task',done,current:false});
test('progressive archive rendering retains full bulk scope and reveals exact offscreen tasks',()=>{
 const entries=Array.from({length:137},(_,i)=>({id:`output-outreach-${1800000000000+i}`,agentId:'outreach',kind:'output',completionId:`outreach-${1800000000000+i}`,text:`Fixture ${i}`,done:i%4===0}));
 const original=structuredClone(entries),first=archiveRenderWindow(entries);
 assert.equal(ARCHIVE_RENDER_BATCH,50);assert.equal(first.entries.length,50);assert.equal(first.hidden,87);assert.equal(first.entries[0].id,entries[87].id);
 assert.equal(bulkReviewTargets(entries,'outreach').length,102,'unrendered unfinished tasks remain eligible for the full Archive action');
 const second=archiveRenderWindow(entries,first.count+50);assert.equal(second.count,100);assert.equal(second.hidden,37);
 const focused=archiveRenderWindow(entries,50,entries[12].completionId);assert.ok(focused.entries.some(entry=>entry.id===entries[12].id));assert.equal(focused.count,137);
 assert.equal(archiveRenderWindow(entries,50,'missing').count,50);assert.equal(archiveRenderWindow(entries,NaN).count,50);assert.equal(archiveRenderWindow([],50).count,0);
 assert.deepEqual(entries,original,'render windows never mutate or expire source history');
});
test('new archive arrivals preserve the loaded reading boundary and expiry removes only missing rows',()=>{
 const entries=Array.from({length:120},(_,i)=>({id:`entry-${i}`,completionId:`task-${i}`}));
 const first=archiveRenderWindow(entries,50),start=first.entries[0].id;
 const grown=archiveRenderWindow([...entries,{id:'entry-120',completionId:'task-120'}],50,null,start);
 assert.equal(grown.entries[0].id,start);assert.equal(grown.count,51);
 const expanded=archiveRenderWindow([...entries,{id:'entry-120'}],grown.count+50,null,start);assert.equal(expanded.count,101);
 const pruned=archiveRenderWindow(entries.slice(75),50,null,start);assert.equal(pruned.entries[0].id,'entry-75');assert.equal(pruned.count,45);
});
test('partitioned global timeline matches independent agent timelines across ties, receipts and expiry',()=>{
 const ids=['scheduler','outreach','contacts','manager','designer','proposal','jenn'],messages=[],history=[],completions=[],expired={};
 for(let i=0;i<140;i++){
  const agentId=ids[i%ids.length],at=new Date(1800000000000+Math.floor(i/3)*1000).toISOString(),id=completionKey(agentId,at),messageId=`fixture-${i}`;
  messages.push({id:messageId,agentId,prompt:`Prompt ${i}`,createdAt:at,completionAt:at,status:'replied',reply:`Reply ${i}`});
  if(i%5)history.push({id,agentId,at,title:'Result',result:`Reply ${i}`,kind:i%4?'completed':'waiting',messageId});
  if(i%5)completions.push({id,agentId,completedAt:at,title:'Result',done:i%3===0,current:false});
  if(i%13===0)expired[id]=true;
 }
 const groups=[...new Set([...messages,...history,...completions].map(item=>item.agentId))];
 const reference=groups.flatMap(id=>chatTimeline(id,messages,history,completions,null,expired)).sort((a,b)=>Date.parse(a.at)-Date.parse(b.at)||(a.kind===b.kind?a.id.localeCompare(b.id):a.kind==='prompt'?-1:1));
 assert.deepEqual(globalChatTimeline(messages,history,completions,[],expired),reference);
});
test('timeline preserves separate identical task outputs and removes only linked receipt copies',()=>{
 const messages=[{id:'prompt-one',agentId:'outreach',createdAt:at(1),prompt:'Task one',status:'replied',repliedAt:at(2),reply:'Same result'},{id:'prompt-two',agentId:'outreach',createdAt:at(3),prompt:'Task two',status:'replied',repliedAt:at(4),reply:'Same result'}];
 const timeline=chatTimeline('outreach',messages,[output(2,'Same result',{messageId:'prompt-one'}),output(4)], [row(2),row(4,true)]);
 assert.deepEqual(timeline.map(item=>item.kind),['prompt','output','prompt','output']);
 assert.equal(timeline.filter(item=>item.kind==='output').length,2);
 assert.equal(timeline[1].done,false);assert.equal(timeline[3].done,true);
 assert.equal(timeline[1].text,'Same result');
});
test('waiting outputs have exact review identity; unmatched replies do not invent a task',()=>{
 const timeline=chatTimeline('outreach',[{id:'unmatched',agentId:'outreach',createdAt:at(1),prompt:'Brief',status:'replied',reply:'Unmatched reply'}],[output(2,'Need input',{kind:'waiting'})],[]);
 assert.equal(timeline.length,3);assert.equal(timeline[1].completionId,undefined);assert.equal(timeline[2].completionId,completionKey('outreach',at(2)));
 assert.equal(timeline[2].outputKind,'waiting');
 assert.equal(timeline[2].text,'Need input');
});
test('Recent20 is global after dedupe, with prompts and outputs each counting once',()=>{
 const history=Array.from({length:24},(_,index)=>({id:completionKey(index%2?'manager':'outreach',new Date(1800000000000+index*1000).toISOString()),agentId:index%2?'manager':'outreach',at:new Date(1800000000000+index*1000).toISOString(),title:'Result',result:`Output ${index}`,kind:'completed'}));
 const message={id:'latest-prompt',agentId:'outreach',createdAt:new Date(1800000025000).toISOString(),prompt:'Newest request',status:'replied',completionAt:new Date(1800000026000).toISOString(),reply:'Newest response'};
 history.push({id:completionKey('outreach',message.completionAt),agentId:'outreach',at:message.completionAt,title:'Latest result',result:message.reply,kind:'completed',messageId:message.id});
 const all=globalChatTimeline([message],history);
 assert.equal(all.length,26);assert.equal(RECENT_CHAT_LIMIT,20);
 const outreach=chatHistoryViews('outreach',[message],history,[],[]),manager=chatHistoryViews('manager',[message],history,[],[]);
 assert.equal(outreach.recent.length+manager.recent.length,20);
 assert.equal(outreach.archive.length+manager.archive.length,6);
 assert.equal(outreach.archive[0].completionId,history[0].id);
 assert.equal(outreach.recent.filter(entry=>entry.kind==='prompt').length,1);
});
test('expired snapshot and legacy receipt bodies cannot reappear in the timeline',()=>{
 const id=completionKey('outreach',at(2));
 const current={id:'outreach',status:'waiting',activity:'Waiting',updatedAt:at(2),attentionAt:at(2),result:'Expired result'};
 const messages=[{id:'old-receipt',agentId:'outreach',createdAt:at(1),prompt:'Brief',status:'replied',completionAt:at(2),reply:'Expired result'}];
 const timeline=chatTimeline('outreach',messages,[output(2)],[row(2,true)],current,{[id]:true});
 assert.deepEqual(timeline.map(entry=>entry.kind),['prompt']);
});
test('completionAt takes precedence over a different legacy repliedAt for identity',()=>{
 const messages=[{id:'different-task',agentId:'outreach',createdAt:at(1),prompt:'Brief',status:'replied',completionAt:at(3),repliedAt:at(2),reply:'Same result'}];
 assert.equal(chatTimeline('outreach',messages,[output(2)],[]).filter(entry=>entry.kind==='output').length,2);
});
test('a later tool error or approval never re-emits a stale completed response as a waiting output',()=>{
 for(const status of ['error','waiting']){
  const state={id:'outreach',status,activity:'Tool needs attention',completedAt:at(2),attentionAt:at(4),updatedAt:at(4),result:'Task A done'};
  const timeline=chatTimeline('outreach',[],[output(2,'Task A done')],[{...row(2),result:'Task A done'}],state);
  assert.equal(timeline.length,1);assert.equal(timeline[0].at,at(2));
  const activity=taskActivityRows([{...row(2),result:'Task A done'}],[state],true);
  assert.equal(activity[0].title,'Tool needs attention');
 }
});
test('Activity contains only completed tasks and fresh attention, never working/tool/progress noise',()=>{
 const rows=[{...row(2),result:'### **Drafts ready**'}, {...row(3,true),kind:'waiting',result:'An older input request'},row(4,true)];
 const states=[{id:'designer',status:'working',activity:'Running a tool',progress:'Debugging…',updatedAt:at(5)},{id:'outreach',status:'idle',activity:'Started a session',updatedAt:at(5)},{id:'scheduler',status:'waiting',activity:'Awaiting input',result:'Choose a time',attentionAt:at(5),updatedAt:at(5)}];
 const activity=taskActivityRows(rows,states,true);
 assert.equal(activity.length,3);assert.equal(activity[0].kind,'attention');
 assert.equal(activity.find(item=>item.id===row(2).id).title,'Drafts ready');
 assert.equal(activity.find(item=>item.id===row(4).id).done,true);
 assert.equal(activity.some(item=>item.agentId==='designer'),false);
 assert.equal(activity.some(item=>item.id===row(3).id),false);
 assert.equal(taskActivityRows(rows,states,false).some(item=>item.kind==='attention'),false);
});
test('newer Done never removes older unfinished counts; other agent history is excluded',()=>{
 assert.deepEqual(unfinishedByAgent([row(2),row(4,true),row(5)]),{outreach:2});
 assert.deepEqual(chatTimeline('manager',[],[output(2)],[row(2)]),[]);
});
test('prompt preferences roundtrip only IDs and mode, preserve other IDs, and expand removes preference',()=>{
 const values=new Map();const storage={getItem:key=>values.get(key)??null,setItem:(key,value)=>values.set(key,value)};
 assert.equal(savePromptVisibility(storage,'one','collapsed').error,null);
 assert.equal(savePromptVisibility(storage,'two','hidden').error,null);
 assert.deepEqual(readPromptVisibility(storage).prompts,{one:'collapsed',two:'hidden'});
 assert.deepEqual(JSON.parse(values.get(PROMPT_VISIBILITY_KEY)),{version:1,prompts:{one:'collapsed',two:'hidden'}});
 savePromptVisibility(storage,'one','expanded');assert.deepEqual(readPromptVisibility(storage).prompts,{two:'hidden'});
});
test('unknown/corrupt preference data is never overwritten and storage failures are recoverable',()=>{
 for(const raw of ['broken',JSON.stringify({version:2,prompts:{}}),JSON.stringify({version:1,prompts:{},future:'preserve'}),JSON.stringify({version:1,prompts:{one:'private text'}})]){
  let writes=0;const storage={getItem:()=>raw,setItem:()=>writes++};
  assert.ok(savePromptVisibility(storage,'one','hidden').error);assert.equal(writes,0);
 }
 assert.throws(()=>parsePromptVisibility(JSON.stringify({version:1,prompts:{'bad/id':'hidden'}})));
 assert.ok(readPromptVisibility({getItem:()=>{throw new Error('Blocked');}}).error);
});
