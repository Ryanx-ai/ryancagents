import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {PromptRelay,commandLifetime} from '../scripts/prompt-relay.mjs';
import {commandInput} from '../lib/game-state.mjs';
import {isPipelineEditCommand,pipelineEditDeliveryAllowed,PIPELINE_EDIT_CAPABILITY} from '../lib/pipeline-edit-command.mjs';

const id='20261203-aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const command=()=>({id,agentId:'contacts',prompt:'Synthetic structured edit, never execute customer work.',source:'pipeline-edit',pipelineEdit:{schemaVersion:1,requestId:id,sourceTarget:'contact-map',kind:'add_company',stage:'Scheduled'},createdAt:new Date(Date.now()-3*86400000).toISOString(),status:'pending'});
async function fixture(t,runner=async()=>({stdout:'queued'})){
 const dir=await mkdtemp(path.join(tmpdir(),'pipeline-edit-relay-')),config={url:'https://hq.example',bridgeKey:'fixture',codexPath:'/fixture/codex',agents:[{id:'contacts',threadId:'fixture-network-chat'}]},file=path.join(dir,'journal.json'),relay=new PromptRelay(config,file,runner);
 await relay.load();t.after(async()=>{await relay.receiptTask?.catch(()=>{});await relay.saveChain?.catch(()=>{});await rm(dir,{recursive:true,force:true});});return {relay,config,file};
}
test('only trusted structured edits are durable; normal chat strips spoofed metadata and capability gating is explicit',()=>{
 const structured=command();assert.equal(isPipelineEditCommand(structured),true);assert.equal(commandLifetime(structured),Infinity);
 const ordinary=commandInput(structured);assert.equal(ordinary.source,undefined);assert.equal(ordinary.pipelineEdit,undefined);assert.equal(commandLifetime(ordinary),3600000);
 assert.equal(commandLifetime({...structured,pipelineEdit:{...structured.pipelineEdit,requestId:'wrong'}}),3600000);
 assert.equal(pipelineEditDeliveryAllowed(structured,null),false);assert.equal(pipelineEditDeliveryAllowed(structured,'wrong'),false);assert.equal(pipelineEditDeliveryAllowed(structured,PIPELINE_EDIT_CAPABILITY),true);assert.equal(pipelineEditDeliveryAllowed(ordinary,null),true);
});
test('relay advertises the structured-edit capability on authenticated queue reads',async t=>{
 const {relay}=await fixture(t);let captured;
 t.mock.method(globalThis,'fetch',async(url,options)=>{captured={url:String(url),options};return Response.json({revision:'fixture',messages:[]});});
 await relay.request('GET',undefined,{queue:'1'});
 assert.equal(captured.options.headers['X-Office-Pipeline-Edits'],PIPELINE_EDIT_CAPABILITY);assert.equal(captured.options.headers.Authorization,'Bearer fixture');assert.match(captured.url,/queue=1/);
});
test('failed online preflight retains an overnight request without invoking Codex',async t=>{
 let calls=0;const {relay}=await fixture(t,async()=>{calls++;});relay.pending.set(id,command());
 relay.request=async method=>{if(method==='GET')throw Error('Synthetic offline');return {ok:true};};
 await assert.rejects(relay.tick(),/Synthetic offline/);assert.equal(calls,0);assert.equal(relay.pending.has(id),true);assert.equal(relay.entries[id],undefined);
 await relay.dispatch(command());assert.equal(calls,0,'direct recovered dispatch has no fresh authenticated queue check');
});
test('successful preflight dispatches a durable request once; journal prevents restart replay',async t=>{
 const calls=[];const runner=async(binary,args)=>{calls.push({binary,args});return {stdout:'queued'};};const {relay,config,file}=await fixture(t,runner);
 relay.request=async method=>method==='GET'?{revision:'fixture',messages:[command()]}:{ok:true};
 await relay.tick();await relay.flushReceipts();assert.equal(calls.length,1);assert.equal(calls[0].args[2],'fixture-network-chat');assert.equal(relay.entries[id].status,'queued');
 await relay.tick();assert.equal(calls.length,1);
 const restored=new PromptRelay(config,file,runner);await restored.load();restored.lastQueueSuccessAt=new Date().toISOString();await restored.dispatch(command());assert.equal(calls.length,1);
});
test('fresh authoritative queue removes a reviewed attempt from local pending cache without dispatching it',async t=>{
 let calls=0;const {relay}=await fixture(t,async()=>{calls++;});relay.pending.set(id,command());
 relay.request=async method=>method==='GET'?{revision:'closed-by-source-receipt',messages:[]}:{ok:true};
 await relay.tick();assert.equal(relay.pending.has(id),false);assert.equal(calls,0);assert.equal(relay.entries[id],undefined);
});
