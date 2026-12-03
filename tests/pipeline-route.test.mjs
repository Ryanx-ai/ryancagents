import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {stripTypeScriptTypes} from 'node:module';
import {createViewerToken} from '../lib/access.mjs';
import {PIPELINE_BYTES} from '../lib/pipeline.mjs';

const moduleURL=source=>'data:text/javascript;base64,'+Buffer.from(source).toString('base64');
const endpoint='https://hq.example/api/board/pipeline';
const iso=value=>new Date(value).toISOString();
let harnessId=0;

async function harness(){
 const server=moduleURL(`
  import {verifyViewerToken} from '${new URL('../lib/access.mjs',import.meta.url)}';
  export const security={botCalls:0,blocked:false};
  export const bridgeAuthorized=r=>r.headers.get('authorization')==='Bearer bridge';
  export const authorized=r=>verifyViewerToken((r.headers.get('authorization')||'').replace(/^Bearer /,''),'viewer','personal');
  export const sameOrigin=r=>r.headers.get('origin')===new URL(r.url).origin;
  export async function botCheckResponse(){security.botCalls++;return security.blocked?Response.json({error:'Browser verification failed'},{status:403,headers:{'Cache-Control':'private, no-store'}}):null;}
 `);
 const store=moduleURL(`
  // Isolated in-memory storage for harness ${++harnessId}; never opens private storage.
  import {newBoardState} from '${new URL('../lib/board.mjs',import.meta.url)}';
  export const saved={state:newBoardState(),reads:0,mutations:0,writes:0};
  export async function mutateBoardState(fn){
   saved.mutations++;
   const candidate=structuredClone(saved.state),result=fn(candidate);
   if(result.changed!==false){candidate.revision='test-revision-'+(++saved.writes);saved.state=candidate;}
   return result.value;
  }
  export async function readBoardConditional(){saved.reads++;return {state:structuredClone(saved.state)};}
 `);
 let source=stripTypeScriptTypes(await readFile(new URL('../app/api/board/pipeline/route.ts',import.meta.url),'utf8'));
 const mappings={
  'next/server':moduleURL('export const NextResponse=Response;'),
  '../../../../lib/server':server,
  '../../../../lib/board-storage':store,
  '../../../../lib/storage':moduleURL("export const storageErrorResponse=e=>Response.json({error:e.message},{status:e.status||500,headers:{'Cache-Control':'private, no-store'}});"),
  '../../../../lib/pipeline.mjs':new URL('../lib/pipeline.mjs',import.meta.url).href,
 };
 for(const [from,to] of Object.entries(mappings)){
  assert.ok(source.includes(`from '${from}'`),`Mocked dependency ${from} is present`);
  source=source.replace(`from '${from}'`,`from '${to}'`);
 }
 return {...await import(moduleURL(source)),...await import(store),...await import(server)};
}

function request(payload,method='PUT',token='bridge',extraHeaders={}){
 return new Request(endpoint,{
  method,
  headers:{...(token?{authorization:'Bearer '+token}:{}),'content-type':'application/json',...extraHeaders},
  ...(payload===undefined?{}:{body:JSON.stringify(payload)}),
 });
}

function record(id,checkedAt){
 return {
  id,company:'Synthetic Company',contact:'Test Contact',email:null,stage:'Quotation review',
  quote:{status:'sent',reference:'TEST-QUOTE',sentAt:'2026-12-01',followUpAt:null,tcv:1000,customerPayable:500,currency:'SGD'},
  invoice:{status:'unknown',reference:null,dueAt:null,outstanding:null,currency:null},
  nextAction:{text:'Review source quotation',owner:'Ryan',dueAt:null},
  details:'Synthetic route fixture only.',sourceCheckedAt:checkedAt,
  sources:[{kind:'file',label:'Synthetic quote',ref:'fixtures/test-quote.pdf',url:null,checkedAt}],
 };
}

function snapshot(base=Date.now()-600000){
 const at=iso(base);
 return {schemaVersion:1,generatedAt:at,sourceCheckedAt:at,sourceStatus:'current',limitations:[],records:[record('test-pipeline-one',at)]};
}

