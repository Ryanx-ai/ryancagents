import test from 'node:test';import assert from 'node:assert/strict';import {readFile} from 'node:fs/promises';import {stripTypeScriptTypes} from 'node:module';import {createViewerToken} from '../lib/access.mjs';
const moduleURL=s=>'data:text/javascript;base64,'+Buffer.from(s).toString('base64');
test('opportunity route separates bridge publication from same-origin bot-checked viewer tags',async()=>{
 const server=moduleURL(`import {viewerAuthorized,matchesSecret} from '${new URL('../lib/access.mjs',import.meta.url)}';export const controls={bot:0};export const authorized=r=>viewerAuthorized(r,'viewer','personal');export const bridgeAuthorized=r=>matchesSecret(r.headers.get('authorization')?.replace(/^Bearer /,''),'bridge');export const sameOrigin=r=>r.headers.get('origin')==='https://hq.example';export const botCheckResponse=async()=>controls.bot?Response.json({error:'Bot check failed'},{status:403}):null;`),{controls}=await import(server);
 const store=moduleURL(`export const writes={count:0};export async function mutateBoardState(){writes.count++;return {ok:true};}`),{writes}=await import(store);
 let src=stripTypeScriptTypes(await readFile(new URL('../app/api/board/opportunities/route.ts',import.meta.url),'utf8'));
 const mappings={'next/server':moduleURL('export const NextResponse=Response;'),'../../../../lib/server':server,'../../../../lib/board-storage':store,'../../../../lib/storage':moduleURL('export const storageErrorResponse=()=>Response.json({error:"failed"},{status:500});'),'../../../../lib/board-opportunities.mjs':new URL('../lib/board-opportunities.mjs',import.meta.url).href};for(const [from,to] of Object.entries(mappings))src=src.replace(`from '${from}'`,`from '${to}'`);
 const {PUT,PATCH}=await import(moduleURL(src)),viewer=createViewerToken('viewer','personal');const input={id:'opp_'+'a'.repeat(40),version:1,tag:'star',value:true};
 const req=(body=input,bearer=viewer,origin='https://hq.example')=>new Request('https://hq.example/api/board/opportunities',{method:'POST',headers:{authorization:'Bearer '+bearer,origin,'content-type':'application/json'},body:JSON.stringify(body)});
 assert.equal((await PUT(req())).status,401);assert.equal((await PATCH(req(input,'bridge'))).status,401);assert.equal((await PATCH(req(input,viewer,'https://evil.example'))).status,401);
 controls.bot=1;assert.equal((await PATCH(req())).status,403);controls.bot=0;
 assert.equal((await PATCH(req({...input,command:'send'}))).status,400);assert.equal((await PATCH(req({...input,value:'x'.repeat(3000)}))).status,400);assert.equal(writes.count,0);
 assert.equal((await PATCH(req())).status,200);assert.equal(writes.count,1);
});
