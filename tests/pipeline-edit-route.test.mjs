import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {stripTypeScriptTypes} from 'node:module';
import {createViewerToken} from '../lib/access.mjs';
import {CONTACT_MAP_ID} from '../lib/pipeline-edits.mjs';

const endpoint='https://hq.example/api/board/pipeline/edits';
const dataURL=s=>'data:text/javascript;base64,'+Buffer.from(s).toString('base64');
const id='20261203-aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const secondId='20261203-bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const viewer=createViewerToken('viewer','personal');
let serial=0;
async function harness(){
 const stores=dataURL(`
  import {newOfficeState} from '${new URL('../lib/office-store.mjs',import.meta.url)}';
  export const controls={serial:${++serial},office:newOfficeState(),board:{pipeline:null},officeReads:0,boardReads:0,writes:0,botChecks:0,denyBot:false};
  export async function getOfficeState(){controls.officeReads++;return structuredClone(controls.office);}
  export async function readBoardConditional(){controls.boardReads++;return {state:structuredClone(controls.board)};}
  export async function mutateOfficeState(fn){const state=structuredClone(controls.office),result=fn(state);if(result.changed!==false){controls.office=state;controls.writes++;}return result.value;}
  export const storageErrorResponse=(e,fallback)=>Response.json({error:e.message||fallback,code:e.code},{status:e.status||503,headers:{'Cache-Control':'private, no-store'}});
 `);
 const security=dataURL(`
  import {verifyViewerToken} from '${new URL('../lib/access.mjs',import.meta.url)}';
  import {controls} from '${stores}';
  export const authorized=r=>verifyViewerToken((r.headers.get('authorization')||'').replace(/^Bearer /,''),'viewer','personal');
  export const bridgeAuthorized=r=>r.headers.get('authorization')==='Bearer bridge';
  export const sameOrigin=r=>r.headers.get('origin')===new URL(r.url).origin;
  export async function botCheckResponse(){controls.botChecks++;return controls.denyBot?Response.json({error:'Bot denied'},{status:403}):null;}
 `);
 let source=stripTypeScriptTypes(await readFile(new URL('../app/api/board/pipeline/edits/route.ts',import.meta.url),'utf8'));
 for(const [from,to] of Object.entries({'next/server':dataURL('export const NextResponse=Response;'),'../../../../../lib/server':security,'../../../../../lib/storage':stores,'../../../../../lib/board-storage':stores,'../../../../../lib/pipeline-edits.mjs':new URL('../lib/pipeline-edits.mjs',import.meta.url).href})){
  assert.ok(source.includes(`from '${from}'`));source=source.replace(`from '${from}'`,`from '${to}'`);
 }
 return {...await import(dataURL(source)),...await import(stores)};
}
function request(payload,method='POST',token=viewer,headers={},query=''){
 return new Request(endpoint+query,{method,headers:{...(token?{authorization:'Bearer '+token}:{}),origin:'https://hq.example','content-type':'application/json',...headers},...(payload===undefined?{}:{body:JSON.stringify(payload)})});
}
const company=()=>({requestId:id,kind:'add_company',company:'Synthetic Company',contact:'Test Person',email:'fixture@example.com',website:'https://example.com',stage:'Scheduled'});

test('edit route enforces viewer creation versus bridge receipts before reads, body or bot processing',async()=>{
 const {GET,POST,PATCH,controls}=await harness();
 for(const [method,handler,token,headers] of [['POST',POST,null,{}],['POST',POST,'bridge',{}],['POST',POST,viewer,{origin:'https://other.example'}],['PATCH',PATCH,viewer,{}],['PATCH',PATCH,null,{}],['GET',GET,null,{}]]){
  const req=request(undefined,method,token,headers);Object.defineProperty(req,'body',{get(){throw Error('Unauthorized body read');}});
  assert.equal((await handler(req)).status,401);
 }
 assert.equal(controls.botChecks,0);assert.equal(controls.officeReads,0);assert.equal(controls.boardReads,0);assert.equal(controls.writes,0);
 controls.denyBot=true;assert.equal((await POST(request(company()))).status,403);assert.equal(controls.boardReads,0);assert.equal(controls.writes,0);
});

