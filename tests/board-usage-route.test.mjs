import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {stripTypeScriptTypes} from 'node:module';
import {randomUUID} from 'node:crypto';
const url=source=>`data:text/javascript;base64,${Buffer.from(source).toString('base64')}`;
const board=new URL('../lib/board.mjs',import.meta.url).href,usage=new URL('../lib/board-usage.mjs',import.meta.url).href,store=new URL('../lib/office-store.mjs',import.meta.url).href;
const receipt=now=>({schemaVersion:1,mode:'low_usage',status:'partial',appliedAt:new Date(now-60000).toISOString(),verifiedAt:new Date(now).toISOString(),expiresAt:null,restoresAt:null,restorePolicy:'manual',cadenceMinutes:{outreach:45,calendar:15},exceptions:['calendar_unchanged']});

test('usage PUT requires bridge authority, bounded normalized JSON, and preserves state on invalid or stale writes',async()=>{
 const next=url('export class NextResponse extends Response{static json(value,options){return Response.json(value,options);}}'),server=url("export const bridgeAuthorized=req=>req.headers.get('authorization')==='Bearer bridge-fixture';export const authorized=req=>req.headers.get('authorization')==='Bearer viewer-fixture';export const sameOrigin=req=>req.headers.get('origin')===new URL(req.url).origin;export const botCheckResponse=async()=>null;"),errors=url('export const storageErrorResponse=e=>Response.json({error:e.message,code:e.code},{status:e.status||503});');
 const storage=url(`import {newBoardState,checkedBoardState} from '${board}';export const controls={state:newBoardState(),writes:0};export async function mutateBoardState(fn){const state=structuredClone(controls.state),result=fn(state);checkedBoardState(state);if(result.changed!==false){controls.state=state;controls.writes++;}return result.value;}export async function readBoardConditional(){return {notModified:false,etag:'"fixture"',state:controls.state};}`);
 const source=stripTypeScriptTypes(await readFile(new URL('../app/api/board/usage/route.ts',import.meta.url),'utf8')).replace("from 'next/server'",`from '${next}'`).replace("from '../../../../lib/server'",`from '${server}'`).replace("from '../../../../lib/storage'",`from '${errors}'`).replace("from '../../../../lib/board-storage'",`from '${storage}'`).replace("from '../../../../lib/board-usage.mjs'",`from '${usage}'`);
 const {PUT}=await import(url(source)),{controls}=await import(storage),now=Date.now(),input=receipt(now);
 const req=(value,token='bridge-fixture',contentType='application/json')=>new Request('https://fixture.example/api/board/usage',{method:'PUT',headers:{authorization:`Bearer ${token}`,'Content-Type':contentType},body:typeof value==='string'?value:JSON.stringify(value)});
 assert.equal((await PUT(req(input,'viewer-fixture'))).status,401);assert.equal((await PUT(req(input,''))).status,401);assert.equal(controls.writes,0);
 assert.equal((await PUT(req(input,'bridge-fixture','text/plain'))).status,415);assert.equal((await PUT(req('x'.repeat(8001)))).status,413);assert.equal((await PUT(req({...input,sources:[{private:'data'}]}))).status,400);assert.equal((await PUT(req({...input,status:'unverified'}))).status,400);assert.equal(controls.writes,0);
 assert.equal((await PUT(req(input))).status,200);assert.equal((await PUT(req(input))).status,200);assert.equal(controls.writes,1);
 assert.equal((await PUT(req({...input,verifiedAt:new Date(now-1).toISOString()}))).status,409);assert.equal(controls.writes,1);
 const main=stripTypeScriptTypes(await readFile(new URL('../app/api/board/route.ts',import.meta.url),'utf8')).replace("from 'next/server'",`from '${next}'`).replace("from '../../../lib/server'",`from '${server}'`).replace("from '../../../lib/storage'",`from '${errors}'`).replace("from '../../../lib/board-storage'",`from '${storage}'`).replace("from '../../../lib/board.mjs'",`from '${board}'`);
 const {GET,PATCH}=await import(url(main)),{createBoardNote,singaporeDay}=await import(board),day=singaporeDay(now),note=createBoardNote(controls.state,{id:randomUUID(),date:day,title:'Legacy note',body:'',color:'yellow'},now).value.note;
 const request=options=>new Request(`https://fixture.example/api/board?day=${day}`,{...options,headers:{authorization:'Bearer viewer-fixture',origin:'https://fixture.example','content-type':'application/json'}});
 const legacy=await GET(request()),body=await legacy.json();assert.equal(body.usage.status,'partial');assert.equal(body.usage.expired,false);assert.ok(body.notes.every(note=>typeof note.date==='string'));assert.equal(body.followups,undefined);
 const edit=await PATCH(request({method:'PATCH',body:JSON.stringify({id:note.id,version:note.version,patch:{done:true}})}));assert.equal(edit.status,200);assert.deepEqual(Object.keys(await edit.json()),['note']);assert.deepEqual(controls.state.usage,input);
});

