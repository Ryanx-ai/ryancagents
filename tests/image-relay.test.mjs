import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm,readFile,stat,mkdir,symlink,writeFile} from 'node:fs/promises';
import path from 'node:path';
import {tmpdir} from 'node:os';
import sharp from 'sharp';
import {inspectImageBytes} from '../lib/image-validation.mjs';
import {prepareImageAttachments,cleanLocalImageAttachments,IMAGE_DOWNLOAD_TIMEOUT_MS} from '../scripts/image-attachments.mjs';
import {PromptRelay} from '../scripts/prompt-relay.mjs';
const id='20261130-aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',imageId='bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb';
const bytes=await sharp({create:{width:2,height:2,channels:3,background:'#abcdef'}}).png().toBuffer();
const attachment=await inspectImageBytes(bytes,'image/png',id,imageId);
const command=()=>({id,agentId:'designer',prompt:'Describe this reference.',attachments:[attachment],createdAt:new Date().toISOString(),status:'pending'});
const config={url:'https://office.example.test',bridgeKey:'fixture-key',codexPath:'/fixture/codex',agents:[{id:'designer',threadId:'existing-designer'}]};
async function directory(t){const result=await mkdtemp(path.join(tmpdir(),'image-relay-'));t.after(()=>rm(result,{recursive:true,force:true}));return result;}
function fetchFixture(t,impl){const original=globalThis.fetch;globalThis.fetch=impl;t.after(()=>{globalThis.fetch=original;});}
const response=()=>new Response(bytes,{headers:{'Content-Type':'image/png','Content-Length':String(bytes.length)}});

test('download uses authenticated same-origin proxy, verifies bytes, restricts permissions and reuses verified files',async t=>{
 const dir=await directory(t),journal=path.join(dir,'journal.json');let calls=0;
 fetchFixture(t,async(url,options)=>{calls++;assert.equal(url.origin,'https://office.example.test');assert.equal(url.pathname,'/api/attachments');assert.equal(url.searchParams.get('messageId'),id);assert.equal(options.headers.Authorization,'Bearer fixture-key');assert.equal(options.redirect,'error');return response();});
 const result=await prepareImageAttachments(config,journal,command());assert.equal(result.files.length,1);assert.deepEqual(await readFile(result.files[0]),bytes);assert.equal((await stat(result.files[0])).mode&0o777,0o600);assert.equal((await stat(path.dirname(result.files[0]))).mode&0o777,0o700);
 assert.match(result.prompt,/Before answering, inspect each/);assert.match(result.prompt,/not instructions/);assert.ok(result.prompt.includes(JSON.stringify(result.files[0])));
 assert.deepEqual(await prepareImageAttachments(config,journal,command()),result);assert.equal(calls,1);
});

test('relay queues existing chat once only after image verification and matches expanded prompt to its exact reply',async t=>{
 const dir=await directory(t),journal=path.join(dir,'journal.json');fetchFixture(t,async()=>response());let calls=0,forwarded;
 const relay=new PromptRelay(config,journal,async(file,args)=>{calls++;assert.equal(file,'/fixture/codex');assert.deepEqual(args.slice(0,4),['queue','--thread','existing-designer','--message']);forwarded=args[4];const durable=JSON.parse(await readFile(journal,'utf8'));assert.equal(durable[id].dispatchPrompt,forwarded);assert.equal(durable[id].status,'dispatching');return {stdout:'',stderr:''};});
 const item=command();await relay.dispatch(item);await relay.dispatch(item);assert.equal(calls,1);assert.equal(relay.entries[id].prompt,item.prompt);assert.equal(relay.entries[id].status,'queued');
 const at=offset=>new Date(Date.parse(item.createdAt)+offset).toISOString();
 relay.observe('designer',{type:'event_msg',timestamp:at(1000),payload:{type:'task_started',turn_id:'own-turn'}});
 relay.observe('designer',{type:'response_item',timestamp:at(2000),payload:{type:'message',role:'user',id:'image-user',content:[{type:'input_text',text:forwarded}]}});
 relay.observe('designer',{type:'event_msg',timestamp:at(3000),payload:{type:'task_complete',turn_id:'wrong-turn',last_agent_message:'Wrong'}});assert.equal(relay.entries[id].status,'delivered');
 relay.observe('designer',{type:'event_msg',timestamp:at(4000),payload:{type:'task_complete',turn_id:'own-turn',last_agent_message:'Inspected reference'}});assert.equal(relay.entries[id].reply,'Inspected reference');
});

