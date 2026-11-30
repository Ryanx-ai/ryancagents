import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,writeFile,readFile,rm,stat} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {CompletionArchive} from '../scripts/completion-archive.mjs';
import {PromptRelay} from '../scripts/prompt-relay.mjs';
import {completionFromRecord,completionKey,completionRows,reviewSheetState,validateCompletion,MAX_COMPLETION_BYTES} from '../lib/completions.mjs';
import {newOfficeState,checkedState,atomicOfficeUpdate,mergeOfficeCompletions,officeCompletions,acknowledgeKnownCompletion,queueOfficeMessage,pruneOfficeHistory,officeHistoryExpiry} from '../lib/office-store.mjs';
import {globalChatTimeline} from '../lib/chat-history.mjs';
const NOW=Date.now(),at=(offset=0)=>new Date(NOW+offset).toISOString();
const ending=(text='Fixture output',offset=0)=>({type:'event_msg',timestamp:at(offset),payload:{type:'task_complete',last_agent_message:text}});
const item=(text='Fixture output',offset=0,agent='designer')=>completionFromRecord(agent,ending(text,offset));
const quiet='<heartbeat><automation_id>fixture</automation_id><decision>DONT_NOTIFY</decision><message>No changes</message></heartbeat>';
function store(initial=newOfficeState()){
 let value=structuredClone(initial),version=1,writes=0;
 return {adapter:{async read(){return {value:structuredClone(value),etag:String(version)};},async write(next,etag){if(etag!==String(version))throw Object.assign(Error('conflict'),{conflict:true});value=structuredClone(next);version++;writes++;},isConflict:e=>e.conflict===true},get state(){return value;},get writes(){return writes;}};
}
const update=(f,fn)=>atomicOfficeUpdate(f.adapter,fn,{sleep:async()=>{}});
async function temporary(t){const dir=await mkdtemp(path.join(tmpdir(),'hq-history-'));t.after(()=>rm(dir,{recursive:true,force:true}));return dir;}

test('archive retains full meaningful endings while excluding raw logs, reasoning and quiet heartbeats',()=>{
 const full='Meaningful output '.repeat(1000);assert.equal(item(full).result,full);
 assert.equal(completionFromRecord('designer',ending(quiet)),null);
 const wait=item('Please approve this before release.');assert.equal(wait.kind,'waiting');assert.equal(wait.result,'Please approve this before release.');
 for(const record of [{type:'response_item',timestamp:at(),payload:{type:'message',role:'assistant',phase:'analysis',content:[{text:'private'}]}},{type:'event_msg',timestamp:at(),payload:{type:'user_message',message:'private'}},{type:'event_msg',timestamp:at(),payload:{type:'item_completed',item:{result:'private'}}},{type:'response_item',timestamp:at(),payload:{type:'message',role:'assistant',phase:'final_answer',content:[{text:'duplicate'}]}}])assert.equal(completionFromRecord('designer',record),null);
 assert.throws(()=>item('x'.repeat(MAX_COMPLETION_BYTES+1)),e=>e.code==='COMPLETION_CAPACITY');
 assert.throws(()=>validateCompletion({...item(),id:'fake'}));assert.throws(()=>validateCompletion({...item(),raw:'private'}));assert.throws(()=>validateCompletion({...item(),agentId:'unknown',id:null}));
});

test('v2 legacy state upgrades additively and concurrent completion/message writes preserve all data',async()=>{
 const legacy=newOfficeState([{id:'old',agentId:'manager',prompt:'Saved prompt',status:'replied',reply:'Saved reply',createdAt:at(-30*86400000),repliedAt:at(-29*86400000)}],{'manager-1':true});delete legacy.completions;
 assert.equal(checkedState(legacy).completions,undefined);const f=store(legacy),a=item('A',-2000),b=item('B',-1000,'jenn');
 await Promise.all([update(f,s=>mergeOfficeCompletions(s,[a])),update(f,s=>mergeOfficeCompletions(s,[b])),update(f,s=>queueOfficeMessage(s,{id:'new',agentId:'designer',prompt:'New',status:'pending',createdAt:at()}))]);
 assert.equal(f.state.messages.length,2);assert.equal(f.state.messages[0].reply,'Saved reply');assert.equal(f.state.completed['manager-1'],true);assert.equal(f.state.completions.length,2);
 const writes=f.writes;await update(f,s=>mergeOfficeCompletions(s,[a,b]));assert.equal(f.writes,writes,'unchanged output batches never write');
 await assert.rejects(update(f,s=>mergeOfficeCompletions(s,[{...a,result:'Conflicting result'}])),e=>e.code==='COMPLETION_CONFLICT');assert.equal(f.writes,writes);assert.equal(f.state.completions.find(r=>r.id===a.id).result,'A');
});