test('board validators expire within the same minute without extra Blob reads and reject old validator formats',async()=>{
 const now=Date.parse('2026-12-01T02:00:00Z'),day='2026-12-01';
 const sdk=url(`export const controls={state:null,etag:'"fixture-usage"',calls:[]};export class BlobPreconditionFailedError extends Error{};export async function put(){throw Error('Unexpected mutation');}export async function get(path,options){controls.calls.push(options);if(options.ifNoneMatch===controls.etag)return {statusCode:304,blob:{etag:controls.etag},get stream(){throw Error('304 body must not be consumed');}};return {statusCode:200,blob:{etag:controls.etag},stream:new Response(JSON.stringify(controls.state)).body};}`);
 const source=stripTypeScriptTypes(await readFile(new URL('../lib/board-storage.ts',import.meta.url),'utf8')).replace("from '@vercel/blob'",`from '${sdk}'`).replace("from './board.mjs'",`from '${board}'`).replace("from './office-store.mjs'",`from '${store}'`);
 const {readBoardConditional}=await import(url(source)),{controls}=await import(sdk),{newBoardState,boardView}=await import(board),{ingestBoardUsage}=await import(usage);
 const state=newBoardState();state.followups={notes:[],flags:{},source:{observedAt:new Date(now-30*60000).toISOString(),fingerprint:'a'.repeat(64)}};ingestBoardUsage(state,{...receipt(now),expiresAt:new Date(now+30000).toISOString()},now);controls.state=state;
 const first=await readBoardConditional(undefined,day,now);assert.equal(first.notModified,false);assert.equal(boardView(first.state,day,now).followups.status,'current');assert.equal(controls.calls.length,1);
 const unchanged=await readBoardConditional(first.etag,day,now+10000);assert.equal(unchanged.notModified,true);assert.equal(controls.calls.length,2);assert.equal(controls.calls[1].ifNoneMatch,controls.etag);
 const expired=await readBoardConditional(first.etag,day,now+30000);assert.equal(expired.notModified,false);assert.equal(controls.calls.length,3);assert.equal(controls.calls[2].ifNoneMatch,undefined);assert.equal(boardView(expired.state,day,now+30000).usage.expired,true);assert.equal(boardView(expired.state,day,now+30000).followups.status,'stale');assert.notEqual(first.etag,expired.etag);
 assert.equal((await readBoardConditional(expired.etag,day,now+40000)).notModified,true);
 const legacy=`"board.${Buffer.from(controls.etag).toString('base64url')}.${day}.${Math.floor(now/60000)}"`;assert.equal((await readBoardConditional(legacy,day,now+40000)).notModified,false);assert.equal(controls.calls.at(-1).ifNoneMatch,undefined);
 assert.equal((await readBoardConditional(expired.etag,day,now+60000)).notModified,false);assert.equal(controls.calls.length,6);
});
