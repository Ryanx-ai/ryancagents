import {createHash} from 'node:crypto';
import {OfficeStorageError} from './office-store.mjs';
export const OPPORTUNITY_CATEGORIES=['active_direct','active_joint','warm_outcome_check','referral_pipeline','deferred_nurture','routing_or_verification_hold'];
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
 if(!keys(v,['snapshot','publishedAt','tags'])||!stamp(v.publishedAt)||!object(v.tags)||Object.keys(v.tags).length>500)fail('Stored opportunities need attention.',503);
 validateOpportunitySnapshot(v.snapshot);
 for(const [key,t] of Object.entries(v.tags))if(!id(key)||!keys(t,['star','bell','version'])||typeof t.star!=='boolean'||typeof t.bell!=='boolean'||!Number.isSafeInteger(t.version)||t.version<1)fail('Stored opportunity tags need attention.',503);
 return v;
}
export function opportunityView(v){return {...structuredClone(v.snapshot),publishedAt:v.publishedAt,records:v.snapshot.records.map(r=>({...structuredClone(r),tags:structuredClone(v.tags[r.id]||{star:false,bell:false,version:1})}))};}
export function ingestOpportunities(state,input,now=Date.now()){
 const next=validateOpportunitySnapshot(input),old=state.opportunities;
 if(Date.parse(next.artifactModifiedAt)>now+60000)fail('Snapshot artifact time is in the future.');
 if(old){if(digest(old.snapshot)===digest(next))return {changed:false,value:{ok:true,changed:false}};if(Date.parse(next.artifactModifiedAt)<=Date.parse(old.snapshot.artifactModifiedAt))fail('A newer Manager snapshot is required.',409);}
 state.opportunities={snapshot:next,publishedAt:new Date(now).toISOString(),tags:old?.tags||{}};
 return {value:{ok:true,changed:true}};
}
export function validateOpportunityTag(v){
 if(!keys(v,['id','version','tag','value'])||!id(v.id)||!Number.isSafeInteger(v.version)||v.version<1||!['star','bell'].includes(v.tag)||typeof v.value!=='boolean')fail('Invalid manual tag.');return v;
}
export function updateOpportunityTag(state,input){
 const v=validateOpportunityTag(input),o=state.opportunities;if(!o?.snapshot.records.some(r=>r.id===v.id))fail('Opportunity is no longer in this snapshot. Refresh the board.',404);
 const t=o.tags[v.id]||{star:false,bell:false,version:1};
 if(t.version!==v.version){if(t[v.tag]===v.value)return {changed:false,value:{id:v.id,tags:t}};fail('This tag changed on another screen. Refresh and try again.',409);}
 if(t[v.tag]===v.value)return {changed:false,value:{id:v.id,tags:t}};
 if(!o.tags[v.id]&&Object.keys(o.tags).length>=500)fail('Manual tag capacity reached; existing tags are kept.',409);
 const next={...t,[v.tag]:v.value,version:t.version+1};o.tags[v.id]=next;return {value:{id:v.id,tags:next}};
}
