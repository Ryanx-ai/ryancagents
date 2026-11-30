export const MANAGER_RESOURCE_KEY='ryan-manager-resources-v1';
export const MAX_CUSTOM_MANAGER_LINKS=40;
const limit=128*1024;
const record=value=>!!value&&typeof value==='object'&&!Array.isArray(value);
const exact=(value,keys)=>record(value)&&Object.keys(value).every(key=>keys.includes(key));
const fail=message=>{throw new Error(message);};
const customId=id=>typeof id==='string'&&/^custom-[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(id);

export function managerResourceLabel(value){
 if(typeof value!=='string'||/[\u0000-\u001f\u007f]/.test(value)||!value.trim()||value.trim().length>80)fail('Use a name between 1 and 80 characters.');
 return value.trim();
}
export function managerResourceUrl(value){
 if(typeof value!=='string'||/[\u0000-\u001f\u007f]/.test(value)||value.length>2048||!/^https?:\/\//i.test(value.trim()))fail('Use a full http:// or https:// address.');
 let url;try{url=new URL(value.trim());}catch{fail('Enter a valid web address.');}
 if(!['http:','https:'].includes(url.protocol)||url.username||url.password||!url.hostname)fail('Use a web address without embedded login credentials.');
 if(url.href.length>2048)fail('Keep the web address under 2,048 characters.');
 return url.href;
}
export function emptyManagerPreferences(){return {version:1,collapsed:true,hidden:[],edits:{},added:[]};}

export function parseManagerPreferences(raw,defaults){
 if(raw==null)return emptyManagerPreferences();
 if(typeof raw!=='string'||raw.length>limit)fail('Saved pins are too large to read safely. Existing data was preserved.');
 let value;try{value=JSON.parse(raw);}catch{fail('Saved pins could not be read. Existing data was preserved.');}
 if(!exact(value,['version','collapsed','hidden','edits','added'])||value.version!==1||typeof value.collapsed!=='boolean'||!Array.isArray(value.hidden)||!record(value.edits)||!Array.isArray(value.added))fail('Saved pins use an unsupported format. Existing data was preserved.');
 const defaultsById=new Map(defaults.map(item=>[item.id,item]));
 if(value.hidden.length>defaults.length||new Set(value.hidden).size!==value.hidden.length||value.hidden.some(id=>!defaultsById.has(id))||Object.keys(value.edits).length>defaults.length||value.added.length>MAX_CUSTOM_MANAGER_LINKS)fail('Saved pin settings are invalid. Existing data was preserved.');
 const edits={};
 for(const [id,edit] of Object.entries(value.edits)){
  if(!defaultsById.has(id)||!exact(edit,['label','href'])||typeof edit.label!=='string')fail('Saved pin settings are invalid. Existing data was preserved.');
  const label=managerResourceLabel(edit.label);
  if(id==='proposal-studio'&&Object.hasOwn(edit,'href'))fail('The Studio launcher address cannot be overridden. Existing data was preserved.');
  edits[id]={label,...(Object.hasOwn(edit,'href')?{href:managerResourceUrl(edit.href)}:{})};
 }
 const added=value.added.map(item=>{
  if(!exact(item,['id','label','href'])||!customId(item.id))fail('A saved custom pin is invalid. Existing data was preserved.');
  return {id:item.id,label:managerResourceLabel(item.label),href:managerResourceUrl(item.href)};
 });
 if(new Set(added.map(item=>item.id)).size!==added.length)fail('Saved pin IDs are duplicated. Existing data was preserved.');
 return {version:1,collapsed:value.collapsed,hidden:[...value.hidden],edits,added};
}

export function resolveManagerResources(preferences,defaults){
 return [...defaults.filter(item=>!preferences.hidden.includes(item.id)).map(item=>({...item,...preferences.edits[item.id]})),...preferences.added.map(item=>({...item,icon:'link'}))];
}
export function readManagerPreferences(storage,defaults){
 let raw;try{raw=storage.getItem(MANAGER_RESOURCE_KEY);}catch{fail('Browser storage is unavailable. Saved pins were not changed.');}
 return parseManagerPreferences(raw,defaults);
}

function currentResource(preferences,defaults,id,expected){
 const current=resolveManagerResources(preferences,defaults).find(item=>item.id===id);
 if(!current)fail('This pin was removed in another tab. Your edits are still here.');
 if(expected&&(current.label!==expected.label||current.href!==expected.href))fail('This pin changed in another tab. Your edits are still here; reopen it to review the latest version.');
 return current;
}

export function changeManagerPreferences(storage,defaults,change){
 const current=readManagerPreferences(storage,defaults);
 const next={...current,hidden:[...current.hidden],edits:{...current.edits},added:current.added.map(item=>({...item}))};
 const builtins=new Set(defaults.map(item=>item.id));let undo;
 if(change.type==='collapse'){
  if(typeof change.collapsed!=='boolean')fail('Invalid panel preference.');next.collapsed=change.collapsed;
 }else if(change.type==='add'){
  const item=change.resource;if(!item||!customId(item.id))fail('The new pin could not be identified. Try again.');
  if(next.added.length>=MAX_CUSTOM_MANAGER_LINKS)fail(`Keep up to ${MAX_CUSTOM_MANAGER_LINKS} custom pinned links in this browser.`);
  if(next.added.some(existing=>existing.id===item.id))fail('This pin already exists.');
  next.added.push({id:item.id,label:managerResourceLabel(item.label),href:managerResourceUrl(item.href)});
 }else if(change.type==='edit'){
  currentResource(current,defaults,change.id,change.expected);
  const label=managerResourceLabel(change.label),href=managerResourceUrl(change.href);
  if(builtins.has(change.id)){
   if(change.id==='proposal-studio'){
    if(href!==managerResourceUrl(defaults.find(item=>item.id===change.id).href))fail('Proposal Studio is managed by the local Studio launcher.');
    next.edits[change.id]={label};
   }else next.edits[change.id]={label,href};
  }else next.added=next.added.map(item=>item.id===change.id?{...item,label,href}:item);
 }else if(change.type==='remove'){
  const item=currentResource(current,defaults,change.id,change.expected);
  undo={resource:{id:item.id,label:item.label,href:item.href},builtin:builtins.has(item.id),index:next.added.findIndex(entry=>entry.id===item.id)};
  if(undo.builtin)next.hidden.push(item.id);else next.added=next.added.filter(entry=>entry.id!==item.id);
 }else if(change.type==='restore'){
  const removed=change.removed,item=removed?.resource;
  if(!item||typeof removed.builtin!=='boolean')fail('This removal could not be restored.');
  if(removed.builtin){if(!builtins.has(item.id))fail('This default pin is no longer available.');next.hidden=next.hidden.filter(id=>id!==item.id);}
  else{
   if(!customId(item.id)||!Number.isInteger(removed.index)||removed.index<0)fail('This removal could not be restored.');
   if(next.added.some(existing=>existing.id===item.id))fail('This pin is already present; nothing was overwritten.');
   if(next.added.length>=MAX_CUSTOM_MANAGER_LINKS)fail('The pin list is full. Remove another custom pin before restoring this one.');
   next.added.splice(Math.min(removed.index,next.added.length),0,{id:item.id,label:managerResourceLabel(item.label),href:managerResourceUrl(item.href)});
  }
 }else fail('Unknown pin change.');
 const serialized=JSON.stringify(next);if(serialized.length>limit)fail('Pinned links exceed browser storage limits. Nothing was changed.');
 // Validate our entire next envelope before writing. Unknown/corrupt existing
 // data fails on read above and is never silently replaced by defaults.
 const checked=parseManagerPreferences(serialized,defaults);
 try{storage.setItem(MANAGER_RESOURCE_KEY,serialized);}catch{fail('Pinned links could not be saved in this browser. Existing saved data was preserved.');}
 return {preferences:checked,undo};
}

/** Serialize whole-envelope writes across tabs when Web Locks is available. */
export async function changeManagerPreferencesLocked(storage,defaults,change,{locks,signal,canWrite=()=>true}={}){
 const write=()=>{
  signal?.throwIfAborted();
  if(!canWrite())throw new DOMException('Pin change cancelled.','AbortError');
  return changeManagerPreferences(storage,defaults,change);
 };
 return locks?locks.request(MANAGER_RESOURCE_KEY,{signal},write):write();
}
