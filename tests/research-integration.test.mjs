import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {agents,emptyAgents} from '../lib/model.ts';
import {IDS,LABELS,validateSnapshot} from '../lib/telemetry.mjs';
import {commandInput} from '../lib/game-state.mjs';
import {completionFromRecord,completionKey,completionRows} from '../lib/completions.mjs';
import {newOfficeState,checkedState,mergeOfficeCompletions,acknowledgeSelectedReviews,pruneOfficeHistory} from '../lib/office-store.mjs';
import {parseBulkReviewReceipt} from '../lib/bulk-review.mjs';
import {validatePlan} from '../scripts/manager.mjs';
import {PromptRelay} from '../scripts/prompt-relay.mjs';
import {CompletionArchive} from '../scripts/completion-archive.mjs';
import {RESEARCH_PALETTE,readWardrobePreferences,saveWardrobePreference,resetWardrobePreference,WARDROBE_KEY} from '../lib/wardrobe.mjs';
import {parseAgentDock} from '../lib/agent-dock.mjs';
import {workflowCatalog} from '../lib/workflow-catalog.ts';
import {workflowGraphs,workflowRouteMoves} from '../lib/workflow-graphs.ts';
import {workflowRules} from '../lib/workflow-rules.ts';

const previous=['scheduler','outreach','contacts','manager','designer','proposal','jenn'];
const thread='01a22cb5-b165-7ee2-8087-21fcc674d990';
const messageId='20261201-eeeeeeee-eeee-eeee-eeee-eeeeeeeeeeee';
const NOW=Date.now(),at=(offset=0)=>new Date(NOW+offset).toISOString();
const ending=(text='Fixture research findings',offset=0)=>({type:'event_msg',timestamp:at(offset),payload:{type:'task_complete',last_agent_message:text}});
async function temporary(t){const dir=await mkdtemp(path.join(tmpdir(),'research-hq-'));t.after(()=>rm(dir,{recursive:true,force:true}));return dir;}

test('Research appends one existing chat without changing the prior roster or fabricating activity',()=>{
 assert.deepEqual(agents.map(agent=>agent.id),[...previous,'research']);assert.deepEqual(IDS,agents.map(agent=>agent.id));
 assert.equal(agents.find(agent=>agent.id==='research').thread,thread);assert.equal(emptyAgents.find(agent=>agent.id==='research').status,'offline');
 const raw={version:1,observedAt:at(),agents:IDS.map(id=>({id,status:'idle',activity:LABELS.idle,updatedAt:null})),events:[]};
 for(const count of [3,7,8])assert.equal(validateSnapshot({...raw,agents:raw.agents.slice(0,count)}).agents.length,count);
 assert.throws(()=>validateSnapshot({...raw,agents:[...raw.agents,raw.agents[7]]}));
 assert.throws(()=>validateSnapshot({...raw,agents:raw.agents.map(agent=>agent.id==='research'?{...agent,id:'invented'}:agent)}));
});

test('Research outputs participate in exact review, bulk receipt and retention without affecting other tasks',()=>{
 const old=completionFromRecord('research',ending('Old sourced findings',-40*86400000));
 const waiting=completionFromRecord('research',ending('Please approve the proposed research scope.',-1000));
 const later=Array.from({length:21},(_,i)=>completionFromRecord('designer',ending('Fixture newer output',i)));
 const state=newOfficeState();mergeOfficeCompletions(state,[old,waiting,...later]);
 const input={action:'archive',agentId:'research',ids:[old.id,waiting.id]};
 const result=acknowledgeSelectedReviews(state,input);assert.deepEqual(result.value.acknowledged,input.ids);
 const parsed=parseBulkReviewReceipt(result.value,input);assert.equal(parsed.completed[old.id],true);assert.equal(parsed.completed[waiting.id],true);
 assert.ok(completionRows([],[],{},state.completed,state.completions).filter(row=>row.agentId==='designer').every(row=>!row.done));
 assert.equal(pruneOfficeHistory(state,NOW).outputs,1);assert.equal(state.expired[old.id],true);assert.doesNotThrow(()=>checkedState(state));
 assert.equal(state.completions.find(item=>item.id===waiting.id).kind,'waiting','acknowledgement does not resolve source attention');
 assert.throws(()=>acknowledgeSelectedReviews(state,{...input,ids:[later[0].id]}));
});

