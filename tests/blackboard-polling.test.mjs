import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {stripTypeScriptTypes} from 'node:module';

const moduleURL=source=>`data:text/javascript;base64,${Buffer.from(source).toString('base64')}`;
const same=(a,b)=>!!a&&a.length===b.length&&a.every((value,index)=>Object.is(value,b[index]));
const settle=async()=>{for(let i=0;i<8;i++)await Promise.resolve();};
const day='2026-11-29';
function response(date=day,etag='"board-one"',status=200){return {status,ok:status===200,headers:new Headers({etag}),json:async()=>{
 assert.notEqual(status,304,'an unchanged response has no JSON body');
 return {version:1,day:date,timeZone:'Asia/Singapore',notes:[],calendar:{status:'current',observedAt:null,lastAttemptAt:null,day:date}};
}};}

// Run the actual hook with deterministic lifecycle, visibility and timer boundaries.
// The hook's fetch/sequence/ETag implementation is not copied into this fixture.
async function mount(t,request,{session='fixture-session',date=day,open=false}={}){
 const slots=[],effects=[];let cursor=0,elapsed=100000,wall=Date.parse('2026-11-28T16:00:00Z');
 const hooks={
  useRef(initial){const i=cursor++;return slots[i]??=( {current:initial} );},
  useState(initial){const i=cursor++;const slot=slots[i]??={value:typeof initial==='function'?initial():initial};return [slot.value,next=>{slot.value=typeof next==='function'?next(slot.value):next;}];},
  useCallback(value,deps){const i=cursor++;if(!same(slots[i]?.deps,deps))slots[i]={value,deps};return slots[i].value;},
  useEffect(effect,deps){const i=cursor++;if(same(slots[i]?.deps,deps))return;const previous=slots[i];const slot=slots[i]={deps,cleanup:previous?.cleanup};effects.push(()=>{slot.cleanup?.();slot.cleanup=effect();});},
 };
 const key=`__boardHooks_${crypto.randomUUID().replaceAll('-','')}`;
 globalThis[key]=hooks;
 const reactURL=moduleURL(['useRef','useState','useCallback','useEffect'].map(name=>`export const ${name}=(...args)=>globalThis[${JSON.stringify(key)}].${name}(...args);`).join('\n'));
 const source=stripTypeScriptTypes(await readFile(new URL('../components/useBlackboard.ts',import.meta.url),'utf8')).replace("from 'react'",`from '${reactURL}'`).replace("'../lib/polling.mjs'",JSON.stringify(new URL('../lib/polling.mjs',import.meta.url).href));
 const {useBlackboard}=await import(moduleURL(source));
 const previousDocument=globalThis.document,previousWindow=globalThis.window;
 const document=new EventTarget(),window=new EventTarget();document.hidden=false;globalThis.document=document;globalThis.window=window;
 t.mock.timers.enable({apis:['setTimeout']});
 t.mock.method(performance,'now',()=>elapsed);
 t.mock.method(Date,'now',()=>wall);
 let disposed=false,args={session,date,open};
 function render(next={}){args={...args,...next};cursor=0;const result=useBlackboard(args.session,args.date,request,args.open);for(const effect of effects.splice(0))effect();return result;}
 function dispose(){if(disposed)return;disposed=true;for(const slot of slots)slot.cleanup?.();}
 t.after(()=>{dispose();delete globalThis[key];if(previousDocument===undefined)delete globalThis.document;else globalThis.document=previousDocument;if(previousWindow===undefined)delete globalThis.window;else globalThis.window=previousWindow;});
 render();await settle();
 return {read:()=>render(),render,dispose,rollback:ms=>{wall-=ms;},
  async advance(ms){elapsed+=ms;wall+=ms;t.mock.timers.tick(ms);await settle();},
  async wake(...names){for(const name of names)window.dispatchEvent(new Event(name));await settle();},
  async hide(value){document.hidden=value;document.dispatchEvent(new Event('visibilitychange'));await settle();},
 };
}

test('board uses one visible poller: two minutes closed, 30 seconds open, focus/online wake and hidden pause',async t=>{
 const calls=[];
 const h=await mount(t,async(url,init)=>{calls.push({url,init});return response(day,'"board-one"',calls.length===1?200:304);});
 assert.equal(calls.length,1);const snapshot=h.read().data;
 await h.advance(119999);assert.equal(calls.length,1);await h.advance(1);assert.equal(calls.length,2,'closed preview refreshes every two visible minutes');
 h.render({open:true});await settle();assert.equal(calls.length,2,'opening respects the minimum request gap');
 await h.advance(10000);assert.equal(calls.length,3);h.rollback(3600000);
 await h.advance(29999);assert.equal(calls.length,3);await h.advance(1);assert.equal(calls.length,4,'open cadence uses monotonic time');
 assert.equal(calls[3].init.headers['If-None-Match'],'"board-one"');assert.equal(h.read().data,snapshot,'304 preserves data');
 await h.hide(true);await h.advance(360000);await h.wake('focus','online');assert.equal(calls.length,4,'hidden tabs never poll');
 await h.hide(false);assert.equal(calls.length,5);
 h.render({open:false});await h.advance(30000);assert.equal(calls.length,6,'the already scheduled open tick switches to closed cadence');
 await h.advance(119999);assert.equal(calls.length,6);await h.advance(1);assert.equal(calls.length,7);
 await h.advance(10001);await h.wake('focus','online');assert.equal(calls.length,8,'simultaneous wakes share one request');
 h.dispose();await h.advance(360000);await h.hide(true);await h.hide(false);await h.wake('online');assert.equal(calls.length,8,'unmount removes timers and listeners');
});

