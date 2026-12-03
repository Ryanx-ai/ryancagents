import {createHash} from 'node:crypto';
import {OfficeStorageError} from './office-store.mjs';
export const OPPORTUNITY_CATEGORIES=['active_direct','active_joint','warm_outcome_check','referral_pipeline','deferred_nurture','routing_or_verification_hold'];
const EDIT_FIELDS=['account','contact','email','stage','nextAction','nextActionDate'];
const MAX_MANUAL=250;
const object=v=>v&&typeof v==='object'&&!Array.isArray(v);
const keys=(v,a)=>object(v)&&Object.keys(v).every(k=>a.includes(k));
const stamp=v=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}T/.test(v)&&Number.isFinite(Date.parse(v));
const day=v=>typeof v==='string'&&/^20\d{2}-\d{2}-\d{2}$/.test(v)&&Number.isFinite(Date.parse(v))&&new Date(v).toISOString().slice(0,10)===v;
const text=(v,max)=>typeof v==='string'&&v.length<=max&&!/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(v);
const digest=v=>createHash('sha256').update(JSON.stringify(v)).digest('hex');
const id=v=>typeof v==='string'&&/^opp_[a-f0-9]{40}$/.test(v);
function fail(message,status=400){throw new OfficeStorageError('OPPORTUNITY_INPUT',message,status);}
function link(v){try{const u=new URL(v);return u.protocol==='https:'&&!u.username&&!u.password&&['docs.google.com','mail.google.com','calendar.google.com'].includes(u.hostname)&&v.length<=2000;}catch{return false;}}
export function validateOpportunitySnapshot(v){
 if(!keys(v,['version','asOfDate','artifactModifiedAt','cutoff','records'])||v.version!==1||!day(v.asOfDate)||!stamp(v.artifactModifiedAt)||!text(v.cutoff,1500)||!Array.isArray(v.records)||v.records.length>100)fail('Invalid opportunity snapshot.');
 const fields=['id','account','category','contact','email','stage','nextAction','nextActionDate','rsvp','limits','lastInteraction','freshness','links'];
 for(const r of v.records){
  if(!keys(r,fields)||!id(r.id)||!text(r.account,240)||!r.account.trim()||!OPPORTUNITY_CATEGORIES.includes(r.category)||!['contact','email','stage','nextAction','rsvp','limits','lastInteraction','freshness'].every(k=>text(r[k],2000))||!(r.nextActionDate===null||day(r.nextActionDate)||stamp(r.nextActionDate))||!Array.isArray(r.links)||r.links.length>5||r.links.some(l=>!keys(l,['label','url'])||!text(l.label,80)||!link(l.url)))fail('Invalid opportunity record.');
 }
 if(new Set(v.records.map(r=>r.id)).size!==v.records.length)fail('Duplicate opportunity identity.');
 return structuredClone(v);
}
export function projectManagerOpportunities(v,artifactModifiedAt){
 if(v?.schemaVersion!==1||!Array.isArray(v.records))fail('Manager inventory unavailable.');
 return validateOpportunitySnapshot({version:1,asOfDate:v.asOfSGTDate,artifactModifiedAt,cutoff:v.sourceCutoff,records:v.records.map(r=>({id:'opp_'+digest(r.account.trim().toLowerCase()).slice(0,40),account:r.account,category:r.category,contact:r.contact,email:r.email??'',stage:r.account==='MOH Healthcare Finance Group (HFG)'?'Joint Ryan + Zuyang · scoping approach / local draft':r.stage,nextAction:r.nextAction,nextActionDate:r.nextActionDate,rsvp:r.rsvp,limits:r.limits,lastInteraction:r.lastInteraction,freshness:r.sourceFreshness,links:(r.sources||[]).filter(s=>link(s.url)).slice(0,5).map(s=>({label:s.sheet||'Source email',url:s.url}))}))});
}
export function checkedOpportunities(v){
 if(!keys(v,['snapshot','publishedAt','tags','manual','overrides','manualOnly'])||!stamp(v.publishedAt)||!object(v.tags)||Object.keys(v.tags).length>500||(v.manualOnly!==undefined&&typeof v.manualOnly!=='boolean'))fail('Stored opportunities need attention.',503);
 validateOpportunitySnapshot(v.snapshot);
 for(const [key,t] of Object.entries(v.tags))if(!id(key)||!keys(t,['star','bell','version'])||typeof t.star!=='boolean'||typeof t.bell!=='boolean'||!Number.isSafeInteger(t.version)||t.version<1)fail('Stored opportunity tags need attention.',503);
 for(const name of ['manual','overrides']){
  if(v[name]===undefined)continue;
  if(!object(v[name])||Object.keys(v[name]).length>MAX_MANUAL)fail('Stored opportunity edits need attention.',503);
  for(const [key,entry] of Object.entries(v[name])){
   if(!id(key)||!keys(entry,['record','fields','deleted','version','updatedAt'])||entry.record?.id!==key||typeof entry.deleted!=='boolean'||!Number.isSafeInteger(entry.version)||entry.version<1||!stamp(entry.updatedAt))fail('Stored opportunity edits need attention.',503);
   validateOpportunitySnapshot({...v.snapshot,records:[entry.record]});
   if(!keys(entry.fields,EDIT_FIELDS)||Object.keys(entry.fields).some(k=>!validField(k,entry.fields[k])))fail('Stored opportunity edits need attention.',503);
  }
 }
 if(Object.keys(v.manual||{}).some(key=>v.overrides?.[key]))fail('Stored opportunity identities conflict.',503);
 return v;
}
function validField(key,value){return key==='nextActionDate'?(value===null||day(value)||stamp(value)):text(value,key==='account'?240:2000)&&(key!=='account'||!!value.trim());}
function editVersion(record,entry){return digest([record,entry?.version||0,entry?.deleted||false]).slice(0,32);}
function allRows(v){
 const records=new Map(v.snapshot.records.map(r=>[r.id,{record:r,sourceKind:'snapshot'}]));
 for(const [key,entry] of Object.entries(v.overrides||{})){const source=records.get(key);records.set(key,{record:{...(source?.record||entry.record),...entry.fields},sourceKind:source?'snapshot':'retained',entry});}
 for(const [key,entry] of Object.entries(v.manual||{}))records.set(key,{record:entry.record,sourceKind:'manual',entry});
 return [...records.values()].map(({record,sourceKind,entry})=>({...structuredClone(record),sourceKind,manuallyEdited:!!entry,editVersion:editVersion(record,entry),deleted:entry?.deleted||false,tags:structuredClone(v.tags[record.id]||{star:false,bell:false,version:1})}));
}
export function opportunityView(v){return {...structuredClone(v.snapshot),snapshotAvailable:!v.manualOnly,publishedAt:v.publishedAt,records:allRows(v).filter(r=>!r.deleted).map(({deleted,...r})=>r)};}
export function ingestOpportunities(state,input,now=Date.now()){
 const next=validateOpportunitySnapshot(input),old=state.opportunities;
 if(Date.parse(next.artifactModifiedAt)>now+60000)fail('Snapshot artifact time is in the future.');
 if(old){if(digest(old.snapshot)===digest(next))return {changed:false,value:{ok:true,changed:false}};if(Date.parse(next.artifactModifiedAt)<=Date.parse(old.snapshot.artifactModifiedAt))fail('A newer Manager snapshot is required.',409);}
 state.opportunities={snapshot:next,publishedAt:new Date(now).toISOString(),tags:old?.tags||{},...(old?.manual?{manual:old.manual}:{}),...(old?.overrides?{overrides:old.overrides}:{})};
 return {value:{ok:true,changed:true}};
}
export function validateOpportunityTag(v){
 if(!keys(v,['id','version','tag','value'])||!id(v.id)||!Number.isSafeInteger(v.version)||v.version<1||!['star','bell'].includes(v.tag)||typeof v.value!=='boolean')fail('Invalid manual tag.');return v;
}
export function updateOpportunityTag(state,input){
 const v=validateOpportunityTag(input),o=state.opportunities;if(!o||!allRows(o).some(r=>r.id===v.id&&!r.deleted))fail('Opportunity is no longer on this board. Refresh the board.',404);
 const t=o.tags[v.id]||{star:false,bell:false,version:1};
 if(t.version!==v.version){if(t[v.tag]===v.value)return {changed:false,value:{id:v.id,tags:t}};fail('This tag changed on another screen. Refresh and try again.',409);}
 if(t[v.tag]===v.value)return {changed:false,value:{id:v.id,tags:t}};
 if(!o.tags[v.id]&&Object.keys(o.tags).length>=500)fail('Manual tag capacity reached; existing tags are kept.',409);
 const next={...t,[v.tag]:v.value,version:t.version+1};o.tags[v.id]=next;return {value:{id:v.id,tags:next}};
}
export function validateOpportunityEdit(v){
 if(!keys(v,['op','id','version','fields'])||!['create','edit','delete','restore'].includes(v.op)||!id(v.id))fail('Invalid opportunity edit.');
 if(v.op==='create'){if(v.version!==undefined)fail('New opportunities must not have a version.');}
 else if(typeof v.version!=='string'||!/^[a-f0-9]{32}$/.test(v.version))fail('Refresh this opportunity before editing.');
 if(['create','edit'].includes(v.op)){
  if(!keys(v.fields,EDIT_FIELDS)||Object.keys(v.fields).length!==EDIT_FIELDS.length||EDIT_FIELDS.some(k=>!validField(k,v.fields[k])))fail('Add a name and valid opportunity details.');
 }else if(v.fields!==undefined)fail('Unexpected opportunity fields.');
 return v;
}
export function updateOpportunity(state,input,now=Date.now()){
 const v=validateOpportunityEdit(input),at=new Date(now).toISOString();
 if(!state.opportunities){
  if(v.op!=='create')fail('Opportunity unavailable. Refresh the board.',404);
  const date=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Singapore',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(now));
  state.opportunities={snapshot:{version:1,asOfDate:date,artifactModifiedAt:'2000-01-01T00:00:00.000Z',cutoff:'No Manager snapshot has been published.',records:[]},publishedAt:at,tags:{},manualOnly:true};
 }
 const o=state.opportunities,existing=allRows(o).find(r=>r.id===v.id),value=()=>({opportunities:opportunityView(o)});
 if(v.op==='create'){
  if(existing){if(existing.sourceKind==='manual'&&!existing.deleted&&EDIT_FIELDS.every(k=>existing[k]===v.fields[k]))return {changed:false,value:value()};fail('This opportunity identity already exists. Refresh before retrying.',409);}
  if(Object.keys(o.manual||{}).length>=MAX_MANUAL)fail('Manual opportunity capacity reached; existing records were kept.',409);
  const record={id:v.id,...v.fields,category:'active_direct',rsvp:'',limits:'Manual board entry; no sends or source changes.',lastInteraction:'Added manually in HQ.',freshness:'Manual entry; not a verified agent snapshot.',links:[]};
  o.manual??={};o.manual[v.id]={record,fields:{...v.fields},deleted:false,version:1,updatedAt:at};return {value:value()};
 }
 if(!existing)fail('Opportunity unavailable. Refresh the board.',404);
 if(existing.editVersion!==v.version)fail('This opportunity changed on another screen or in a newer snapshot. Refresh and review before saving.',409);
 if(v.op!=='restore'&&existing.deleted)fail('This opportunity was removed from the board.',409);
 const bucket=existing.sourceKind==='manual'?'manual':'overrides',previous=o[bucket]?.[v.id];
 if(!previous&&Object.keys(o[bucket]||{}).length>=MAX_MANUAL)fail('Manual edit capacity reached; existing records were kept.',409);
 const source=o.snapshot.records.find(r=>r.id===v.id)||previous?.record;
 const fields={...(previous?.fields||{})};
 if(v.op==='edit')for(const key of EDIT_FIELDS)if(existing[key]!==v.fields[key])fields[key]=v.fields[key];
 const deleted=v.op==='delete'?true:v.op==='restore'?false:existing.deleted;
 if(deleted===existing.deleted&&(v.op!=='edit'||EDIT_FIELDS.every(k=>existing[k]===v.fields[k])))return {changed:false,value:value()};
 o[bucket]??={};
 o[bucket][v.id]={record:bucket==='manual'?{...source,...fields}:structuredClone(source),fields,deleted,version:(previous?.version||0)+1,updatedAt:at};
 return {value:value()};
}