test('exact historical reviews stay independent after snapshots roll over; reviewing waiting output does not resolve attention',async()=>{
 const f=store(),old=item('Older output',-5000),next=item('Newer output',-1000),waiting=item('Please approve the next step.',0);
 await update(f,s=>mergeOfficeCompletions(s,[old,next,waiting]));await update(f,s=>acknowledgeKnownCompletion(s,next.id,{agents:[],events:[]}));
 const history=officeCompletions(f.state),rows=completionRows([],[],{},f.state.completed,history);assert.equal(rows.length,3);assert.equal(rows.find(row=>row.id===old.id).done,false);assert.equal(rows.find(row=>row.id===next.id).done,true);assert.equal(rows.find(row=>row.id===waiting.id).kind,'waiting');
 assert.ok(reviewSheetState([],[],{},f.state.completed,false,'review',history).visible.some(row=>row.id===old.id));
 await update(f,s=>acknowledgeKnownCompletion(s,waiting.id));
 const attention={id:'designer',status:'waiting',attentionAt:waiting.at,result:waiting.result};assert.deepEqual(reviewSheetState([attention],[],{},f.state.completed,true,'review',history).visibleAttention,[attention]);
 await assert.rejects(update(f,s=>acknowledgeKnownCompletion(s,completionKey('designer',at(1)))),e=>e.code==='COMPLETION_NOT_FOUND');
 await update(f,s=>acknowledgeKnownCompletion(s,old.id));assert.equal(f.state.completed[old.id],true);
 const merged=completionRows([{id:'designer',completedAt:old.at,attentionAt:waiting.at,result:'New request preview'}],[],{}, {},history);assert.equal(merged.find(row=>row.id===old.id).result,'Older output');
});

test('retention protects global Recent20, expires only acknowledged older archives and blocks resurrection',()=>{
 const day=86400000,outputs=Array.from({length:25},(_,i)=>item('Older output '+i,-40*day+i*1000,i%2?'designer':'jenn'));
 const unmarked=item('Keep until reviewed',-41*day,'proposal'),state=newOfficeState([],Object.fromEntries(outputs.map(row=>[row.id,true])),[unmarked,...outputs]);
 const recentBefore=globalChatTimeline(state.messages,officeCompletions(state)).slice(-20).map(row=>row.id);
 assert.equal(officeHistoryExpiry(state,NOW).outputIds.size,5);assert.equal(pruneOfficeHistory(state,NOW).outputs,5);assert.equal(state.completions.length,21);assert.ok(state.completions.some(row=>row.id===unmarked.id));
 assert.deepEqual(globalChatTimeline(state.messages,officeCompletions(state)).slice(-20).map(row=>row.id),recentBefore);
 assert.equal(Object.keys(state.expired).length,5);assert.equal(Object.keys(state.completed).length,25,'review tombstones remain');
 assert.equal(mergeOfficeCompletions(state,outputs.slice(0,5)).changed,false);assert.equal(state.completions.length,21,'backfill does not resurrect expired bodies');
 const expired=outputs[0];assert.deepEqual(completionRows([{id:expired.agentId,completedAt:expired.at,result:'Snapshot preview'}],[{agentId:expired.agentId,at:expired.at,kind:'completed'}],{},state.completed,[],state.expired),[]);
 assert.equal(acknowledgeKnownCompletion(state,expired.id).changed,false,'retrying a successful acknowledgement remains idempotent');checkedState(state);
});

test('prompt/output pairs count separately in the global20 window and expire together after exact review',()=>{
 const outputs=[],messages=[],done={};
 for(let i=0;i<12;i++){
  const output=item('Reviewed pair '+i,-40*86400000+i*2000+1000,i%2?'jenn':'designer');outputs.push(output);done[output.id]=true;
  messages.push({id:'pair-'+i,agentId:output.agentId,prompt:'Prompt '+i,status:'replied',createdAt:at(-40*86400000+i*2000),repliedAt:output.at,completionAt:output.at,reply:output.result});
 }
 const state=newOfficeState(messages,done,outputs),before=globalChatTimeline(messages,officeCompletions(state));assert.equal(before.length,24);
 const protectedIds=before.slice(-20).map(row=>row.id);assert.deepEqual(pruneOfficeHistory(state,NOW),{changed:true,outputs:2,messages:2});
 assert.deepEqual(globalChatTimeline(state.messages,officeCompletions(state)).map(row=>row.id),protectedIds);assert.equal(state.messages.length,10);assert.equal(state.completions.length,10);
});