test('Pipeline GET, PUT and POST deny anonymous and viewer tokens before storage or body reads',async()=>{
 const {GET,PUT,POST,PATCH,saved}=await harness();
 assert.equal(typeof PATCH,'function','Browser mutation is limited to presentation visibility');
 for(const token of [null,'wrong',createViewerToken('viewer','personal')]){
  for(const [method,handler] of [['GET',GET],['PUT',PUT],['POST',POST]]){
   const req=request(undefined,method,token);
   Object.defineProperty(req,'body',{get(){throw Error('Unauthorized body was read');}});
   const response=await handler(req);
   assert.equal(response.status,401);
   assert.equal(response.headers.get('cache-control'),'private, no-store');
  }
 }
 assert.equal(saved.reads,0);
 assert.equal(saved.mutations,0);
 assert.equal(saved.writes,0);
 const read=await GET(request(undefined,'GET'));
 assert.equal(read.status,200);
 assert.equal(read.headers.get('cache-control'),'private, no-store');
 assert.deepEqual(await read.json(),{ok:true,pipeline:null,boardRevision:saved.state.revision});
 assert.equal(saved.reads,1);
});

test('Pipeline rejects malformed, oversized and unsupported input before entering storage',async()=>{
 const {PUT,POST,saved}=await harness();
 const good=snapshot();
 const cases=[
  [PUT,request(good,'PUT','bridge',{'content-type':'text/plain'}),415],
  [PUT,request(good,'PUT','bridge',{'content-length':String(PIPELINE_BYTES+1)}),413],
  [PUT,request({padding:'x'.repeat(PIPELINE_BYTES)}),413],
  [PUT,new Request(endpoint,{method:'PUT',headers:{authorization:'Bearer bridge','content-type':'application/json'},body:'{broken'}),400],
  [PUT,request(undefined),400],
  [PUT,request({...good,command:'send'}),400],
  [PUT,request({...good,records:[{...good.records[0],quote:{...good.records[0].quote,tcv:'1000'}}]}),400],
  [PUT,request({...good,records:[{...good.records[0],sources:[{...good.records[0].sources[0],url:'javascript:alert(1)'}]}]}),400],
  [POST,request({attemptedAt:good.generatedAt,error:'Source unavailable'},'POST','bridge',{'content-length':'2049'}),413],
  [POST,request({attemptedAt:good.generatedAt,error:'x'.repeat(2048)},'POST'),413],
  [POST,request({checkedAt:good.generatedAt,error:'Source unavailable'},'POST'),400],
  [POST,request({attemptedAt:good.generatedAt,error:'Source unavailable',records:[]},'POST'),400],
 ];
 for(const [handler,req,status] of cases){
  const response=await handler(req);
  assert.equal(response.status,status);
  assert.equal(response.headers.get('cache-control'),'private, no-store');
 }
 assert.equal(saved.mutations,0);
 assert.equal(saved.writes,0);
 assert.equal(saved.reads,0);
});

