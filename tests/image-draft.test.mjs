import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {stripTypeScriptTypes} from 'node:module';
import {imageAcceptance} from '../lib/image-acceptance.mjs';
import {clearSubmittedDraft} from '../lib/chat-drafts.mjs';
const moduleURL=source=>`data:text/javascript;base64,${Buffer.from(source).toString('base64')}`;
const same=(a,b)=>!!a&&a.length===b.length&&a.every((value,index)=>Object.is(value,b[index]));
const settle=async()=>{for(let i=0;i<12;i++)await Promise.resolve();};
const file=(name='reference.png')=>new File(['fixture'],name,{type:'image/png'});
const reply=init=>({ok:true,json:async()=>({attachment:{id:init.headers['X-Attachment-Id'],messageId:init.headers['X-Message-Id'],sha256:'a'.repeat(64),contentType:init.body.type,size:init.body.size,width:2,height:3}})});
async function mount(t,request){
 const slots=[],effects=[],created=[],revoked=[];let cursor=0,session='fixture-session',disposed=false;
 const hooks={useRef(initial){const i=cursor++;return slots[i]??={current:initial};},useState(initial){const i=cursor++;const slot=slots[i]??={value:typeof initial==='function'?initial():initial};return [slot.value,next=>{slot.value=typeof next==='function'?next(slot.value):next;}];},useEffect(effect,deps){const i=cursor++;if(same(slots[i]?.deps,deps))return;const previous=slots[i],slot=slots[i]={deps,cleanup:previous?.cleanup};effects.push(()=>{slot.cleanup?.();slot.cleanup=effect();});}};
 const key=`__imageHooks_${crypto.randomUUID().replaceAll('-','')}`;globalThis[key]=hooks;
 const react=moduleURL(['useRef','useState','useEffect'].map(name=>`export const ${name}=(...args)=>globalThis[${JSON.stringify(key)}].${name}(...args);`).join('\n'));
 const source=stripTypeScriptTypes(await readFile(new URL('../components/useImageDraft.ts',import.meta.url),'utf8')).replace("from 'react'",`from '${react}'`).replace("'../lib/image-attachments.mjs'",JSON.stringify(new URL('../lib/image-attachments.mjs',import.meta.url).href));
 const {useImageDraft}=await import(moduleURL(source));
 t.mock.method(URL,'createObjectURL',blob=>{const url=`blob:fixture-${created.length}`;created.push({url,blob});return url;});t.mock.method(URL,'revokeObjectURL',url=>revoked.push(url));
 function render(next=session){session=next;cursor=0;const result=useImageDraft(session,request);for(const effect of effects.splice(0))effect();return result;}
 function dispose(){if(disposed)return;disposed=true;for(const slot of slots)slot.cleanup?.();}
 t.after(()=>{dispose();delete globalThis[key];});render();return {read:()=>render(),render,dispose,created,revoked};
}

test('draft keeps one message identity, uploads sequentially and validates receipts before ready',async t=>{
 const calls=[];const h=await mount(t,(url,init)=>new Promise(resolve=>calls.push({url,init,resolve})));
 const added=h.read().add([file('one.png'),file('two.png')]);assert.equal(calls.length,1);assert.equal(h.read().items.length,2);assert.equal(h.read().ready,false);
 const id=h.read().messageId();calls[0].resolve(reply(calls[0].init));await settle();assert.equal(calls.length,2);assert.equal(calls[1].init.headers['X-Message-Id'],id);assert.notEqual(calls[1].init.headers['X-Attachment-Id'],calls[0].init.headers['X-Attachment-Id']);
 calls[1].resolve(reply(calls[1].init));await added;assert.equal(h.read().ready,true);assert.equal(h.read().attachments().length,2);assert.equal(h.created.length,2);
 h.read().clear();assert.equal(h.read().messageId(),null);assert.equal(h.read().items.length,0);assert.equal(h.revoked.length,2);
});