test('inflight, uncertain, unlinked and unreviewed waiting history never expire by age alone',()=>{
 const old=at(-50*86400000),waiting=item('Please approve this task.',-50*86400000,'scheduler');
 const protectedMessages=['pending','planning','queued','delivered','uncertain','failed'].map(status=>({id:status,agentId:'designer',status,createdAt:old,prompt:status}));
 protectedMessages.push({id:'unlinked',agentId:'jenn',status:'replied',createdAt:old,repliedAt:old,prompt:'Legacy',reply:'Retained without exact completion metadata'});
 const newer=Array.from({length:20},(_,i)=>item('New output '+i,-20000+i*1000));
 const state=newOfficeState(protectedMessages,{},[waiting,...newer]);assert.equal(pruneOfficeHistory(state,NOW).changed,false);assert.equal(state.messages.length,7);assert.ok(state.completions.some(row=>row.id===waiting.id));
 acknowledgeKnownCompletion(state,waiting.id);assert.equal(pruneOfficeHistory(state,NOW).outputs,1);assert.equal(state.expired[waiting.id],true);assert.equal(state.messages.length,7);
});

test('receipt history dedupes only exact agent/completion timestamp and preserves full archive text',()=>{
 const canonical=item('Full source output',-1000),legacyAt=at(-2000);
 const messages=[{id:'matched',agentId:'designer',status:'replied',reply:'Old truncated preview',repliedAt:at(-1001),completionAt:canonical.at},{id:'legacy',agentId:'jenn',status:'replied',reply:'Legacy retained reply',repliedAt:legacyAt,completionAt:legacyAt},{id:'other-agent',agentId:'proposal',status:'replied',reply:'Full source output',repliedAt:canonical.at,completionAt:canonical.at},{id:'quiet',agentId:'scheduler',status:'replied',reply:quiet,repliedAt:at(-3000),completionAt:at(-3000)}];
 const state=newOfficeState(messages,{},[canonical]),copy=JSON.stringify(state),history=officeCompletions(state);
 assert.equal(history.length,3);assert.equal(history.find(row=>row.id===canonical.id).messageId,'matched');assert.equal(history.find(row=>row.id===canonical.id).result,'Full source output');assert.equal(history.find(row=>row.agentId==='jenn').messageId,'legacy');assert.ok(history.some(row=>row.agentId==='proposal'));assert.equal(JSON.stringify(state),copy,'read projection does not mutate stored history');
 const ambiguous=officeCompletions({...state,messages:[...messages,{...messages[0],id:'duplicate-old-receipt'}]});assert.equal(ambiguous.find(row=>row.id===canonical.id).messageId,undefined);
 const oldFinal={id:'old-final-phase',agentId:'designer',status:'replied',reply:'Full source output',repliedAt:at(-1001)};
 assert.equal(officeCompletions(newOfficeState([oldFinal],{},[canonical])).length,1,'a nearby final-answer timestamp never manufactures a duplicate task');
 assert.equal(officeCompletions(newOfficeState([oldFinal])).length,0,'uncorrelated legacy replies remain messages, not invented completions');
});

test('capacity errors preserve earlier committed output batches and all old chats without silent pruning',async()=>{
 const prior=item('Already archived',-1000),state=newOfficeState([{id:'retained',agentId:'designer',createdAt:at(-30*86400000),status:'replied',reply:'x'.repeat(8*1024*1024-2000)}],{},[prior]);
 const f=store(state);await assert.rejects(update(f,s=>mergeOfficeCompletions(s,[item('y'.repeat(5000))])),e=>e.code==='STORAGE_CAPACITY');assert.equal(f.writes,0);assert.deepEqual(f.state,state);
 const corrupt={...newOfficeState(),completions:[{id:'bad'}]};assert.throws(()=>checkedState(corrupt),e=>e.code==='STORAGE_INVALID');
});

