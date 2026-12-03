import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {readFile,mkdtemp,writeFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {spawnSync} from 'node:child_process';
import {stripTypeScriptTypes} from 'node:module';
import {fileURLToPath} from 'node:url';
import {newBoardState,checkedBoardState,createBoardNote,updateBoardNote,atomicBoardUpdate,singaporeDay} from '../lib/board.mjs';
import {validateDailyTasks,projectDailyTasks,dailyTaskNoteId,ingestDailyTasks} from '../lib/board-tasks.mjs';

const now=Date.parse('2026-12-03T02:00:00Z');
const snapshot=(at=now)=>({schemaVersion:1,date:singaporeDay(at),timeZone:'Asia/Singapore',preparedAt:new Date(at-60000).toISOString(),source:'Manager briefing',mode:'manual_daily_snapshot',limits:'Manual board acknowledgements only.',tasks:[{id:'call-client',title:'Call client',owner:'Ryan',status:'todo',detail:'Agree a meeting time.',time:null,sourceUrl:'https://mail.google.com/mail/u/0/#all/fixture'},{id:'await-input',title:'Await colleague input',owner:'Ryan',status:'waiting',priority:'high',detail:'Wait for the promised response. Do not auto-chase.',time:null}]});
const dataUrl=source=>`data:text/javascript;base64,${Buffer.from(source).toString('base64')}`;

test('daily publication is editable, dated and idempotent; later snapshots preserve all manual edits and Done',()=>{
 const state=newBoardState(),input=snapshot(),projected=projectDailyTasks(input,now);
 createBoardNote(state,{id:randomUUID(),date:input.date,title:'Personal note',body:'Keep this',color:'mint'},now);const unrelated=structuredClone(state.manual[0]);
 assert.equal(ingestDailyTasks(state,input,now).value.added,2);
 const waiting=state.manual.find(n=>n.id===projected[1].id);
 assert.equal(waiting.source,'manual');assert.equal(waiting.done,false);assert.match(waiting.body,/Waiting · High priority/);assert.match(waiting.body,/Manual daily snapshot/);assert.doesNotMatch(waiting.body,/Planned time/);
 updateBoardNote(state,{id:waiting.id,version:1,patch:{done:true,title:'My own title',body:'My own details',date:'2026-12-04',color:'blue'}},now+1000);
 const saved=structuredClone(state),changed=snapshot();changed.tasks[1]={...changed.tasks[1],title:'Source changed',status:'todo',detail:'This must not replace edits.'};changed.preparedAt=new Date(now).toISOString();
 assert.deepEqual(ingestDailyTasks(state,changed,now+2000),{changed:false,value:{ok:true,changed:false,date:input.date,mode:'manual_daily_snapshot',added:0,kept:2,total:2}});
 assert.deepEqual(state,saved);assert.deepEqual(state.manual.find(n=>n.id===unrelated.id),unrelated);
 changed.tasks=changed.tasks.slice(0,1);ingestDailyTasks(state,changed,now+2000);assert.deepEqual(state,saved);
 assert.equal(dailyTaskNoteId('await-input'),waiting.id);assert.notEqual(dailyTaskNoteId('call-client'),waiting.id);checkedBoardState(state);
});

test('daily source validation rejects stale/future, malformed, oversized, duplicate or unsafe records',()=>{
 const input=snapshot();
 for(const changed of [
  {...input,date:'2026-12-02'}, {...input,preparedAt:'2026-12-03T15:00:00Z'}, {...input,preparedAt:'2026-12-03T24:00:00Z'}, {...input,mode:'live'}, {...input,timeZone:'UTC'}, {...input,tasks:[...input.tasks,input.tasks[0]]}, {...input,tasks:Array.from({length:41},(_,i)=>({...input.tasks[0],id:'task-'+i}))}, {...input,extra:'raw email'},
 ])assert.throws(()=>validateDailyTasks(changed,now));
 for(const patch of [{owner:'Agent'},{status:'done'},{time:'99:60'},{sourceUrl:'javascript:alert(1)'},{sourceUrl:'https://mail.google.com.evil.test/'},{sourceUrl:'https://user:secret@mail.google.com/'},{sourceUrl:'https://mail.google.com:8443/'},{id:'../outside'},{detail:'a'.repeat(1401)},{title:'bad\u0000title'}])assert.throws(()=>projectDailyTasks({...input,tasks:[{...input.tasks[0],...patch}]},now));
 const timed=projectDailyTasks({...input,tasks:[{...input.tasks[0],time:'14:30'}]},now);assert.match(timed[0].body,/Planned time: 14:30 SGT/);
});

test('batch capacity errors leave every existing note intact, including protected old acknowledgements',()=>{
 const state=newBoardState(),input=snapshot();
 for(let i=0;i<199;i++)createBoardNote(state,{id:randomUUID(),date:input.date,title:`Note ${i}`,body:'',color:'yellow'},now);
 const before=structuredClone(state);assert.throws(()=>ingestDailyTasks(state,input,now),e=>e.code==='BOARD_CAPACITY');assert.deepEqual(state,before);
 const old=newBoardState();createBoardNote(old,projectDailyTasks(input,now)[0],now-100*86400000);updateBoardNote(old,{id:dailyTaskNoteId('call-client'),version:1,patch:{done:true}},now-100*86400000);
 const kept=structuredClone(old.manual[0]);ingestDailyTasks(old,input,now);assert.deepEqual(old.manual.find(n=>n.id===kept.id),kept);assert.equal(old.manual.length,2);checkedBoardState(old);
});

test('a concurrent manual save survives publication retry without duplicate tasks',async()=>{
 let persisted={value:newBoardState(),etag:'first'},attempt=0;
 const input=snapshot(),draft=projectDailyTasks(input,now)[0];createBoardNote(persisted.value,draft,now);
 const adapter={read:async()=>structuredClone(persisted),isConflict:e=>e.message==='conflict',write:async(value,etag)=>{
  if(++attempt===1){updateBoardNote(persisted.value,{id:draft.id,version:1,patch:{done:true,title:'Done elsewhere'}},now+1);persisted.etag='second';throw Error('conflict');}
  assert.equal(etag,'second');persisted={value:structuredClone(value),etag:'third'};
 }};
 const receipt=await atomicBoardUpdate(adapter,state=>ingestDailyTasks(state,input,now),{sleep:async()=>{}});
 assert.equal(receipt.added,1);assert.equal(persisted.value.manual.length,2);assert.equal(persisted.value.manual.find(n=>n.id===draft.id).done,true);assert.equal(persisted.value.manual.find(n=>n.id===draft.id).title,'Done elsewhere');checkedBoardState(persisted.value);
});

test('daily-task endpoint restricts bridge authority and body size; repeat publication performs no second write',async()=>{
 const board=new URL('../lib/board.mjs',import.meta.url).href,tasks=new URL('../lib/board-tasks.mjs',import.meta.url).href;
 const next=dataUrl('export class NextResponse extends Response{static json(v,o){return Response.json(v,o);}}');
 const server=dataUrl("export const bridgeAuthorized=req=>req.headers.get('authorization')==='Bearer task-bridge-fixture';");
 const errors=dataUrl('export const storageErrorResponse=e=>Response.json({error:e.message,code:e.code},{status:e.status||503});');
 const storage=dataUrl(`import {newBoardState,checkedBoardState} from '${board}';export const control={state:newBoardState(),writes:0};export async function mutateBoardState(fn){const state=structuredClone(control.state),result=fn(state);checkedBoardState(state);if(result.changed!==false){control.state=state;control.writes++;}return result.value;}`);
 const source=stripTypeScriptTypes(await readFile(new URL('../app/api/board/tasks/route.ts',import.meta.url),'utf8')).replace("from 'next/server'",`from '${next}'`).replace("from '../../../../lib/server'",`from '${server}'`).replace("from '../../../../lib/storage'",`from '${errors}'`).replace("from '../../../../lib/board-storage'",`from '${storage}'`).replace("from '../../../../lib/board-tasks.mjs'",`from '${tasks}'`);
 const {PUT}=await import(dataUrl(source)),{control}=await import(storage),input=snapshot(Date.now());
 const req=(value,token='task-bridge-fixture',type='application/json',extra={})=>new Request('https://fixture.example/api/board/tasks',{method:'PUT',headers:{authorization:'Bearer '+token,'content-type':type,...extra},body:typeof value==='string'?value:JSON.stringify(value)});
 assert.equal((await PUT(req(input,'viewer-fixture'))).status,401);assert.equal((await PUT(req(input,'','text/plain'))).status,401);
 assert.equal((await PUT(req(input,'task-bridge-fixture','text/plain'))).status,415);assert.equal((await PUT(req('x'.repeat(64001)))).status,413);assert.equal((await PUT(req(input,'task-bridge-fixture','application/json',{'content-length':'64001'}))).status,413);assert.equal((await PUT(req('{broken'))).status,400);
 assert.equal(control.writes,0);
 const first=await PUT(req(input));assert.equal(first.status,200);assert.equal(first.headers.get('cache-control'),'private, no-store');assert.equal((await first.json()).added,2);
 const second=await PUT(req(input));assert.equal((await second.json()).kept,2);assert.equal(control.writes,1);
 assert.equal(control.state.manual.every(n=>n.source==='manual'&&!n.done),true);
});

test('CLI dry-run validates without reading bridge credentials or sending any network request',async()=>{
 const directory=await mkdtemp(path.join(tmpdir(),'hq-daily-task-test-'));
 try{
  const file=path.join(directory,'tasks.json');await writeFile(file,JSON.stringify(snapshot(Date.now())));
  const run=spawnSync(process.execPath,[fileURLToPath(new URL('../scripts/publish-daily-tasks.mjs',import.meta.url)),'--input',file,'--dry-run'],{env:{...process.env,OFFICE_BRIDGE_CONFIG:path.join(directory,'does-not-exist.json')},encoding:'utf8'});
  assert.equal(run.status,0,run.stderr);const receipt=JSON.parse(run.stdout);assert.equal(receipt.valid,true);assert.equal(receipt.tasks,2);assert.equal(receipt.waiting,1);assert.equal(receipt.writes,false);assert.doesNotMatch(run.stdout,/Call client|Await colleague|fixture|secret/i);
 }finally{await rm(directory,{recursive:true,force:true});}
});