test('invalid or oversized structured requests never enter storage',async()=>{
 const {POST,controls}=await harness();
 for(const [payload,headers,status] of [[company(),{'content-type':'text/plain'},415],[company(),{'content-length':'8193'},413],[{...company(),company:'x'.repeat(9000)},{},413],[{...company(),stage:'Send email'},{},400],[{...company(),amount:100},{},400],[{...company(),requestId:'not-an-id'},{},400],[{...company(),website:'javascript:alert(1)'},{},400]])assert.equal((await POST(request(payload,'POST',viewer,headers))).status,status);
 const malformed=new Request(endpoint,{method:'POST',headers:{authorization:'Bearer '+viewer,origin:'https://hq.example','content-type':'application/json'},body:'{'});
 assert.equal((await POST(malformed)).status,400);assert.equal(controls.boardReads,0);assert.equal(controls.writes,0);
});

test('offline add requests are durable and idempotent, with sanitized viewer readback',async()=>{
 const {POST,GET,controls}=await harness();
 const first=await POST(request(company()));assert.equal(first.status,201);assert.equal(first.headers.get('cache-control'),'private, no-store');
 const created=await first.json();assert.equal(created.edit.status,'queued');assert.equal(created.edit.company,'Synthetic Company');
 assert.equal(controls.office.messages.length,1);assert.equal(controls.office.messages[0].source,'pipeline-edit');assert.equal(controls.office.messages[0].agentId,'contacts');assert.equal(controls.office.messages[0].status,'pending');
 assert.equal((await POST(request(company()))).status,200);assert.equal(controls.writes,1);
 assert.equal((await POST(request({...company(),stage:'Invoice'}))).status,409);assert.equal(controls.writes,1);
 const shown=await (await GET(request(undefined,'GET',viewer,{},'?requestId='+id))).json();assert.equal(shown.edit.status,'queued');assert.equal(shown.operation,undefined);assert.equal(shown.edit.input,undefined);assert.equal(shown.edit.account,undefined);
 const trusted=await (await GET(request(undefined,'GET','bridge',{},'?requestId='+id))).json();assert.equal(trusted.operation.input.requestId,id);assert.equal(trusted.operation.account.company,'Synthetic Company');
 controls.office.messages[0].status='replied';assert.equal((await (await GET(request(undefined,'GET',viewer,{},'?requestId='+id))).json()).edit.status,'needs_review','a chat reply is not applied source proof');
 assert.equal((await GET(request(undefined,'GET',viewer,{},'?requestId='+secondId))).status,404);
});

test('stage requests require the shown source version and applied receipts require exact published evidence',async()=>{
 const {POST,PATCH,controls}=await harness(),checked=new Date(Date.now()-10000).toISOString();
 const row={id:'fixture-company',company:'Fixture Company',contact:null,email:null,stage:'Proposal',sourceCheckedAt:checked,sources:[]};
 controls.board.pipeline={revision:'a'.repeat(64),snapshot:{records:[row]}};
 const change={requestId:id,kind:'stage',recordId:row.id,expectedStage:'Proposal',expectedSourceCheckedAt:checked,stage:'Negotiation'};
 assert.equal((await POST(request({...change,expectedStage:'Scheduled'}))).status,409);assert.equal(controls.writes,0);
 assert.equal((await POST(request(change))).status,201);assert.equal((await POST(request({...change,requestId:secondId}))).status,409);
 const at=new Date().toISOString(),url=`https://docs.google.com/spreadsheets/d/${CONTACT_MAP_ID}/edit?gid=1702`;
 const applied={requestId:id,status:'applied',reason:'Synthetic readback verified',recordId:row.id,sourceUrl:url,sourceCheckedAt:at,publishedRevision:'b'.repeat(64)};
 assert.equal((await PATCH(request(applied,'PATCH','bridge'))).status,409);assert.equal(controls.office.pipelineEdits[id].receipt,null);
 controls.board.pipeline.revision=applied.publishedRevision;row.stage='Negotiation';row.sourceCheckedAt=at;row.sources=[{kind:'sheet',ref:`hq-pipeline-edit:${id}`,url,checkedAt:at}];
 const result=await PATCH(request(applied,'PATCH','bridge'));assert.equal(result.status,200);assert.equal((await result.json()).edit.status,'applied');
 const writes=controls.writes;assert.equal((await PATCH(request(applied,'PATCH','bridge'))).status,200);assert.equal(controls.writes,writes);
 assert.equal((await PATCH(request({requestId:id,status:'needs_review',reason:'Cannot erase applied proof'},'PATCH','bridge'))).status,409);
});