test('Pipeline publication, retries and error health retain source-backed facts and recover only from newer input',async()=>{
 const {GET,PUT,POST,saved}=await harness();
 const base=Date.now()-600000,first=snapshot(base);
 const publication=await PUT(request(first));
 assert.equal(publication.status,200);
 assert.equal(publication.headers.get('cache-control'),'private, no-store');
 const receipt=await publication.json();
 assert.equal(receipt.changed,true);
 assert.equal(receipt.records,1);
 const initial=await (await GET(request(undefined,'GET'))).json();
 assert.deepEqual(initial.pipeline.records,first.records);
 assert.equal(initial.pipeline.records[0].invoice.status,'unknown');
 assert.equal(initial.pipeline.records[0].invoice.outstanding,null);
 assert.equal(initial.pipeline.records[0].quote.tcv,1000);
 assert.equal(initial.pipeline.records[0].quote.customerPayable,500);
 assert.equal(initial.pipeline.status,'current');
 assert.equal(initial.pipeline.sourceCheckedAt,first.sourceCheckedAt);
 assert.equal(initial.pipeline.revision,receipt.revision);
 assert.equal(initial.boardRevision,saved.state.revision);
 assert.equal(saved.writes,1);

 const retry=await PUT(request(first));
 assert.equal(retry.status,200);
 assert.equal((await retry.json()).changed,false);
 assert.equal(saved.writes,1);
 const failure={attemptedAt:iso(base+30000),error:'Synthetic source unavailable'};
 const errorResponse=await POST(request(failure,'POST'));
 assert.equal(errorResponse.status,200);
 assert.equal(errorResponse.headers.get('cache-control'),'private, no-store');
 const failed=await (await GET(request(undefined,'GET'))).json();
 assert.equal(failed.pipeline.status,'error');
 assert.equal(failed.pipeline.lastError,failure.error);
 assert.equal(failed.pipeline.lastAttemptAt,failure.attemptedAt);
 assert.equal(failed.pipeline.sourceCheckedAt,first.sourceCheckedAt);
 assert.equal(failed.pipeline.publishedAt,initial.pipeline.publishedAt);
 assert.equal(failed.pipeline.revision,initial.pipeline.revision);
 assert.deepEqual(failed.pipeline.records,first.records);
 assert.equal(saved.writes,2);
 const errorRetry=await POST(request(failure,'POST'));
 assert.equal(errorRetry.status,200);
 assert.equal((await errorRetry.json()).changed,false);
 assert.equal(saved.writes,2);
 assert.equal((await POST(request({...failure,attemptedAt:iso(base+10000)},'POST'))).status,409);
 assert.equal((await PUT(request({...first,generatedAt:iso(base+20000)}))).status,409);
 assert.equal((await PUT(request({...first,records:[{...first.records[0],stage:'Older edited fact'}]}))).status,409);
 assert.equal(saved.writes,2);
 // Replaying the last successful publication cannot erase a later failure.
 assert.equal((await PUT(request(first))).status,200);
 assert.equal(saved.writes,2);
 assert.equal(saved.state.pipeline.lastError,failure.error);

 const current=snapshot(base+60000);
 const recovered=await PUT(request(current));
 assert.equal(recovered.status,200);
 assert.equal(saved.writes,3);
 const final=await (await GET(request(undefined,'GET'))).json();
 assert.equal(final.pipeline.status,'current');
 assert.equal(final.pipeline.lastError,null);
 assert.equal(final.pipeline.sourceCheckedAt,current.sourceCheckedAt);
 assert.deepEqual(final.pipeline.records,current.records);
});

test('Pipeline partial updates preserve missing rows and their original source timestamps',async()=>{
 const {GET,PUT,POST,saved}=await harness();
 const base=Date.now()-600000,first=snapshot(base);
 first.records.push(record('test-pipeline-two',first.sourceCheckedAt));
 assert.equal((await POST(request({attemptedAt:iso(base),error:'No source yet'},'POST'))).status,404);
 assert.equal(saved.writes,0);
 assert.equal((await PUT(request(first))).status,200);
 const newer=snapshot(base+30000);
 newer.sourceStatus='partial';
 newer.limitations=['One synthetic source could not be refreshed.'];
 newer.records[0].stage='Negotiation';
 assert.equal((await PUT(request(newer))).status,200);
 const view=(await (await GET(request(undefined,'GET'))).json()).pipeline;
 assert.equal(view.status,'partial');
 assert.equal(view.records.length,2);
 assert.equal(view.records.find(r=>r.id==='test-pipeline-one').stage,'Negotiation');
 assert.deepEqual(view.records.find(r=>r.id==='test-pipeline-two'),first.records[1]);
 assert.equal(view.records.find(r=>r.id==='test-pipeline-two').sourceCheckedAt,first.sourceCheckedAt);
 const retry=await PUT(request(newer));
 assert.equal(retry.status,200);
 assert.equal((await retry.json()).changed,false);
 assert.equal(saved.writes,2);
});


