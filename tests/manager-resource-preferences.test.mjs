import test from 'node:test';
import assert from 'node:assert/strict';
import {MANAGER_RESOURCE_KEY,MAX_CUSTOM_MANAGER_LINKS,emptyManagerPreferences,parseManagerPreferences,resolveManagerResources,managerResourceUrl,readManagerPreferences,changeManagerPreferences,changeManagerPreferencesLocked} from '../lib/manager-resource-preferences.mjs';
const defaults=Object.freeze([{id:'email',label:'Email',href:'https://mail.example.test/?authuser=work#inbox/thread',icon:'gmail'},{id:'proposal-studio',label:'Proposal Studio',href:'http://127.0.0.1:4174',icon:'studio',local:true}]);
const id=n=>`custom-00000000-0000-4000-8000-${String(n).padStart(12,'0')}`;
const link=(n=1)=>({id:id(n),label:`Pin ${n}`,href:`https://example.test/${n}?authuser=work#section`});
function storage(raw=null){let value=raw,writes=0;return {getItem:key=>key===MANAGER_RESOURCE_KEY?value:null,setItem:(key,next)=>{assert.equal(key,MANAGER_RESOURCE_KEY);value=next;writes++;},get raw(){return value;},get writes(){return writes;}};}
test('collapse is explicit, persisted across remount/refresh, and starts closed without a storage write',()=>{
 const saved=storage();assert.equal(readManagerPreferences(saved,defaults).collapsed,true);assert.equal(saved.writes,0);
 changeManagerPreferences(saved,defaults,{type:'collapse',collapsed:false});assert.equal(readManagerPreferences(saved,defaults).collapsed,false);
 changeManagerPreferences(saved,defaults,{type:'collapse',collapsed:true});assert.equal(readManagerPreferences(saved,defaults).collapsed,true);
});
test('safe URL validation preserves account query/hash and rejects executable or credentialed addresses',()=>{
 assert.equal(managerResourceUrl(defaults[0].href),defaults[0].href);assert.equal(managerResourceUrl('http://127.0.0.1:4174'),'http://127.0.0.1:4174/');
 for(const href of ['javascript:alert(1)','data:text/html,x','file:///tmp/a','https://user:pass@example.test','https://user@example.test','https://example.test\n/x','//example.test','ftp://example.test'])assert.throws(()=>managerResourceUrl(href));
});
test('add/edit/remove/undo preserve canonical defaults and sibling custom links',()=>{
 const saved=storage();changeManagerPreferences(saved,defaults,{type:'add',resource:link(1)});changeManagerPreferences(saved,defaults,{type:'add',resource:link(2)});
 changeManagerPreferences(saved,defaults,{type:'edit',id:'email',label:'Inbox',href:'https://mail.example.test/?authuser=other#drafts',expected:defaults[0]});
 const before=readManagerPreferences(saved,defaults),removed=changeManagerPreferences(saved,defaults,{type:'remove',id:id(1),expected:link(1)});
 assert.equal(removed.preferences.added.length,1);changeManagerPreferences(saved,defaults,{type:'restore',removed:removed.undo});
 assert.deepEqual(readManagerPreferences(saved,defaults),before);assert.equal(defaults[0].label,'Email');
 const hidden=changeManagerPreferences(saved,defaults,{type:'remove',id:'email',expected:resolveManagerResources(before,defaults)[0]});assert.equal(resolveManagerResources(hidden.preferences,defaults).some(item=>item.id==='email'),false);
 assert.equal(resolveManagerResources(changeManagerPreferences(saved,defaults,{type:'restore',removed:hidden.undo}).preferences,defaults)[0].label,'Inbox');
});
test('Studio may be renamed or removed/restored but its launcher URL cannot be replaced',()=>{
 const saved=storage();const result=changeManagerPreferences(saved,defaults,{type:'edit',id:'proposal-studio',label:'My proposals',href:defaults[1].href,expected:defaults[1]});
 const studio=resolveManagerResources(result.preferences,defaults).find(item=>item.id==='proposal-studio');assert.equal(studio.label,'My proposals');assert.equal(studio.href,defaults[1].href);assert.equal(studio.local,true);
 const before=saved.raw;assert.throws(()=>changeManagerPreferences(saved,defaults,{type:'edit',id:'proposal-studio',label:'Other',href:'https://example.test',expected:studio}));assert.equal(saved.raw,before);
});
test('unknown/corrupt envelopes are never overwritten and quota failures keep existing saved data',()=>{
 for(const raw of ['broken',JSON.stringify({...emptyManagerPreferences(),version:2}),JSON.stringify({...emptyManagerPreferences(),futureData:{keep:true}}),JSON.stringify({...emptyManagerPreferences(),edits:{'proposal-studio':{label:'Studio',href:'https://example.test'}}})]){
  const saved=storage(raw);assert.throws(()=>changeManagerPreferences(saved,defaults,{type:'collapse',collapsed:false}));assert.equal(saved.writes,0);assert.equal(saved.raw,raw);
 }
 const saved=storage();changeManagerPreferences(saved,defaults,{type:'add',resource:link()});const raw=saved.raw;
 assert.throws(()=>changeManagerPreferences({getItem:()=>raw,setItem:()=>{throw new Error('Quota');}},defaults,{type:'remove',id:id(1),expected:link()}));assert.equal(saved.raw,raw);
});
test('stale editing/removing cannot overwrite a newer edit, and re-read merges unrelated tab changes',()=>{
 const saved=storage();changeManagerPreferences(saved,defaults,{type:'add',resource:link()});
 changeManagerPreferences(saved,defaults,{type:'edit',id:id(1),label:'Updated elsewhere',href:link().href,expected:link()});const raw=saved.raw;
 assert.throws(()=>changeManagerPreferences(saved,defaults,{type:'edit',id:id(1),label:'Stale edit',href:link().href,expected:link()}),/changed in another tab/);
 assert.throws(()=>changeManagerPreferences(saved,defaults,{type:'remove',id:id(1),expected:link()}),/changed in another tab/);assert.equal(saved.raw,raw);
 changeManagerPreferences(saved,defaults,{type:'add',resource:link(2)});assert.equal(readManagerPreferences(saved,defaults).added[0].label,'Updated elsewhere');
});
test('custom pin bounds reject overflow, duplicate IDs and unexpected persisted fields',()=>{
 const preferences={...emptyManagerPreferences(),added:Array.from({length:MAX_CUSTOM_MANAGER_LINKS},(_,n)=>link(n+1))},saved=storage(JSON.stringify(preferences));
 assert.throws(()=>changeManagerPreferences(saved,defaults,{type:'add',resource:link(99)}));assert.equal(saved.writes,0);
 assert.throws(()=>parseManagerPreferences(JSON.stringify({...emptyManagerPreferences(),added:[link(),link()]}),defaults));
 assert.throws(()=>parseManagerPreferences(JSON.stringify({...emptyManagerPreferences(),added:[{...link(),token:'secret'}]}),defaults));
});
test('cross-tab lock wraps the latest read/write and queued cancellation never changes saved pins',async()=>{
 const saved=storage(),queued=[];
 const locks={request:(name,options,write)=>{assert.equal(name,MANAGER_RESOURCE_KEY);return new Promise((resolve,reject)=>queued.push(()=>{try{options.signal?.throwIfAborted();resolve(write());}catch(error){reject(error);}}));}};
 const first=changeManagerPreferencesLocked(saved,defaults,{type:'add',resource:link(1)},{locks});
 const second=changeManagerPreferencesLocked(saved,defaults,{type:'add',resource:link(2)},{locks});
 assert.equal(saved.writes,0);queued.shift()();await first;queued.shift()();await second;
 assert.deepEqual(readManagerPreferences(saved,defaults).added.map(item=>item.id),[id(1),id(2)]);
 const abort=new AbortController(),before=saved.raw;
 const cancelled=changeManagerPreferencesLocked(saved,defaults,{type:'remove',id:id(1),expected:link(1)},{locks,signal:abort.signal});
 abort.abort();queued.shift()();await assert.rejects(cancelled,{name:'AbortError'});assert.equal(saved.raw,before);
 const unmounted=changeManagerPreferencesLocked(saved,defaults,{type:'collapse',collapsed:false},{locks,canWrite:()=>false});
 queued.shift()();await assert.rejects(unmounted,{name:'AbortError'});assert.equal(saved.raw,before);
});
