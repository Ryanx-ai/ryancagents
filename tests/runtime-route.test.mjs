import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {stripTypeScriptTypes} from 'node:module';
import {createViewerToken} from '../lib/access.mjs';
import {issueRuntimeTicket,runtimeReceipt,verifyRuntimeTicket} from '../lib/runtime-control.mjs';

const moduleURL=source=>`data:text/javascript;base64,${Buffer.from(source).toString('base64')}`;
const origin='https://ryancagents.vercel.app',key='fixture-bridge-key',installation='fixture-installation-123';

test('Runtime route keeps the authenticated browser and pinned installation boundary',async t=>{
 const names=['OFFICE_ACCESS_KEY','OFFICE_PERSONAL_KEY','OFFICE_BRIDGE_KEY','OFFICE_STUDIO_INSTALLATION_ID','NODE_ENV'];
 const previous=Object.fromEntries(names.map(name=>[name,process.env[name]]));
 Object.assign(process.env,{OFFICE_ACCESS_KEY:'fixture-viewer-key',OFFICE_PERSONAL_KEY:'fixture-personal-key',OFFICE_BRIDGE_KEY:key,OFFICE_STUDIO_INSTALLATION_ID:installation,NODE_ENV:'production'});
 t.after(()=>{for(const name of names){if(previous[name]===undefined)delete process.env[name];else process.env[name]=previous[name];}});
 // Execute the actual route body with Web Response instead of Next's wrapper.
 // Use real viewer-token validation; only the framework/BotID boundary is faked.
 const serverURL=moduleURL(`
  import {viewerAuthorized} from ${JSON.stringify(new URL('../lib/access.mjs',import.meta.url).href)};
  export const controls={botStatus:0,botCalls:0};
  export function authorized(req){return viewerAuthorized(req,process.env.OFFICE_ACCESS_KEY,process.env.OFFICE_PERSONAL_KEY);}
  export function sameOrigin(req){return req.headers.get('origin')===new URL(req.url).origin;}
  export async function botCheckResponse(){controls.botCalls++;return controls.botStatus?Response.json({error:'Browser verification failed'},{status:controls.botStatus}):null;}
 `);
 const {controls}=await import(serverURL);
 const nextURL=moduleURL('export const NextResponse={json:(value,options)=>Response.json(value,options)};');
 const source=stripTypeScriptTypes(await readFile(new URL('../app/api/runtime/route.ts',import.meta.url),'utf8'))
  .replace("from 'next/server'",`from '${nextURL}'`)
  .replace("from '../../../lib/server'",`from '${serverURL}'`)
  .replace("from '../../../lib/runtime-control.mjs'",`from '${new URL('../lib/runtime-control.mjs',import.meta.url).href}'`)
  .replace("from '../../../lib/studio-launch.mjs'",`from '${new URL('../lib/studio-launch.mjs',import.meta.url).href}'`);
 const {POST}=await import(moduleURL(source));
 const viewer=createViewerToken(process.env.OFFICE_ACCESS_KEY,process.env.OFFICE_PERSONAL_KEY);
 function request(body,{site=origin,requestOrigin=site,bearer=viewer,extra={},raw}={}){
  return new Request(`${site}/api/studio`,{method:'POST',headers:{origin:requestOrigin,authorization:`Bearer ${bearer}`,'content-type':'application/json',...extra},body:raw??JSON.stringify(body)});
 }


 assert.equal((await POST(request({action:'ticket',mode:'on'},{bearer:key}))).status,401);
 assert.equal((await POST(request({action:'ticket',mode:'on'},{requestOrigin:'https://attacker.test'}))).status,403);
 controls.botStatus=403;assert.equal((await POST(request({action:'ticket',mode:'on'}))).status,403);controls.botStatus=0;
 for(const body of [{action:'shell'},{action:'ticket',mode:'shell'},{action:'ticket',mode:'on',command:'anything'}])assert.equal((await POST(request(body))).status,400);
 assert.equal((await POST(request({}, {raw:'x'.repeat(9000)}))).status,413);
 const r=await POST(request({action:'ticket',mode:'on'}));assert.equal(r.status,200);const {ticket}=await r.json();assert.ok(verifyRuntimeTicket(ticket,key,origin,installation));
 const receipt=runtimeReceipt(ticket,key,{savedMode:'on',appliedMode:'off'});const v=await POST(request({action:'verify',ticket,receipt}));assert.equal(v.status,200);assert.equal((await v.json()).appliedMode,'off');
 process.env.OFFICE_STUDIO_INSTALLATION_ID='changed-installation';assert.equal((await POST(request({action:'verify',ticket,receipt}))).status,403);
});