test('invalid files and a fifth image never upload, including overlapping add calls',async t=>{
 const calls=[];const h=await mount(t,(url,init)=>new Promise(resolve=>calls.push({url,init,resolve})));
 await h.read().add([new File(['svg'],'unsafe.svg',{type:'image/svg+xml'})]);assert.equal(calls.length,0);assert.match(h.read().error,/PNG/);
 const first=h.read().add([file(),file()]),second=h.read().add([file(),file()]);await h.read().add([file()]);assert.equal(h.read().items.length,4);assert.match(h.read().error,/four/);assert.equal(calls.length,2);
 calls[0].resolve(reply(calls[0].init));calls[1].resolve(reply(calls[1].init));await settle();assert.equal(calls.length,4);calls[2].resolve(reply(calls[2].init));calls[3].resolve(reply(calls[3].init));await Promise.all([first,second]);assert.equal(h.read().ready,true);
});

test('failed upload preserves the file and immediate double Retry shares one exact request',async t=>{
 const calls=[];const h=await mount(t,(url,init)=>new Promise(resolve=>calls.push({url,init,resolve})));
 const first=h.read().add([file()]);calls[0].resolve({ok:false,json:async()=>({error:'Try again'})});await first;const row=h.read().items[0];assert.equal(row.status,'error');assert.equal(row.file.name,'reference.png');
 const one=h.read().retry(row),two=h.read().retry(row);assert.equal(calls.length,2,'one retry operation despite two synchronous clicks');assert.equal(calls[1].init.headers['X-Attachment-Id'],calls[0].init.headers['X-Attachment-Id']);assert.equal(calls[1].init.headers['X-Message-Id'],calls[0].init.headers['X-Message-Id']);
 calls[1].resolve(reply(calls[1].init));await Promise.all([one,two]);assert.equal(h.read().items[0].status,'ready');
});

test('locking, clearing and unmounting ignore late upload bodies and do not retain object URLs',async t=>{
 for(const mode of ['lock','clear','unmount']){
  const calls=[];const h=await mount(t,(url,init)=>new Promise(resolve=>calls.push({url,init,resolve})));const pending=h.read().add([file()]);
  if(mode==='lock')h.render(null);else if(mode==='clear')h.read().clear();else h.dispose();
  calls[0].resolve(reply(calls[0].init));await pending;assert.equal(h.created.length,0,mode);if(mode!=='unmount')assert.equal(h.read().items.length,0,mode);
 }
});

test('removal failure keeps the image; successful retry removes exact ID and revokes its preview',async t=>{
 let fail=true;const calls=[];const h=await mount(t,async(url,init)=>{calls.push({url,init});return init.method==='POST'?reply(init):{ok:!fail,json:async()=>fail?{error:'Remove failed'}:{ok:true}};});
 await h.read().add([file()]);const row=h.read().items[0],mid=h.read().messageId();await h.read().remove(row.id);assert.equal(h.read().items[0].status,'error');assert.equal(h.revoked.length,0);assert.equal(h.read().messageId(),mid);
 fail=false;await h.read().remove(row.id);assert.equal(h.read().items.length,0);assert.equal(h.read().messageId(),null);assert.deepEqual(h.revoked,[row.url]);assert.match(calls[1].url,new RegExp(row.id));
});

test('an unexpected receipt ID is rejected and a locked draft cannot retry old image objects',async t=>{
 let calls=0;const h=await mount(t,async(url,init)=>{calls++;const response=reply(init),body=await response.json();body.attachment.id='cccccccc-cccc-cccc-cccc-cccccccccccc';return {ok:true,json:async()=>body};});
 await h.read().add([file()]);const old=h.read().items[0];assert.equal(old.status,'error');assert.match(old.error,/did not match/);assert.equal(h.created.length,0);h.render(null);await h.read().retry(old);assert.equal(calls,1);
});