test('Pipeline visibility PATCH rejects anonymous, bridge, cross-origin and bot requests before mutation',async()=>{
 const {PATCH,saved,security}=await harness(),payload={id:'test-pipeline-one',version:0,state:'hidden'},viewer=createViewerToken('viewer','personal');
 const botCalls=security.botCalls;
 for(const [token,origin] of [[null,'https://hq.example'],['wrong','https://hq.example'],['bridge','https://hq.example'],[viewer,'https://other.example'],[viewer,null]]){
  const req=request(payload,'PATCH',token,origin?{origin}:{});Object.defineProperty(req,'body',{get(){throw Error('Unauthorized body was read');}});
  assert.equal((await PATCH(req)).status,401);
 }
 assert.equal(security.botCalls,botCalls);assert.equal(saved.mutations,0);assert.equal(saved.reads,0);
 security.blocked=true;const blocked=request(payload,'PATCH',viewer,{origin:'https://hq.example'});Object.defineProperty(blocked,'body',{get(){throw Error('Bot body was read');}});
 assert.equal((await PATCH(blocked)).status,403);assert.equal(saved.mutations,0);
 security.blocked=false;
});

test('authenticated visibility PATCH hides, removes and restores one row without changing its source; refresh retains choices',async()=>{
 const {PATCH,PUT,GET,saved}=await harness(),viewer=createViewerToken('viewer','personal'),headers={origin:'https://hq.example'},initial=snapshot();
 assert.equal((await PUT(request(initial))).status,200);
 const original=structuredClone(saved.state.pipeline.snapshot),revision=saved.state.pipeline.revision;
 const hidden=await PATCH(request({id:'test-pipeline-one',version:0,state:'hidden'},'PATCH',viewer,headers));
 assert.equal(hidden.status,200);assert.equal(hidden.headers.get('cache-control'),'private, no-store');
 assert.deepEqual((await hidden.json()).visibility.state,'hidden');
 assert.equal((await PATCH(request({id:'test-pipeline-one',version:0,state:'removed'},'PATCH',viewer,headers))).status,409);
 assert.equal((await PATCH(request({id:'test-pipeline-one',version:1,state:'removed'},'PATCH',viewer,headers))).status,200);
 const view=(await (await GET(request(undefined,'GET'))).json()).pipeline;
 assert.equal(view.visibility['test-pipeline-one'].state,'removed');assert.equal(view.records.length,1);assert.equal(view.revision,revision);assert.deepEqual(view.records,original.records);
 const newer=snapshot(Date.parse(initial.generatedAt)+1000);assert.equal((await PUT(request(newer))).status,200);
 assert.equal(saved.state.pipeline.visibility['test-pipeline-one'].state,'removed');
 assert.equal((await PATCH(request({id:'test-pipeline-one',version:2,state:'visible'},'PATCH',viewer,headers))).status,200);
 assert.equal(saved.state.pipeline.visibility['test-pipeline-one'].version,3);
 const writes=saved.writes;
 for(const [payload,expected] of [[{id:'test-pipeline-one',version:3,state:'pending'},400],[{id:'unknown-source',version:0,state:'hidden'},404],[{id:'test-pipeline-one',version:3,state:'visible',quote:{tcv:1}},400]])assert.equal((await PATCH(request(payload,'PATCH',viewer,headers))).status,expected);
 assert.equal((await PATCH(request({id:'test-pipeline-one',version:3,state:'visible'},'PATCH',viewer,{...headers,'content-length':'1025'}))).status,413);
 assert.equal(saved.writes,writes);
});

test('browser Pipeline saves are registered with the same basic bot check as the route',async()=>{
 const source=await readFile(new URL('../instrumentation-client.ts',import.meta.url),'utf8');
 const capture=source.replace("import { initBotId } from 'botid/client/core';",'let config; const initBotId=value=>{config=value;};')+'\nexport default config;';
 const {default:config}=await import(moduleURL(capture));
 assert.deepEqual(config.protect.filter(rule=>rule.path==='/api/board/pipeline'),[{path:'/api/board/pipeline',method:'PATCH',advancedOptions:{checkLevel:'basic'}}]);
});