test('Research queues once into the existing thread and rejects unrelated agent replies',async t=>{
 const dir=await temporary(t),file=path.join(dir,'relay.json'),calls=[];
 const config={codexPath:'/fixture/codex',agents:[{id:'research',threadId:thread}]};
 const relay=new PromptRelay(config,file,async(...args)=>calls.push(args),async()=>assert.fail('No new research chat'));await relay.load();
 const prompt='Compare the fixture industries using public sources only.',command={...commandInput({id:messageId,agentId:'research',prompt}),createdAt:at()};
 await relay.dispatch(command);await relay.dispatch(command);
 assert.equal(calls.length,1);assert.deepEqual(calls[0][1],['queue','--thread',thread,'--message',prompt,'--resume']);
 relay.observe('research',{type:'event_msg',timestamp:at(),payload:{type:'user_message',message:prompt}});
 relay.observe('manager',ending('Unrelated Manager report',1000));assert.equal(relay.entries[messageId].status,'delivered');
 relay.observe('research',ending('Fixture findings retained with sources.',1000));assert.equal(relay.entries[messageId].status,'replied');
 await relay.save();const restored=new PromptRelay(config,file,async()=>assert.fail('No duplicate after restart'));await restored.load();await restored.dispatch(command);
 assert.equal(restored.entries[messageId].reply,'Fixture findings retained with sources.');
});

test('Manager can choose Research while retaining the assignment limit and truthful static handoff',async()=>{
 const assignment={agentId:'research',prompt:'Research the scoped industry question and report sources.'};
 assert.deepEqual(validatePlan({summary:'Research will check the sources.',assignments:[assignment]}).assignments,[assignment]);
 assert.throws(()=>validatePlan({summary:'Too many',assignments:Array(4).fill(assignment)}));
 const schema=JSON.parse(await readFile(new URL('../scripts/manager-schema.json',import.meta.url),'utf8'));assert.ok(schema.properties.assignments.items.properties.agentId.enum.includes('research'));
 assert.equal(workflowCatalog.manager.stages.find(stage=>stage.targetAgent==='research').id,'manager-research');
 const handoff=workflowGraphs.research.routes.find(route=>route.target==='research-manager');assert.equal(handoff.kind,'handoff');assert.equal(workflowRouteMoves(handoff.kind,true,'working',false),false);
 assert.equal(workflowCatalog.research.stages.find(stage=>stage.id==='research-manager').targetAgent,'manager');
 assert.ok(workflowRules.research.some(rule=>rule.id==='research-public-scope'));
});

test('Research output journal restores pending and acknowledged identities without replay',async t=>{
 const dir=await temporary(t),file=path.join(dir,'archive.json'),record=ending();
 const archive=new CompletionArchive({},file,async()=>assert.fail('No network in fixture'));archive.observe('research',record);await archive.save();
 const restored=new CompletionArchive({},file);await restored.load();const id=completionKey('research',record.timestamp);assert.equal(restored.pending.get(id).result,'Fixture research findings');
 restored.pending.clear();restored.acknowledged[id]='a'.repeat(64);await restored.save();const again=new CompletionArchive({},file);await again.load();assert.equal(again.acknowledged[id],'a'.repeat(64));
});

test('new Research wardrobe and dock preferences preserve the seven-agent browser state',()=>{
 const existing={version:1,agents:{manager:{jacket:'#29292c',shirt:'#f0ece4',pants:'#303034'}},outfits:{jenn:'athleisure'}};
 const values=new Map([[WARDROBE_KEY,JSON.stringify(existing)]]),storage={getItem:key=>values.get(key)??null,setItem:(key,value)=>values.set(key,value)};
 saveWardrobePreference('research',RESEARCH_PALETTE,storage);assert.deepEqual(readWardrobePreferences(storage).palettes.research,RESEARCH_PALETTE);
 resetWardrobePreference('research',storage);assert.deepEqual(readWardrobePreferences(storage),{palettes:existing.agents,outfits:existing.outfits,error:null});
 const oldOrder=['manager',...previous.filter(id=>id!=='manager')];
 assert.deepEqual(parseAgentDock(JSON.stringify({version:1,order:oldOrder,collapsed:true}),IDS),{version:1,order:[...oldOrder,'research'],collapsed:true});
});