test('in-flight polls cannot replace a new calendar day or repopulate a locked board',async t=>{
 const calls=[];
 const h=await mount(t,(url,init)=>new Promise(resolve=>calls.push({url,init,resolve})),{open:true});
 calls[0].resolve(response());await settle();assert.equal(h.read().data.day,day);
 await h.advance(30000);assert.equal(calls.length,2);
 const nextDay='2026-11-30';h.render({date:nextDay});await settle();assert.equal(calls.length,3);
 calls[2].resolve(response(nextDay,'"board-next-day"'));await settle();calls[1].resolve(response(day,'"late-old-day"'));await settle();
 assert.equal(h.read().data.day,nextDay);
 await h.advance(30000);assert.equal(calls.length,4);assert.equal(calls[3].init.headers['If-None-Match'],'"board-next-day"');assert.match(calls[3].url,/day=2026-11-30$/);
 h.render({session:null});calls[3].resolve(response(nextDay));await settle();assert.equal(h.read().data,null);
 await h.advance(360000);await h.wake('focus','online');assert.equal(calls.length,4);
});

test('provider Retry-After survives manual refresh, focus and online wakes without clearing prior data',async t=>{
 let calls=0;
 const h=await mount(t,async()=>{calls++;return calls===2?{status:503,ok:false,headers:new Headers({'Retry-After':'90'}),json:async()=>({error:'Fixture temporarily unavailable'})}:response(day,'"board-one"',calls===1?200:304);},{open:true});
 const snapshot=h.read().data;await h.advance(30000);assert.equal(calls,2);assert.match(h.read().error,/temporarily unavailable/);assert.equal(h.read().data,snapshot);
 await h.read().refresh();await h.wake('focus','online');assert.equal(calls,2);
 await h.advance(89999);await h.wake('focus');assert.equal(calls,2);
 await h.advance(1);assert.equal(calls,3);assert.equal(h.read().data,snapshot);assert.equal(h.read().error,null);
});

test('a note save spanning midnight cannot invalidate the new day read',async t=>{
 const calls=[];
 const h=await mount(t,(url,init)=>new Promise(resolve=>calls.push({url,init,resolve})),{open:true});
 calls[0].resolve(response());await settle();
 const saved=h.read().update({id:'fixture-note',version:1,patch:{done:true}});await settle();assert.equal(calls[1].init.method,'PATCH');
 const nextDay='2026-11-30';h.render({date:nextDay});await settle();assert.equal(calls.length,3);
 calls[1].resolve({ok:true,status:200,json:async()=>({note:{id:'fixture-note',done:true}})});await saved;await settle();
 calls[2].resolve(response(nextDay,'"next-day"'));await settle();assert.equal(h.read().data.day,nextDay);assert.equal(h.read().loading,false);
 await h.advance(30000);assert.equal(calls[3].init.headers['If-None-Match'],'"next-day"');
 calls[3].resolve(response(nextDay,'"next-day"',304));await settle();
});

test('midnight keeps a pending note locked until its save settles, preventing duplicate submissions',async t=>{
 const calls=[];
 const h=await mount(t,(url,init)=>new Promise(resolve=>calls.push({url,init,resolve})),{open:true});
 calls[0].resolve(response());await settle();
 const input={id:'fixture-note',version:1,patch:{done:true}},saved=h.read().update(input);await settle();
 assert.equal(h.read().busyIds.has(input.id),true);
 const nextDay='2026-11-30';h.render({date:nextDay});await settle();assert.equal(calls.length,3);
 assert.equal(h.read().busyIds.has(input.id),true,'date-only refresh must not clear a pending save');
 await assert.rejects(h.read().update(input),/still saving/);assert.equal(calls.length,3,'a duplicate save never reaches the API');
 calls[2].resolve(response(nextDay));await settle();assert.equal(h.read().busyIds.has(input.id),true);
 calls[1].resolve({ok:true,status:200,json:async()=>({note:{id:input.id,version:2,done:true}})});await saved;await settle();
 assert.equal(h.read().busyIds.has(input.id),false);assert.equal(h.read().data.day,nextDay);
 const nextSave=h.read().update({...input,version:2,patch:{done:false}});await settle();assert.equal(calls.length,4);
 calls[3].resolve({ok:true,status:200,json:async()=>({note:{id:input.id,version:3,done:false}})});await nextSave;
});