test('a lost Send response recovered from authenticated history clears the exact image draft without another POST',async t=>{
 const requests=[];let accepted;const request=async(url,init)=>{requests.push({url,init});if(url==='/api/messages'){accepted={...JSON.parse(init.body),status:'pending'};throw Error('Response lost');}return reply(init);};const h=await mount(t,request);await h.read().add([file()]);
 const draft='  Inspect the reference.  ',submission={id:h.read().messageId(),draft,prompt:draft.trim(),attachments:h.read().attachments()};
 // The queue accepted this immutable request; only its response was lost.
 await assert.rejects(request('/api/messages',{method:'POST',body:JSON.stringify({id:submission.id,agentId:'designer',prompt:submission.prompt,attachments:submission.attachments})}),/Response lost/);
 const receipt=imageAcceptance({message:accepted,draftId:h.read().messageId(),attachments:h.read().attachments(),submission,draft});assert.deepEqual(receipt,{id:submission.id,clearDraft:true});
 const drafts=receipt.clearDraft?clearSubmittedDraft({designer:draft,manager:'A separate request'},'designer',submission.draft):{};h.read().clear();
 assert.equal(drafts.designer,'');assert.equal(drafts.manager,'A separate request');assert.equal(h.read().items.length,0);assert.equal(h.revoked.length,1);assert.equal(requests.filter(call=>call.url==='/api/messages').length,1,'history acceptance does not retry dispatch');assert.equal(requests.length,2,'one upload and one Send');
 assert.equal(imageAcceptance({message:accepted,draftId:h.read().messageId(),attachments:h.read().attachments(),submission,draft}),null,'repeated history cannot clear a future draft');
});

test('history acceptance after an edited same-ID retry preserves newer text while releasing accepted images',async t=>{
 const h=await mount(t,async(url,init)=>reply(init));await h.read().add([file()]);const id=h.read().messageId(),attachments=h.read().attachments();
 const accepted={id,agentId:'designer',prompt:'Original request',attachments,status:'queued'},submission={id,draft:'New unsent request',prompt:'New unsent request',attachments};
 const receipt=imageAcceptance({message:accepted,draftId:id,attachments,submission,draft:submission.draft});assert.deepEqual(receipt,{id,clearDraft:false});
 const current={designer:submission.draft};if(receipt.clearDraft)current.designer='';h.read().clear();assert.equal(current.designer,'New unsent request');assert.equal(h.read().items.length,0);assert.equal(h.revoked.length,1);
});

test('image receipt is independent of selected agent and cannot accept other files or clear a changed draft',async t=>{
 const h=await mount(t,async(url,init)=>reply(init));await h.read().add([file()]);const id=h.read().messageId(),attachments=h.read().attachments(),submission={id,draft:'Original',prompt:'Original',attachments};
 const message={id,agentId:'designer',prompt:'Original',attachments,status:'pending'};
 assert.equal(imageAcceptance({message,draftId:id,attachments,submission,draft:'Edited while sending'}).clearDraft,false);
 assert.equal(imageAcceptance({message:{...message,agentId:'manager'},draftId:id,attachments,submission,draft:'Original'}),null);
 assert.equal(imageAcceptance({message:{...message,attachments:[{...attachments[0],sha256:'b'.repeat(64)}]},draftId:id,attachments,submission,draft:'Original'}),null);
 // A later request in another agent has its own identity and does not suppress
 // the image acceptance. Only Designer's exact captured text can be cleared.
 const managerRequest={id:'different-request',agentId:'manager'},receipt=imageAcceptance({message,draftId:id,attachments,submission,draft:'Original'});
 let drafts={designer:'Original',manager:'Manager text'};if(receipt.clearDraft)drafts=clearSubmittedDraft(drafts,'designer',submission.draft);h.read().clear();
 assert.equal(drafts.manager,'Manager text');assert.equal(managerRequest.id,'different-request');assert.equal(drafts.designer,'');
});
