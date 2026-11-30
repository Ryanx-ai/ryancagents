import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {agents,emptyAgents} from '../lib/model.ts';
import {commandInput,avatarMode,nextCompletionCue,ambientStep} from '../lib/game-state.mjs';
import {IDS,LABELS,parseRecord,validateSnapshot} from '../lib/telemetry.mjs';
import {completionKey,knownCompletion,completionRows,reviewWatermarks} from '../lib/completions.mjs';
import {newOfficeState,queueOfficeMessage,saveOfficeReview} from '../lib/office-store.mjs';
import {validatePlan} from '../scripts/manager.mjs';
import {PromptRelay} from '../scripts/prompt-relay.mjs';
const jennChat='01a22a31-dc60-7601-8b09-be04257e19df';
const id='20261130-cccccccc-cccc-cccc-cccc-cccccccccccc';
const snapshot=at=>({version:1,observedAt:at,agents:IDS.map(agentId=>({id:agentId,status:'idle',activity:LABELS.idle,updatedAt:null})),events:[]});
async function journal(t){const dir=await mkdtemp(path.join(tmpdir(),'jenn-relay-'));t.after(()=>rm(dir,{recursive:true,force:true}));return path.join(dir,'journal.json');}

test('Jenn joins the existing roster and lifecycle without fabricating activity or replacing legacy agents',()=>{
 const previous=['scheduler','outreach','contacts','manager','designer','proposal'];
 assert.deepEqual(agents.map(agent=>agent.id),[...previous,'jenn']);assert.deepEqual(IDS,agents.map(agent=>agent.id));
 const jenn=agents.find(agent=>agent.id==='jenn');assert.equal(jenn.name,'Secretary Jenn');assert.equal(jenn.thread,jennChat);
 assert.equal(emptyAgents.find(agent=>agent.id==='jenn').status,'offline');
 const at=new Date().toISOString(),raw=snapshot(at),primed=parseRecord({type:'event_msg',timestamp:at,payload:{type:'task_complete',last_agent_message:'The launch brief is retained. No development has started.'}});
 Object.assign(raw.agents.find(agent=>agent.id==='jenn'),{status:primed.status,activity:LABELS[primed.kind],updatedAt:at,completedAt:at});
 const checked=validateSnapshot(raw);assert.equal(checked.agents.length,7);assert.equal(checked.agents.find(agent=>agent.id==='jenn').status,'idle');
 assert.equal(nextCompletionCue(undefined,at,Date.now()).until,0,'initial observation never starts a celebration');
 assert.equal(avatarMode(checked.agents.find(agent=>agent.id==='jenn'),{jenn:at}),'idle');
 assert.equal(ambientStep(6,0,49).pose,'wave','Jenn has her own ambient phase');
 const legacy={...raw,agents:raw.agents.filter(agent=>agent.id!=='jenn')};assert.equal(validateSnapshot(legacy).agents.length,6);
 assert.equal(validateSnapshot({...legacy,agents:legacy.agents.slice(0,3)}).agents.length,3);
 assert.throws(()=>validateSnapshot({...raw,agents:[...raw.agents,{...raw.agents[6]}]}));
});

test('Jenn prompt and completion permissions preserve parent correlation and other agents’ reviews',()=>{
 const at=new Date().toISOString(),prompt='Keep the Pangea launch brief ready; do not start development.';
 const input=commandInput({id,agentId:'jenn',prompt,source:'forged',parentId:'forged'});assert.deepEqual(input,{id,agentId:'jenn',prompt});
 const state=newOfficeState([],{[completionKey('designer',at)]:true});
 const assignment={...input,parentId:'manager-fixture',createdAt:at,status:'pending'};
 assert.throws(()=>queueOfficeMessage(state,assignment,true,true),error=>error.code==='MANAGER_REQUEST_REQUIRED');assert.equal(state.messages.length,0);
 state.messages.push({id:'manager-fixture',agentId:'manager',prompt:'Prepare the brief',createdAt:at,status:'pending'});
 queueOfficeMessage(state,assignment,true,true);assert.equal(state.messages.length,2);
 assert.equal(queueOfficeMessage(state,assignment,true,true).changed,false,'same assignment is idempotent');
 const raw=snapshot(at);raw.agents.find(agent=>agent.id==='jenn').completedAt=at;
 assert.equal(knownCompletion(raw,'jenn',at),true);assert.equal(knownCompletion(raw,'jenn',new Date(Date.parse(at)+1).toISOString()),false);
 const key=completionKey('jenn',at);saveOfficeReview(state,key);
 assert.equal(state.completed[completionKey('designer',at)],true);assert.equal(completionRows(raw.agents,[],{},state.completed).find(row=>row.agentId==='jenn').done,true);
 assert.equal(reviewWatermarks({},state.completed).jenn,at);
 assert.throws(()=>commandInput({id,agentId:'unknown',prompt}));
});

