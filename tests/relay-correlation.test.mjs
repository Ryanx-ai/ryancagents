import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {PromptRelay,MAX_RELAY_REPLY_BYTES} from '../scripts/prompt-relay.mjs';

const start=Date.now()-60000;
const at=offset=>new Date(start+offset).toISOString();
const lifecycle=(type,offset,turn,message)=>({type:'event_msg',timestamp:at(offset),payload:{type,turn_id:turn,...(message===undefined?{}:{last_agent_message:message})}});
const user=(offset,id,text)=>({type:'response_item',timestamp:at(offset),payload:{type:'message',id,role:'user',content:[{type:'input_text',text}]}});
const final=(offset,text,phase='final_answer')=>({type:'response_item',timestamp:at(offset),payload:{type:'message',role:'assistant',phase,content:[{type:'output_text',text}]}});
function fixture(prompts=['Same prompt','Same prompt']){
 const relay=new PromptRelay({agents:[]},'/unused',async()=>assert.fail('Existing requests must never be dispatched again'));
 prompts.forEach((prompt,index)=>{relay.entries[`request-${index}`]={id:`request-${index}`,agentId:'designer',prompt,createdAt:at(index),status:'queued'};});
 return relay;
}
const observe=(relay,record)=>relay.observe('designer',record);

test('identical queued prompts bind one user item each and only their own turn completion',()=>{
 const relay=fixture();
 observe(relay,lifecycle('task_started',10,'turn-a'));
 observe(relay,user(20,'user-a','Same prompt'));
 observe(relay,final(30,'Answer A'));
 assert.equal(relay.entries['request-0'].status,'delivered','final text alone is not a completion receipt');
 assert.equal(relay.entries['request-1'].status,'queued');
 observe(relay,lifecycle('task_complete',40,'turn-a','Answer A'));
 assert.equal(relay.entries['request-0'].reply,'Answer A');assert.equal(relay.entries['request-1'].status,'queued');
 observe(relay,lifecycle('task_started',50,'turn-b'));
 observe(relay,user(60,'user-b','Same prompt'));
 observe(relay,lifecycle('task_complete',80,'turn-b','Answer B'));
 assert.equal(relay.entries['request-1'].reply,'Answer B');
 assert.equal(relay.entries['request-0'].completionAt,at(40));assert.equal(relay.entries['request-1'].completionAt,at(80));
});

test('event and response representations plus replay of one user input do not consume the next identical request',()=>{
 const relay=fixture();observe(relay,lifecycle('task_started',10,'turn-a'));
 const event={type:'event_msg',timestamp:at(20),payload:{type:'user_message',message:'Same prompt'}};
 const item=user(21,'user-a','Same prompt');observe(relay,event);observe(relay,item);observe(relay,event);observe(relay,item);
 observe(relay,lifecycle('task_complete',30,'turn-a','One answer'));
 assert.equal(relay.entries['request-0'].status,'replied');assert.equal(relay.entries['request-1'].status,'queued');
});

test('an aborted task cannot receive the next direct Codex result or auto-replay',async()=>{
 const relay=fixture(['Dashboard request']);observe(relay,lifecycle('task_started',10,'turn-a'));observe(relay,user(20,'user-a','Dashboard request'));
 observe(relay,lifecycle('turn_aborted',30,'turn-a'));
 observe(relay,lifecycle('task_started',40,'turn-b'));observe(relay,user(50,'user-b','Unrelated direct request'));
 observe(relay,lifecycle('task_complete',60,'turn-b','Direct-only output'));
 const entry=relay.entries['request-0'];assert.equal(entry.status,'failed');assert.match(entry.reply,/interrupted/i);assert.equal(entry.completionAt,undefined);
 // dispatch checks identity before touching CLI configuration or scheduling work.
 relay.entries['20261130-aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa']={...entry,id:'20261130-aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'};
 await relay.dispatch({...entry,id:'20261130-aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'});
});

test('turn identity survives a newer direct task and rejects an older context from rebinding it',()=>{
 const relay=fixture(['Request A']);observe(relay,lifecycle('task_started',10,'turn-a'));observe(relay,user(20,'user-a','Request A'));observe(relay,final(25,'Answer A'));
 observe(relay,lifecycle('task_started',40,'turn-b'));observe(relay,user(50,'user-b','Direct B'));
 observe(relay,{type:'turn_context',timestamp:at(15),payload:{turn_id:'turn-a'}});
 observe(relay,final(60,'Answer B'));observe(relay,lifecycle('task_complete',70,'turn-b','Answer B'));
 assert.equal(relay.entries['request-0'].status,'delivered');
 observe(relay,lifecycle('task_complete',35,'turn-a','Answer A'));
 assert.equal(relay.entries['request-0'].reply,'Answer A');assert.equal(relay.entries['request-0'].repliedAt,at(25));assert.equal(relay.entries['request-0'].completionAt,at(35));
});

