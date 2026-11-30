import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {stripTypeScriptTypes} from 'node:module';
const data=source=>`data:text/javascript;base64,${Buffer.from(source).toString('base64')}`;
const same=(a,b)=>!!a&&a.length===b.length&&a.every((value,index)=>Object.is(value,b[index]));
const settle=async()=>{for(let i=0;i<16;i++)await Promise.resolve();};
const item=id=>({messageId:'20261130-aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',id,sha256:'a'.repeat(64),contentType:'image/png',size:3,width:1,height:1});
const image=item('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb');
const response=()=>({ok:true,blob:async()=>new Blob(['png'],{type:'image/png'})});
async function mount(t,request,images=[image]){
 const slots=[],effects=[],created=[],revoked=[];let cursor=0,disposed=false,props={request,images};
 const hooks={useState(initial){const i=cursor++,slot=slots[i]??={value:initial};return [slot.value,next=>{slot.value=typeof next==='function'?next(slot.value):next;}];},useEffect(effect,deps){const i=cursor++;if(same(slots[i]?.deps,deps))return;const prior=slots[i],slot=slots[i]={deps,cleanup:prior?.cleanup};effects.push(()=>{slot.cleanup?.();slot.cleanup=effect();});}};
 const key=`__imagePreview_${crypto.randomUUID().replaceAll('-','')}`;globalThis[key]=hooks;
 const react=data(['useState','useEffect'].map(name=>`export const ${name}=(...args)=>globalThis[${JSON.stringify(key)}].${name}(...args);`).join('\n'));
 let source=await readFile(new URL('../components/MessageImages.tsx',import.meta.url),'utf8');assert.ok(source.includes(' return <div'));
 source=source.slice(0,source.indexOf(' return <div'))+' return {open,setOpen,urls,error,loading};\n}';source=stripTypeScriptTypes(source).replace("from 'react'",`from '${react}'`);
 const {default:MessageImages}=await import(data(source));t.mock.method(URL,'createObjectURL',()=>{const url=`blob:preview-${created.length}`;created.push(url);return url;});t.mock.method(URL,'revokeObjectURL',url=>revoked.push(url));
 function render(next={}){props={...props,...next};cursor=0;const result=MessageImages(props);for(const effect of effects.splice(0))effect();return result;}
 function dispose(){if(disposed)return;disposed=true;for(const slot of slots)slot.cleanup?.();}
 t.after(()=>{dispose();delete globalThis[key];});render();return {read:()=>render(),render,dispose,created,revoked,async open(value){render().setOpen(value);render();await settle();}};
}

test('preview opens only on request, identical history refreshes do not refetch, and close releases bytes',async t=>{
 const calls=[];const h=await mount(t,async(url,init)=>{calls.push({url,init});return response();});assert.equal(calls.length,0);
 await h.open(true);assert.equal(calls.length,1);assert.equal(h.read().urls.length,1);h.render({images:[{...image}]});await settle();assert.equal(calls.length,1,'new object identity from polling does not redownload');
 await h.open(false);assert.equal(calls[0].init.signal.aborted,true);assert.deepEqual(h.revoked,h.created);await h.open(true);assert.equal(calls.length,2);
 h.dispose();assert.deepEqual(h.revoked,h.created);
});

test('partial image failure releases invisible previews immediately',async t=>{
 let calls=0;const h=await mount(t,async()=>++calls===1?response():{ok:false},[image,item('cccccccc-cccc-cccc-cccc-cccccccccccc')]);await h.open(true);
 assert.match(h.read().error,/could not be loaded/);assert.equal(h.read().urls.length,0);assert.equal(h.created.length,1);assert.deepEqual(h.revoked,h.created);h.dispose();assert.equal(h.revoked.length,1);
});

test('closing or unmounting during a pending response never creates a late preview',async t=>{
 for(const close of [true,false]){
  let release,signal;const held=new Promise(resolve=>{release=resolve;}),h=await mount(t,async(url,init)=>{signal=init.signal;return held;});await h.open(true);
  if(close)await h.open(false);else h.dispose();assert.equal(signal.aborted,true);release(response());await settle();assert.equal(h.created.length,0);
 }
});
