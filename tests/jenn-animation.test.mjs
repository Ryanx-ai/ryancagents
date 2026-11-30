import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {stripTypeScriptTypes} from 'node:module';

const moduleURL=source=>`data:text/javascript;base64,${Buffer.from(source).toString('base64')}`;
const same=(a,b)=>!!a&&a.length===b.length&&a.every((value,index)=>Object.is(value,b[index]));

// Exercise the actual component's effect/timing and frame selection. The final
// JSX is replaced only with inspection data so no browser or React renderer is
// needed; the production timer and crop calculations remain unchanged.
async function mount(t,initial={}){
 const slots=[],effects=[];let cursor=0,updates=0,disposed=false;
 const hooks={
  useState(initial){const i=cursor++;const slot=slots[i]??={value:typeof initial==='function'?initial():initial};return [slot.value,next=>{updates++;slot.value=typeof next==='function'?next(slot.value):next;}];},
  useEffect(effect,deps){const i=cursor++;if(same(slots[i]?.deps,deps))return;const previous=slots[i];const slot=slots[i]={deps,cleanup:previous?.cleanup};effects.push(()=>{slot.cleanup?.();slot.cleanup=effect();});},
 };
 const key=`__jennHooks_${crypto.randomUUID().replaceAll('-','')}`;globalThis[key]=hooks;
 const reactURL=moduleURL(['useEffect','useState'].map(name=>`export const ${name}=(...args)=>globalThis[${JSON.stringify(key)}].${name}(...args);`).join('\n'));
 let source=await readFile(new URL('../components/JennSprite.tsx',import.meta.url),'utf8');
 assert.ok(source.includes(' return <span'),'the component fixture must include the real render boundary');
 source=source.slice(0,source.indexOf(' return <span'))+' return {row,index,sheet,frame,sequence,atlas,scale,floor};\n}';
 source=stripTypeScriptTypes(source)
  .replace("from 'react'",`from '${reactURL}'`)
  .replace("import atlases from '../lib/jenn-atlases.json';",`const atlases=${await readFile(new URL('../lib/jenn-atlases.json',import.meta.url),'utf8')};`)
  .replace("'../lib/wardrobe.mjs'",JSON.stringify(new URL('../lib/wardrobe.mjs',import.meta.url).href))
  .replace("import styles from './JennSprite.module.css';",'');
 const {default:JennSprite}=await import(moduleURL(source));
 const priorDocument=globalThis.document,priorWindow=globalThis.window;
 const document=new EventTarget(),window=new EventTarget(),media=new EventTarget();
 document.visibilityState='visible';media.matches=false;window.matchMedia=()=>media;
 globalThis.document=document;globalThis.window=window;t.mock.timers.enable({apis:['setTimeout']});
 let props={outfit:'dress',pose:'walk-right',size:192,...initial};
 function render(next={}){props={...props,...next};cursor=0;const result=JennSprite(props);for(const effect of effects.splice(0))effect();return result;}
 function dispose(){if(disposed)return;disposed=true;for(const slot of slots)slot.cleanup?.();}
 t.after(()=>{dispose();delete globalThis[key];if(priorDocument===undefined)delete globalThis.document;else globalThis.document=priorDocument;if(priorWindow===undefined)delete globalThis.window;else globalThis.window=priorWindow;});
 render();
 return {read:()=>render(),render,dispose,updates:()=>updates,advance:ms=>t.mock.timers.tick(ms),
  hide(hidden){document.visibilityState=hidden?'hidden':'visible';document.dispatchEvent(new Event('visibilitychange'));},
  reduce(value){media.matches=value;media.dispatchEvent(new Event('change'));},
  pageshow(){window.dispatchEvent(new Event('pageshow'));},
 };
}

test('Jenn uses all eight native walk frames over 850ms, preserving height and floor in both outfits/directions',async t=>{
 const h=await mount(t);
 for(const outfit of ['dress','athleisure'])for(const [pose,row] of [['walk-right',1],['walk-left',2]]){
  h.render({outfit,pose});
  assert.equal(h.read().row,row);assert.equal(h.read().index,0);assert.equal(h.read().sheet,`/assets/jenn-${outfit}-walk.png`);
  for(let i=0;i<8;i++){
   const current=h.read();assert.equal(current.index,i);
   assert.ok(Math.abs(current.frame.height*current.scale-160)<3);assert.equal(current.floor,198);
   assert.ok(current.frame.x+current.frame.width<=current.atlas.width);
   assert.ok(current.frame.y+current.frame.height<=current.atlas.height);
   h.advance(850/8);
  }
  assert.equal(h.read().index,0,'the final stride loops to contact without an extra blank frame');
 }
 h.render({outfit:'dress',pose:'working'});assert.equal(h.read().row,7);assert.equal(h.read().sheet,'/assets/jenn-dress.png');
 h.advance(200);assert.equal(h.read().index,1);
 h.render({pose:'rbf'});h.advance(399);assert.equal(h.read().index,0);h.advance(1);assert.equal(h.read().index,1);
});

test('Jenn pauses on still, hidden and reduced motion, then cleans every timer/listener on unmount',async t=>{
 const h=await mount(t);h.advance(850/8);assert.equal(h.read().index,1);
 h.render({still:true});assert.equal(h.read().index,0);const stillUpdates=h.updates();h.advance(5000);assert.equal(h.updates(),stillUpdates);
 h.render({still:false});h.advance(850/8);assert.equal(h.read().index,1);
 h.hide(true);assert.equal(h.read().index,0);const hiddenUpdates=h.updates();h.advance(5000);assert.equal(h.updates(),hiddenUpdates);
 h.hide(false);h.advance(850/8);assert.equal(h.read().index,1);
 h.reduce(true);assert.equal(h.read().index,0);const reducedUpdates=h.updates();h.advance(5000);assert.equal(h.updates(),reducedUpdates);
 h.reduce(false);h.advance(850/8);assert.equal(h.read().index,1);
 h.dispose();const lastUpdates=h.updates();h.advance(5000);h.hide(true);h.hide(false);h.reduce(true);h.pageshow();assert.equal(h.updates(),lastUpdates);
});