test('an older ending cannot erase a newer observed turn before its valid user record',()=>{
 const relay=fixture(['Request']);observe(relay,lifecycle('task_started',20,'turn-a'));
 observe(relay,lifecycle('task_complete',10,'turn-a','Older ending'));
 observe(relay,user(30,'user-a','Request'));observe(relay,lifecycle('task_complete',40,'turn-a','Valid answer'));
 assert.equal(relay.entries['request-0'].reply,'Valid answer');assert.equal(relay.entries['request-0'].completionAt,at(40));
});

test('receipt exposes exact completion identity while preserving the earlier observed final-answer time',()=>{
 const relay=fixture(['Request']);observe(relay,lifecycle('task_started',10,'turn-a'));observe(relay,user(20,'user-a','Request'));
 observe(relay,final(25,'Private analysis','analysis'));observe(relay,final(27,'Public progress','commentary'));
 assert.equal(relay.entries['request-0'].finalObservedAt,undefined);
 observe(relay,final(30,'Final answer'));observe(relay,lifecycle('task_complete',40,'turn-a','Final answer'));
 const receipt=relay.receipt(relay.entries['request-0']);assert.equal(receipt.repliedAt,at(30));assert.equal(receipt.completionAt,at(40));assert.equal(receipt.reply,'Final answer');
});

test('journal restart retains exact turn binding and cannot attach an unrelated completion',async t=>{
 const dir=await mkdtemp(path.join(tmpdir(),'relay-correlation-'));t.after(()=>rm(dir,{recursive:true,force:true}));
 const relay=fixture(['Request']);relay.path=path.join(dir,'journal.json');
 observe(relay,lifecycle('task_started',10,'turn-a'));observe(relay,user(20,'user-a','Request'));observe(relay,final(30,'Answer'));await relay.save();
 const restored=new PromptRelay({agents:[]},relay.path);await restored.load();
 observe(restored,lifecycle('task_complete',40,'turn-b','Unrelated'));assert.equal(restored.entries['request-0'].status,'delivered');
 observe(restored,lifecycle('task_complete',45,'turn-a','Answer'));
 assert.equal(restored.entries['request-0'].completionAt,at(45));assert.equal(restored.entries['request-0'].repliedAt,at(30));
});

test('legacy records without turn IDs match only their own current user window',()=>{
 const relay=fixture(['Legacy request']);observe(relay,{type:'event_msg',timestamp:at(10),payload:{type:'user_message',message:'Legacy request'}});
 observe(relay,{type:'event_msg',timestamp:at(20),payload:{type:'user_message',message:'Different direct request'}});
 observe(relay,lifecycle('task_complete',30,undefined,'Unrelated answer'));assert.equal(relay.entries['request-0'].status,'delivered');
 const compatible=fixture(['Legacy request']);observe(compatible,{type:'event_msg',timestamp:at(10),payload:{type:'user_message',message:'Legacy request'}});
 observe(compatible,lifecycle('task_complete',20,undefined,'Legacy answer'));assert.equal(compatible.entries['request-0'].reply,'Legacy answer');assert.equal(compatible.entries['request-0'].completionAt,at(20));
});

test('mapped replies beyond the old preview limit retain their complete Unicode output',()=>{
 const relay=fixture(['Request']);observe(relay,lifecycle('task_started',10,'turn-a'));observe(relay,user(20,'user-a','Request'));
 const output='🙂'.repeat(8000);observe(relay,lifecycle('task_complete',40,'turn-a',output));
 assert.equal(relay.entries['request-0'].reply,output);assert.equal(relay.receipt(relay.entries['request-0']).reply,output);assert.equal(relay.entries['request-0'].status,'replied');
});

test('oversized output stays complete in the private journal and produces an explicit failed receipt',()=>{
 const relay=fixture(['Request']);observe(relay,lifecycle('task_started',10,'turn-a'));observe(relay,user(20,'user-a','Request'));
 const output='x'.repeat(MAX_RELAY_REPLY_BYTES+1);observe(relay,lifecycle('task_complete',40,'turn-a',output));
 const entry=relay.entries['request-0'],receipt=relay.receipt(entry);assert.equal(entry.reply,output);assert.equal(receipt.status,'failed');assert.match(receipt.reply,/exceeds.*storage limit/);assert.equal(receipt.completionAt,at(40));
});