test('full-session backfill recovers older endings beyond the live tail and never reads into transcript sources',async t=>{
 const dir=await temporary(t),file=path.join(dir,'session.jsonl'),journal=path.join(dir,'archive.json');
 const old=ending('Older than the four MiB preview',-10000),waiting=ending('Please approve the fixture.',-5000),recent=ending('Recent ending',-1000);
 await writeFile(file,[JSON.stringify(old),JSON.stringify({type:'event_msg',payload:{type:'user_message',message:'PRIVATE USER '.repeat(400000)}}),JSON.stringify(waiting),JSON.stringify(ending(quiet,-3000)),JSON.stringify(recent)].join('\n')+'\n');
 let requests=0;const archive=new CompletionArchive({url:'https://fixture.invalid',bridgeKey:'fixture'},journal,async(url,options)=>{requests++;assert.equal(url.pathname,'/api/completions');const body=JSON.parse(options.body);assert.equal(body.completions.length,3);assert.ok(!options.body.includes('PRIVATE USER'));return Response.json({ok:true,accepted:body.completions.map(item=>item.id)});});
 await archive.load();await archive.backfill([{id:'designer',file}]);assert.equal(archive.pending.size,3);assert.ok([...archive.pending.values()].some(row=>row.result==='Older than the four MiB preview'));assert.ok([...archive.pending.values()].some(row=>row.kind==='waiting'));
 await archive.flush();assert.equal(requests,1);assert.equal(archive.pending.size,0);assert.equal((await stat(journal)).mode&0o777,0o600);
 await archive.flush();assert.equal(requests,1,'idle archive performs no request');
 const restored=new CompletionArchive({url:'https://fixture.invalid'},journal,async()=>assert.fail('Already acknowledged outputs must not upload again'));await restored.load();await restored.backfill([{id:'designer',file}]);await restored.flush();assert.equal(restored.pending.size,0);
});

test('archive batches persist before upload and recover ambiguous failures without losing or replaying work',async t=>{
 const dir=await temporary(t),journal=path.join(dir,'archive.json');let requests=0;
 const archive=new CompletionArchive({url:'https://fixture.invalid',bridgeKey:'fixture'},journal,async()=>{requests++;throw Error('Lost HTTP response');});await archive.load();
 for(let i=0;i<55;i++)archive.observe('jenn',ending('Output '+i,-55000+i*1000));
 await assert.rejects(archive.flush());assert.equal(archive.pending.size,55);assert.equal(JSON.parse(await readFile(journal,'utf8')).pending.length,55);await archive.flush();assert.equal(requests,1,'failure backoff prevents retry spam');
 const sizes=[],restored=new CompletionArchive({url:'https://fixture.invalid',bridgeKey:'fixture'},journal,async(url,options)=>{const body=JSON.parse(options.body);sizes.push(body.completions.length);return Response.json({ok:true,accepted:body.completions.map(item=>item.id)});});await restored.load();await restored.flush();await restored.flush();assert.deepEqual(sizes,[50,5]);assert.equal(restored.pending.size,0);
});

test('backfill provides exact historical user/turn metadata without uploading it or replaying prompts',async t=>{
 const dir=await temporary(t),file=path.join(dir,'turn.jsonl'),prompt='PRIVATE fixture prompt',matchedAt=at(-3000),completedAt=at(-1000);
 const relay=new PromptRelay({agents:[]},path.join(dir,'prompt-journal.json'),async()=>assert.fail('Historical scan must never dispatch'));
 relay.entries={old:{id:'old',agentId:'designer',prompt,status:'replied',reply:'Prior preview',matchedAt,repliedAt:at(-1001),createdAt:at(-5000)}};
 const records=[{type:'event_msg',timestamp:at(-4000),payload:{type:'task_started',turn_id:'fixture-turn'}},{type:'response_item',timestamp:matchedAt,payload:{type:'message',role:'user',content:[{type:'input_text',text:prompt}]}},{...ending('Full final',-1000),payload:{type:'task_complete',turn_id:'fixture-turn',last_agent_message:'Full final'}}];
 await writeFile(file,records.map(record=>JSON.stringify(record)).join('\n')+'\n');
 const archive=new CompletionArchive({url:'https://fixture.invalid'},path.join(dir,'archive.json'),async(url,options)=>{assert.ok(!options.body.includes(prompt));return Response.json({ok:true,accepted:JSON.parse(options.body).completions.map(row=>row.id)});});
 await archive.load();await archive.backfill([{id:'designer',file}],(id,record)=>relay.historyRecord(id,record),async id=>{if(relay.finishHistory(id))await relay.save();});
 assert.equal(relay.entries.old.completionAt,completedAt);assert.equal(relay.entries.old.dirty,true);assert.equal(relay.observations.size,0,'historical scan cannot rebind the live prompt context');assert.equal(archive.pending.size,1);await archive.flush();
});