test('Jenn prompts dispatch once to her existing chat and cannot consume Designer replies',async t=>{
 const file=await journal(t),calls=[],config={codexPath:'/fixture/codex',agents:[{id:'jenn',threadId:jennChat}]};
 const relay=new PromptRelay(config,file,async(...args)=>calls.push(args),async()=>assert.fail('No new or ephemeral secretary chat'));
 await relay.load();const at=new Date().toISOString(),prompt='Review the Pangea launch brief only.';
 const command={...commandInput({id,agentId:'jenn',prompt}),createdAt:at};await relay.dispatch(command);await relay.dispatch(command);
 assert.equal(calls.length,1);assert.deepEqual(calls[0][1],['queue','--thread',jennChat,'--message',prompt,'--resume']);
 const later=new Date(Date.parse(at)+1000).toISOString();
 relay.observe('jenn',{type:'event_msg',timestamp:later,payload:{type:'task_complete',last_agent_message:'Uncorrelated earlier result'}});assert.equal(relay.entries[id].status,'queued');
 relay.observe('jenn',{type:'event_msg',timestamp:at,payload:{type:'user_message',message:prompt}});
 relay.observe('designer',{type:'event_msg',timestamp:later,payload:{type:'task_complete',last_agent_message:'Designer result'}});assert.equal(relay.entries[id].status,'delivered');assert.equal(relay.entries[id].reply,undefined);
 relay.observe('jenn',{type:'event_msg',timestamp:later,payload:{type:'task_complete',last_agent_message:'Launch brief reviewed.'}});assert.equal(relay.entries[id].status,'replied');assert.equal(relay.entries[id].reply,'Launch brief reviewed.');await relay.save();
 const restored=new PromptRelay(config,file,async()=>assert.fail('Duplicate after restart'));await restored.load();await restored.dispatch(command);assert.equal(restored.entries[id].status,'replied');
 const missing=new PromptRelay({codexPath:'/fixture/codex',agents:[]},await journal(t),async()=>assert.fail('Unmapped chat dispatch'));await missing.load();await assert.rejects(missing.dispatch({...command,id:'20261130-dddddddd-dddd-dddd-dddd-dddddddddddd'}),/not configured/);
});

test('fallback Manager can route a requested Jenn brief with a named receipt and existing assignment limit',async t=>{
 const assignment={agentId:'jenn',prompt:'Prepare the requested launch brief for review with Designer.'};
 const plan=validatePlan({summary:'Jenn will prepare the brief.',assignments:[assignment]});
 const schema=JSON.parse(await readFile(new URL('../scripts/manager-schema.json',import.meta.url),'utf8'));assert.ok(schema.properties.assignments.items.properties.agentId.enum.includes('jenn'));
 assert.throws(()=>validatePlan({summary:'Too many',assignments:Array(4).fill(assignment)}));assert.throws(()=>validatePlan({summary:'Unknown',assignments:[{...assignment,agentId:'unknown'}]}));
 const relay=new PromptRelay({agents:[]},await journal(t),async()=>assert.fail('Planner must not dispatch a worker directly'),async()=>plan);await relay.load();
 const posted=[];relay.request=async(method,body)=>{posted.push({method,body});return {ok:true};};
 await relay.dispatch({id,agentId:'manager',prompt:'Ask Jenn to prepare the launch brief.',createdAt:new Date().toISOString()});await relay.managerTask;
 assert.equal(posted.length,1);assert.equal(posted[0].body.agentId,'jenn');assert.equal(posted[0].body.parentId,id);assert.equal(posted[0].method,'POST');assert.match(relay.entries[id].reply,/→ Secretary Jenn:/);
 const summary=new PromptRelay({agents:[]},await journal(t),async()=>assert.fail('Summary must not dispatch'),async()=>validatePlan({summary:'Jenn is idle.',assignments:[]}));await summary.load();summary.request=async()=>assert.fail('Summary must not queue work');
 await summary.dispatch({id,agentId:'manager',prompt:'What is Jenn working on?',createdAt:new Date().toISOString()});await summary.managerTask;assert.equal(summary.entries[id].reply,'Jenn is idle.');
});