test('explicit user turn IDs are accepted without a preceding context but another agent cannot complete them',()=>{
 const relay=fixture(['Request']);observe(relay,{type:'event_msg',timestamp:at(10),payload:{type:'user_message',turn_id:'turn-a',message:'Request'}});
 relay.observe('manager',lifecycle('task_complete',20,'turn-a','Wrong agent'));
 assert.equal(relay.entries['request-0'].status,'delivered');observe(relay,lifecycle('task_complete',30,'turn-a','Correct agent'));assert.equal(relay.entries['request-0'].reply,'Correct agent');
});

test('historical reconciliation uses exact input timestamp and enclosing turn without changing live context',()=>{
 const relay=fixture(['Historical request','Live request']);
 Object.assign(relay.entries['request-0'],{status:'replied',matchedAt:at(20),repliedAt:at(35),reply:'Legacy preview'});
 observe(relay,lifecycle('task_started',100,'live-turn'));observe(relay,user(110,'live-user','Live request'));
 for(const record of [lifecycle('task_started',10,'old-turn'),user(20,'old-user','Historical request'),lifecycle('task_complete',40,'old-turn','Complete historical output')])relay.historyRecord('designer',record);
 assert.equal(relay.entries['request-0'].completionAt,undefined,'defer enrichment until the whole agent scan has checked ambiguity');
 assert.equal(relay.finishHistory('designer'),1);
 const entry=relay.entries['request-0'];assert.equal(entry.completionAt,at(40));assert.equal(entry.repliedAt,at(35));assert.equal(entry.dirty,true);
 observe(relay,final(120,'Live answer'));observe(relay,lifecycle('task_complete',130,'live-turn','Live answer'));
 assert.equal(relay.entries['request-1'].reply,'Live answer');assert.equal(relay.entries['request-1'].repliedAt,at(120));
 assert.equal(relay.finishHistory('designer'),0,'finished scans release their context');
});

test('historical reconciliation rejects fuzzy timestamps, duplicate journal claimants and unknown turn context',()=>{
 for(const mode of ['nearby','ambiguous','unknown']){
  const relay=fixture(['Request',...(mode==='ambiguous'?['Request']:[])]);
  for(const entry of Object.values(relay.entries))Object.assign(entry,{status:'replied',matchedAt:at(20),reply:'Legacy reply'});
  if(mode!=='unknown')relay.historyRecord('designer',lifecycle('task_started',10,'old-turn'));
  relay.historyRecord('designer',user(mode==='nearby'?21:20,'old-user','Request'));
  relay.historyRecord('designer',lifecycle('task_complete',40,'old-turn','Answer'));
  assert.equal(relay.finishHistory('designer'),0,mode);
  assert.ok(Object.values(relay.entries).every(entry=>entry.completionAt===undefined));
 }
});

test('historical reconciliation refuses multiple completion identities for one input',()=>{
 const relay=fixture(['Request']);Object.assign(relay.entries['request-0'],{status:'replied',matchedAt:at(20),reply:'Legacy reply'});
 for(const record of [lifecycle('task_started',10,'old-turn'),user(20,'old-user','Request'),lifecycle('task_complete',40,'old-turn','First'),lifecycle('task_complete',45,'old-turn','Second')])relay.historyRecord('designer',record);
 assert.equal(relay.finishHistory('designer'),0);assert.equal(relay.entries['request-0'].completionAt,undefined);
});

test('upgrade restores a legacy delivered request’s exact open-turn binding without replay',()=>{
 const relay=fixture(['Already delivered']);Object.assign(relay.entries['request-0'],{status:'delivered',matchedAt:at(20),deliveredAt:at(20)});
 const records=[lifecycle('task_started',10,'existing-turn'),user(20,'original-user','Already delivered')];
 for(const record of records)relay.historyRecord('designer',record);
 assert.equal(relay.finishHistory('designer'),1);const entry=relay.entries['request-0'];
 assert.equal(entry.status,'delivered');assert.equal(entry.matchedTurnId,'existing-turn');assert.equal(entry.matchedUserKey,'item:original-user');assert.equal(entry.completionAt,undefined);assert.equal(relay.observations.size,0);
 // The live tail may start after the original context/user record. The final
 // task_complete still carries the proven turn ID and can finish this request.
 observe(relay,lifecycle('task_complete',40,'unrelated-turn','Wrong result'));assert.equal(entry.status,'delivered');
 observe(relay,lifecycle('task_complete',50,'existing-turn','Correct full result'));assert.equal(entry.status,'replied');assert.equal(entry.reply,'Correct full result');assert.equal(entry.completionAt,at(50));
});

