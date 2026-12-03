import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {stripTypeScriptTypes} from 'node:module';
import {newOfficeState} from '../lib/office-store.mjs';
import {IMAGE_BRIDGE_CAPABILITY,imageBridgeReady} from '../lib/image-attachments.mjs';
import {validateSnapshot} from '../lib/telemetry.mjs';
import {queuePipelineEdit,savePipelineEditReceipt} from '../lib/pipeline-edits.mjs';
import {PIPELINE_EDIT_CAPABILITY} from '../lib/pipeline-edit-command.mjs';
const data=source=>`data:text/javascript;base64,${Buffer.from(source).toString('base64')}`;
async function route(t,state,snapshot){
 const key=`__imageRoute_${crypto.randomUUID().replaceAll('-','')}`,context={state,snapshot,enqueued:[]};globalThis[key]=context;t.after(()=>delete globalThis[key]);
 const next=data('export class NextResponse extends Response {static json(value,options){return new NextResponse(JSON.stringify(value),options);}}');
 const server=data("export const authorized=async req=>req.headers.get('X-Viewer')==='yes';export const bridgeAuthorized=req=>req.headers.get('Authorization')==='Bearer fixture';export const sameOrigin=req=>req.headers.get('Origin')==='https://office.test';export const botCheckResponse=async()=>null;");
 const storage=data(`const c=globalThis[${JSON.stringify(key)}];export const readJSON=async()=>c.snapshot;export const readOfficeStateConditional=async()=>({state:c.state,etag:'"fixture"',notModified:false});export const enqueueOfficeMessage=async message=>{c.enqueued.push(message);return {message,created:true};};export const recordOfficeReceipt=async()=>{};export const storageErrorResponse=error=>new Response(JSON.stringify({error:error.message,code:error.code}),{status:error.status||503});`);
 let source=stripTypeScriptTypes(await readFile(new URL('../app/api/messages/route.ts',import.meta.url),'utf8'));
 source=source.replace("'next/server'",JSON.stringify(next)).replace("'../../../lib/server'",JSON.stringify(server)).replace("'../../../lib/storage'",JSON.stringify(storage));
 for(const name of ['game-state','office-store','completions','image-attachments','pipeline-edit-command','pipeline-edits'])source=source.replace(`'../../../lib/${name}.mjs'`,JSON.stringify(new URL(`../lib/${name}.mjs`,import.meta.url).href));
 return {...await import(data(source)),context};
}
const id=()=>new Date().toISOString().slice(0,10).replaceAll('-','')+'-aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
const descriptor=messageId=>({id:'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb',messageId,sha256:'a'.repeat(64),contentType:'image/png',size:42,width:1,height:1});
const now=()=>new Date().toISOString();

test('real message route rejects missing/stale image capability before enqueue, preserves text and allows updated bridge',async t=>{
 const image={id:id(),agentId:'designer',prompt:'Read reference',attachments:[descriptor(id())]};
 for(const snapshot of [{observedAt:now()},{observedAt:new Date(Date.now()-151000).toISOString(),capabilities:{imageAttachments:1}},{observedAt:now(),capabilities:{imageAttachments:'1'}}]){
  const r=await route(t,newOfficeState(),snapshot),response=await r.POST(new Request('https://office.test/api/messages',{method:'POST',headers:{'X-Viewer':'yes',Origin:'https://office.test','Content-Type':'application/json'},body:JSON.stringify(image)}));
  assert.equal(response.status,503);assert.equal((await response.json()).code,'IMAGE_BRIDGE_REQUIRED');assert.equal(r.context.enqueued.length,0);
 }
 const r=await route(t,newOfficeState(),{observedAt:now(),capabilities:{imageAttachments:1}}),response=await r.POST(new Request('https://office.test/api/messages',{method:'POST',headers:{'X-Viewer':'yes',Origin:'https://office.test','Content-Type':'application/json'},body:JSON.stringify(image)}));
 assert.equal(response.status,201);assert.deepEqual(r.context.enqueued[0].attachments,image.attachments);
});

test('old bridge gets text only on queue, recovery and ordinary reads; capable bridge receives original images',async t=>{
 const image={id:id(),agentId:'designer',prompt:'Read reference',status:'pending',createdAt:now(),attachments:[descriptor(id())]},text={...image,id:'text',prompt:'Text only'};delete text.attachments;
 const r=await route(t,newOfficeState([text,image]),null);
 for(const query of ['?queue=1','?queue=1&recover=1','']){
  const old=await r.GET(new Request(`https://office.test/api/messages${query}`,{headers:{Authorization:'Bearer fixture'}}));assert.deepEqual((await old.json()).messages.map(item=>item.id),['text']);
  const capable=await r.GET(new Request(`https://office.test/api/messages${query}`,{headers:{Authorization:'Bearer fixture','X-Office-Capabilities':IMAGE_BRIDGE_CAPABILITY}}));assert.deepEqual((await capable.json()).messages.map(item=>item.id),['text',image.id]);
 }
 assert.equal(r.context.state.messages[1].status,'pending','withheld commands remain queued, never failed or downgraded');
});

test('snapshot validation preserves explicit supported image capability without inferring it from presence',()=>{
 const fixture={version:1,observedAt:now(),agents:['scheduler','outreach','contacts'].map(id=>({id,status:'idle',activity:'Ready for the next task',updatedAt:null})),events:[]};
 assert.equal(imageBridgeReady(validateSnapshot(fixture)),false);
 assert.equal(imageBridgeReady(validateSnapshot({...fixture,capabilities:{imageAttachments:1}})),true);
 assert.equal(imageBridgeReady(validateSnapshot({...fixture,capabilities:{imageAttachments:2}})),false);
});

test('message route capability-gates durable edits, exposes sanitized status and withholds terminal reviewed commands',async t=>{
 const state=newOfficeState(),input={requestId:id(),kind:'add_company',company:'Synthetic Only',stage:'Scheduled'};
 queuePipelineEdit(state,input,null);const r=await route(t,state,null);
 for(const query of ['?queue=1','?queue=1&recover=1','']){
  const old=await r.GET(new Request('https://office.test/api/messages'+query,{headers:{Authorization:'Bearer fixture'}}));assert.equal((await old.json()).messages.length,0);
  const capable=await r.GET(new Request('https://office.test/api/messages'+query,{headers:{Authorization:'Bearer fixture','X-Office-Pipeline-Edits':PIPELINE_EDIT_CAPABILITY}}));assert.equal((await capable.json()).messages.length,1);
 }
 const viewer=await r.GET(new Request('https://office.test/api/messages',{headers:{'X-Viewer':'yes'}}));const payload=await viewer.json();
 assert.equal(payload.pipelineEdits[0].status,'queued');assert.equal(payload.pipelineEdits[0].retryAllowed,false);assert.equal(payload.pipelineEdits[0].prompt,undefined);assert.equal(payload.pipelineEdits[0].inputDigest,undefined);
 savePipelineEditReceipt(state,{requestId:input.requestId,status:'needs_review',reason:'Identity needs a fresh user choice.'},null);
 const closed=await r.GET(new Request('https://office.test/api/messages?queue=1',{headers:{Authorization:'Bearer fixture','X-Office-Pipeline-Edits':PIPELINE_EDIT_CAPABILITY}}));assert.equal((await closed.json()).messages.length,0);
});
