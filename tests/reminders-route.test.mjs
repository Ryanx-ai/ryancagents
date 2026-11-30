import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {stripTypeScriptTypes} from 'node:module';
import {randomUUID} from 'node:crypto';
import {createViewerToken} from '../lib/access.mjs';

const moduleURL=source=>`data:text/javascript;base64,${Buffer.from(source).toString('base64')}`;
const local=name=>new URL(`../lib/${name}`,import.meta.url).href;
test('reminder routes enforce viewer authentication, origin, bot checks and explicit actions',async t=>{
 const officeKey='reminder-fixture-office-key',personalKey='reminder-fixture-personal-key',origin='https://ryancagents.vercel.app';
 const serverURL=moduleURL(`import {viewerAuthorized} from ${JSON.stringify(local('access.mjs'))};
 export const controls={botStatus:0,botCalls:0};
 export const authorized=req=>viewerAuthorized(req,${JSON.stringify(officeKey)},${JSON.stringify(personalKey)});
 export const sameOrigin=req=>req.headers.get('origin')===new URL(req.url).origin;
 export async function botCheckResponse(){controls.botCalls++;return controls.botStatus?Response.json({error:'Bot check denied'},{status:controls.botStatus}):null;}`);
 const storageURL=moduleURL(`import {newReminderState,atomicReminderUpdate} from ${JSON.stringify(local('reminders.mjs'))};
 export const controls={reads:0,writes:0,state:null,etag:null};
 export async function readRemindersConditional(etag){controls.reads++;return {notModified:!!etag&&etag===controls.etag,etag:controls.etag||'"empty"',state:controls.state||newReminderState()};}
 export const mutateReminderState=fn=>atomicReminderUpdate({read:async()=>controls.state?{value:structuredClone(controls.state),etag:controls.etag}:null,write:async(value)=>{controls.writes++;controls.state=structuredClone(value);controls.etag='"'+value.revision+'"';},isConflict:()=>false},fn);`);
 const errorsURL=moduleURL(`export const storageErrorResponse=error=>Response.json({error:error.message,code:error.code},{status:error.status||503,headers:{'Cache-Control':'private, no-store'}});`);
 const nextURL=moduleURL(`export class NextResponse extends Response{static json(value,options){return Response.json(value,options);}}`);
 const source=stripTypeScriptTypes(await readFile(new URL('../app/api/reminders/route.ts',import.meta.url),'utf8'))
  .replace("from 'next/server'",`from '${nextURL}'`).replace("from '../../../lib/server'",`from '${serverURL}'`).replace("from '../../../lib/storage'",`from '${errorsURL}'`).replace("from '../../../lib/reminder-storage'",`from '${storageURL}'`).replace("from '../../../lib/reminders.mjs'",`from '${local('reminders.mjs')}'`);
 const {GET,POST,PATCH}=await import(moduleURL(source)),{controls:bot}=await import(serverURL),{controls:store}=await import(storageURL);
 const token=createViewerToken(officeKey,personalKey),input={id:randomUUID(),prompt:'Fixture only',dueAt:new Date(Date.now()+3600000).toISOString()};
 const request=(method,body,{bearer=token,site=origin,headers={},raw}={})=>new Request(`${origin}/api/reminders`,{method,headers:{authorization:`Bearer ${bearer}`,origin:site,'content-type':'application/json',...headers},...(method==='GET'?{}:{body:raw??JSON.stringify(body)})});
 await t.test('private reads and writes reject bridge credentials or cross-site requests before storage',async()=>{
  assert.equal((await GET(request('GET',null,{bearer:'machine-bridge-key'}))).status,401);
  assert.equal((await POST(request('POST',input,{bearer:'machine-bridge-key'}))).status,401);
  assert.equal((await POST(request('POST',input,{site:'https://attacker.test'}))).status,401);
  assert.equal(store.reads,0);assert.equal(store.writes,0);assert.equal(bot.botCalls,0);
  bot.botStatus=403;assert.equal((await POST(request('POST',input))).status,403);bot.botStatus=503;assert.equal((await PATCH(request('PATCH',{id:input.id,version:1,action:'cancel'}))).status,503);bot.botStatus=0;assert.equal(store.writes,0);
 });
 await t.test('unknown execution fields and oversized or invalid bodies never create work',async()=>{
  for(const invalid of [{...input,execute:true},{...input,agentId:'manager'},{...input,dueAt:'tomorrow'},null,[]])assert.equal((await POST(request('POST',invalid))).status,400);
  assert.equal((await POST(request('POST',input,{headers:{'content-type':'text/plain'}}))).status,415);
  assert.equal((await POST(request('POST',input,{raw:'x'.repeat(8001)}))).status,413);assert.equal(store.writes,0);
 });
 await t.test('create/list/conditional read/cancel are durable and idempotent',async()=>{
  const created=await POST(request('POST',input));assert.equal(created.status,201);assert.equal(created.headers.get('cache-control'),'private, no-store');
  const retry=await POST(request('POST',input));assert.equal(retry.status,200);assert.equal(store.writes,1);
  const read=await GET(request('GET'));const value=await read.json();assert.equal(value.reminders.length,1);assert.equal(value.reminders[0].agentId,'jenn');
  const unchanged=await GET(request('GET',null,{headers:{'if-none-match':read.headers.get('etag')}}));assert.equal(unchanged.status,304);assert.equal(await unchanged.text(),'');
  assert.equal((await PATCH(request('PATCH',{id:input.id,version:1,action:'run'}))).status,400);
  assert.equal((await PATCH(request('PATCH',{id:input.id,version:1,action:'cancel'}))).status,200);assert.equal(store.writes,2);
  assert.equal((await PATCH(request('PATCH',{id:input.id,version:1,action:'cancel'}))).status,200);assert.equal(store.writes,2);assert.ok(store.state.reminders[0].cancelledAt);
 });
});