test('upgrade finalizes old delivered or uncertain receipts only from an exact ended turn',()=>{
 for(const status of ['delivered','uncertain']){
  const relay=fixture(['Old request']);Object.assign(relay.entries['request-0'],{status,matchedAt:at(20)});
  for(const record of [lifecycle('task_started',10,'old-turn'),user(20,'old-user','Old request'),lifecycle('task_complete',40,'old-turn','Full recovered answer '.repeat(1000))])relay.historyRecord('designer',record);
  assert.equal(relay.finishHistory('designer'),1);const entry=relay.entries['request-0'];
  assert.equal(entry.status,'replied');assert.equal(entry.reply,'Full recovered answer '.repeat(1000));assert.equal(entry.completionAt,at(40));assert.equal(entry.repliedAt,at(40));assert.equal(entry.deliveredAt,at(20));assert.equal(entry.dirty,true);
 }
});

test('legacy inflight reconciliation preserves ambiguous claims and non-exact timestamps unchanged',()=>{
 for(const mode of ['duplicate','nearby','conflicting-turn']){
  const relay=fixture(mode==='duplicate'?['Old request','Old request']:['Old request']);
  for(const entry of Object.values(relay.entries))Object.assign(entry,{status:'uncertain',matchedAt:at(20),...(mode==='conflicting-turn'?{matchedTurnId:'other-turn'}:{})});
  const before=JSON.stringify(relay.entries);
  for(const record of [lifecycle('task_started',10,'old-turn'),user(mode==='nearby'?21:20,'old-user','Old request'),lifecycle('task_complete',40,'old-turn','Result')])relay.historyRecord('designer',record);
  assert.equal(relay.finishHistory('designer'),0,mode);assert.equal(JSON.stringify(relay.entries),before,mode);
 }
});

test('exact legacy open-turn recovery is idempotent and an observed abort does not fabricate completion',()=>{
 const relay=fixture(['Old request']);Object.assign(relay.entries['request-0'],{status:'uncertain',matchedAt:at(20)});
 const opening=[lifecycle('task_started',10,'old-turn'),user(20,'old-user','Old request')];
 for(const record of opening)relay.historyRecord('designer',record);assert.equal(relay.finishHistory('designer'),1);assert.equal(relay.entries['request-0'].status,'delivered');
 for(const record of opening)relay.historyRecord('designer',record);assert.equal(relay.finishHistory('designer'),0);
 for(const record of [...opening,lifecycle('turn_aborted',30,'old-turn')])relay.historyRecord('designer',record);assert.equal(relay.finishHistory('designer'),1);
 assert.equal(relay.entries['request-0'].status,'failed');assert.match(relay.entries['request-0'].reply,/interrupted/);assert.equal(relay.entries['request-0'].completionAt,undefined);
});

test('a malformed message record cannot stop live matching or historical recovery',()=>{
 const relay=fixture(['Request']);
 for(const content of [{text:'invalid'},[null]]){
  const record={type:'response_item',timestamp:at(5),payload:{type:'message',role:'user',content}};
  assert.doesNotThrow(()=>observe(relay,record));assert.doesNotThrow(()=>relay.historyRecord('designer',record));
 }
 observe(relay,lifecycle('task_started',10,'turn-a'));observe(relay,user(20,'user-a','Request'));observe(relay,lifecycle('task_complete',40,'turn-a','Answer'));
 assert.equal(relay.entries['request-0'].reply,'Answer');
});

test('a legacy completed fallback Manager plan recovers its original completion time without a session or replay',async t=>{
 const dir=await mkdtemp(path.join(tmpdir(),'relay-legacy-manager-'));t.after(()=>rm(dir,{recursive:true,force:true}));const file=path.join(dir,'journal.json');
 const entry={id:'legacy',agentId:'manager',prompt:'Status',status:'replied',completedAt:at(30),reply:'Saved complete plan',plan:{summary:'Saved complete plan',assignments:[]}};
 await writeFile(file,JSON.stringify({legacy:entry}),{mode:0o600});
 const relay=new PromptRelay({agents:[]},file,async()=>assert.fail('Recovery must not replay'));await relay.load();
 assert.equal(relay.entries.legacy.completionAt,at(30));assert.equal(relay.entries.legacy.repliedAt,at(30));assert.equal(relay.entries.legacy.reply,entry.reply);assert.equal(relay.entries.legacy.dirty,true);
});