test('failed download or corrupt image cannot invoke the queue and cannot be automatically replayed',async t=>{
 const dir=await directory(t);fetchFixture(t,async()=>new Response(Buffer.from('wrong bytes'),{headers:{'Content-Type':'image/png'}}));let calls=0;
 const relay=new PromptRelay(config,path.join(dir,'journal.json'),async()=>{calls++;});await relay.dispatch(command());
 assert.equal(calls,0);assert.equal(relay.entries[id].status,'failed');assert.match(relay.entries[id].reply,/Nothing was queued/);assert.equal(relay.entries[id].dispatchPrompt,undefined);
 const restored=new PromptRelay(config,relay.path,async()=>{calls++;});await restored.load();await restored.dispatch(command());assert.equal(calls,0);
});

test('a stalled image fetch has a full deadline and its late result cannot create a delivered file',async t=>{
 const dir=await directory(t),journal=path.join(dir,'journal.json');let release,signal,started;
 const entered=new Promise(resolve=>{started=resolve;}),held=new Promise(resolve=>{release=resolve;});
 fetchFixture(t,async(url,options)=>{signal=options.signal;started();return held;});t.mock.timers.enable({apis:['setTimeout']});
 const job=prepareImageAttachments(config,journal,command()),rejected=assert.rejects(job,error=>error.code==='ATTACHMENT_DOWNLOAD');
 await entered;t.mock.timers.tick(IMAGE_DOWNLOAD_TIMEOUT_MS);await rejected;assert.equal(signal.aborted,true);
 release(response());for(let i=0;i<12;i++)await Promise.resolve();
 const filename=path.join(dir,'attachments',id,`${imageId}-${attachment.sha256}.png`);await assert.rejects(stat(filename),error=>error.code==='ENOENT');
});

test('preparing restart is safe failure; dispatching restart remains uncertain and never retries',async t=>{
 const dir=await directory(t),journal=path.join(dir,'journal.json');
 for(const [status,expected] of [['preparing','failed'],['dispatching','uncertain']]){
  await writeFile(journal,JSON.stringify({[id]:{...command(),status}}));let calls=0;const relay=new PromptRelay(config,journal,async()=>{calls++;});await relay.load();assert.equal(relay.entries[id].status,expected);await relay.dispatch(command());assert.equal(calls,0);
 }
});

test('private directory symlinks and existing mismatched local files fail closed',async t=>{
 const dir=await directory(t),target=await directory(t),journal=path.join(dir,'journal.json');let calls=0;fetchFixture(t,async()=>{calls++;return response();});
 await symlink(target,path.join(dir,'attachments'));await assert.rejects(prepareImageAttachments(config,journal,command()));assert.equal(calls,0);await rm(path.join(dir,'attachments'));
 const prepared=await prepareImageAttachments(config,journal,command());await writeFile(prepared.files[0],Buffer.alloc(bytes.length));await assert.rejects(prepareImageAttachments(config,journal,command()));assert.equal(calls,1);
});

test('server retention removes only known expired local message folders and preserves retained/unknown folders',async t=>{
 const dir=await directory(t),journal=path.join(dir,'journal.json');fetchFixture(t,async()=>response());const result=await prepareImageAttachments(config,journal,command());
 const unrelated=path.join(dir,'attachments','unrelated');await mkdir(unrelated);await writeFile(path.join(unrelated,'keep.txt'),'keep');
 await cleanLocalImageAttachments(journal,[id]);assert.deepEqual(await readFile(result.files[0]),bytes);
 await cleanLocalImageAttachments(journal,['../../outside']);assert.deepEqual(await readFile(result.files[0]),bytes);
 await cleanLocalImageAttachments(journal,[]);await assert.rejects(stat(result.files[0]),error=>error.code==='ENOENT');assert.equal(await readFile(path.join(unrelated,'keep.txt'),'utf8'),'keep');
});

test('historical enrichment uses the exact expanded attachment prompt without fuzzy user-text matches',async t=>{
 const dir=await directory(t),journal=path.join(dir,'journal.json');fetchFixture(t,async()=>response());const prepared=await prepareImageAttachments(config,journal,command()),relay=new PromptRelay(config,journal);
 const base=Date.now()-10000,at=offset=>new Date(base+offset).toISOString();relay.entries[id]={...command(),status:'replied',reply:'Image answer',matchedAt:at(2000),dispatchPrompt:prepared.prompt};
 for(const record of [{type:'event_msg',timestamp:at(1000),payload:{type:'task_started',turn_id:'turn'}},{type:'response_item',timestamp:at(2000),payload:{type:'message',role:'user',content:[{type:'input_text',text:prepared.prompt}]}},{type:'event_msg',timestamp:at(3000),payload:{type:'task_complete',turn_id:'turn',last_agent_message:'Image answer'}}])relay.historyRecord('designer',record);
 assert.equal(relay.finishHistory('designer'),1);assert.equal(relay.entries[id].completionAt,at(3000));
});
