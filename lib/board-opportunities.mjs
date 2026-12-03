import {createHash} from 'node:crypto';
import {OfficeStorageError} from './office-store.mjs';
export const OPPORTUNITY_CATEGORIES=['active_direct','active_joint','warm_outcome_check','referral_pipeline','deferred_nurture','routing_or_verification_hold','closed_or_excluded'];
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
const qualifiedStamp=v=>typeof v==='string'&&v.length<=40&&/^(20\d{2}-\d{2}-\d{2})T(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d{1,9})?(?:Z|[+-](?:0\d|1[0-4]):[0-5]\d)$/.test(v)&&day(v.slice(0,10))&&Number.isFinite(Date.parse(v));
function engagementReference(v){
 if(!keys(v,['type','ref'])||!['gmail','calendar','user_report'].includes(v.type)||!text(v.ref,2000)||!v.ref.trim()||/[\r\n]/.test(v.ref))return false;
 if(v.type==='user_report')return true;
 if(!v.ref.startsWith('https://'))return v.type==='gmail'?/^(?:(?:message|thread):)?[A-Za-z0-9_-]{6,256}$/.test(v.ref):/^[A-Za-z0-9_.:@-]{6,512}$/.test(v.ref);
 try{const u=new URL(v.ref);return !u.username&&!u.password&&(v.type==='gmail'?u.hostname==='mail.google.com':['calendar.google.com','www.google.com'].includes(u.hostname)&&u.pathname.startsWith('/calendar/'));}catch{return false;}
}
export function validateOpportunityEngagementAudit(v,now=Date.now()){
 if(!keys(v,['version','checkedAt','decisions'])||v.version!==1||!qualifiedStamp(v.checkedAt)||Date.parse(v.checkedAt)>now||!Array.isArray(v.decisions)||v.decisions.length>300)fail('Invalid opportunity engagement audit.');
 for(const d of v.decisions){
  if(!keys(d,['id','sourceKey','kind','checkedAt','summary','evidence'])||!id(d.id)||!(d.sourceKey===null||text(d.sourceKey,240)&&!!d.sourceKey.trim())||!['human_direct','human_referral','automatic_only','uncertain'].includes(d.kind)||!qualifiedStamp(d.checkedAt)||Date.parse(d.checkedAt)>Date.parse(v.checkedAt)||!text(d.summary,1200)||!d.summary.trim()||!Array.isArray(d.evidence)||d.evidence.length>8||d.evidence.some(e=>!engagementReference(e))||(d.kind!=='uncertain'&&!d.evidence.length))fail('Invalid opportunity engagement decision.');
 }
 if(new Set(v.decisions.map(d=>d.id)).size!==v.decisions.length)fail('Duplicate opportunity engagement identity.');
 return structuredClone(v);
}
export function validateOpportunitySourceSync(v,now=Date.now()){
 if(!keys(v,['kind','checkedAt','lastAttemptAt','sourceModifiedAt','revision','status','error','cadenceMinutes','refreshMode','coverage'])||v.kind!=='contact_map'||!['current','error'].includes(v.status)||v.cadenceMinutes!==45||v.refreshMode!=='existing_agent_cycle'||!qualifiedStamp(v.lastAttemptAt)||Date.parse(v.lastAttemptAt)>now||!text(v.revision,160)||(v.error!==undefined&&!text(v.error,500)))fail('Invalid Contact Map sync health.');
 if(!(v.checkedAt===null||qualifiedStamp(v.checkedAt))||!(v.sourceModifiedAt===null||qualifiedStamp(v.sourceModifiedAt))||(v.checkedAt!==null&&Date.parse(v.checkedAt)>Date.parse(v.lastAttemptAt))||(v.checkedAt!==null&&v.sourceModifiedAt!==null&&Date.parse(v.sourceModifiedAt)>Date.parse(v.checkedAt)+60000))fail('Invalid Contact Map source time.');
 if(v.status==='current'&&(!v.checkedAt||!v.sourceModifiedAt||!v.revision.trim()||v.error))fail('A successful source check is required.');
 if(v.coverage!==undefined&&(!keys(v.coverage,['mainRows','mapRows','apolloRows','excludedRows'])||Object.keys(v.coverage).length!==4||Object.values(v.coverage).some(n=>!Number.isSafeInteger(n)||n<0||n>1000000)))fail('Invalid Contact Map coverage.');
 return structuredClone(v);
}
export function validateOpportunityHealth(v,now=Date.now()){
 if(!keys(v,['sourceSync'])||!v.sourceSync)fail('Contact Map sync health is required.');
 return {sourceSync:validateOpportunitySourceSync(v.sourceSync,now)};
}
// A missed working-hours check stays overdue overnight. Only the next check
// after a successful late-day/off-hours observation receives the morning grace.
export function nextOpportunityCheckAt(checkedAt){
 if(!qualifiedStamp(checkedAt))return null;
 const shifted=new Date(Date.parse(checkedAt)+8*3600000),weekday=shifted.getUTCDay(),hour=shifted.getUTCHours();
 const start=Date.UTC(shifted.getUTCFullYear(),shifted.getUTCMonth(),shifted.getUTCDate());
 if(weekday>=1&&weekday<=5&&hour>=9&&hour<18){const next=shifted.getTime()+60*60000;if(next<start+18*3600000)return new Date(next-8*3600000).toISOString();}
 let next=start+(weekday>=1&&weekday<=5&&hour<9?0:86400000);
 while([0,6].includes(new Date(next).getUTCDay()))next+=86400000;
 return new Date(next+(9*60+45)*60000-8*3600000).toISOString();
}
export function opportunitySyncView(sync,now=Date.now()){
 const nextCheckAt=nextOpportunityCheckAt(sync.checkedAt);
 return {...structuredClone(sync),nextCheckAt,status:sync.status==='error'?'error':nextCheckAt&&now>=Date.parse(nextCheckAt)?'stale':'current'};
}
export function validateOpportunitySnapshot(v,now=Date.now()){
 if(!keys(v,['version','asOfDate','artifactModifiedAt','cutoff','records','sourceSync','engagementAudit'])||v.version!==1||!day(v.asOfDate)||!stamp(v.artifactModifiedAt)||!text(v.cutoff,1500)||!Array.isArray(v.records)||v.records.length>250||Buffer.byteLength(JSON.stringify(v))>512000)fail('Invalid opportunity snapshot.');
 if(v.sourceSync!==undefined)validateOpportunitySourceSync(v.sourceSync,now);
 if(v.engagementAudit!==undefined)validateOpportunityEngagementAudit(v.engagementAudit,now);
 const fields=['id','account','category','contact','email','stage','nextAction','nextActionDate','rsvp','limits','lastInteraction','freshness','links','engagementTier','engagementReason','sourceLabel','sourceKey','identityNote','legacyIds'];
 for(const r of v.records){
  if(!keys(r,fields)||!id(r.id)||!text(r.account,240)||!r.account.trim()||!OPPORTUNITY_CATEGORIES.includes(r.category)||!['contact','email','stage','nextAction','rsvp','limits','lastInteraction','freshness'].every(k=>text(r[k],2000))||!(r.nextActionDate===null||day(r.nextActionDate)||stamp(r.nextActionDate))||!Array.isArray(r.links)||r.links.length>5||r.links.some(l=>!keys(l,['label','url'])||!text(l.label,80)||!link(l.url)))fail('Invalid opportunity record.');
  if(r.engagementTier!==undefined&&!['tier1','tier2','none'].includes(r.engagementTier))fail('Invalid engagement tier.');
  for(const [key,max] of [['engagementReason',800],['sourceLabel',80],['sourceKey',240],['identityNote',800]])if(r[key]!==undefined&&!text(r[key],max))fail('Invalid opportunity provenance.');
  if(r.legacyIds!==undefined&&(!Array.isArray(r.legacyIds)||r.legacyIds.length>5||r.legacyIds.some(v=>!id(v))||new Set(r.legacyIds).size!==r.legacyIds.length))fail('Invalid opportunity aliases.');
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
function editVersion(record,entry,source,evidence){return digest([record,entry?.version||0,entry?.deleted||false,source||null,evidence||null]).slice(0,32);}
function reviewedEngagement(record,sourceKind,audit){
 if(!audit)return {sourceExcluded:false};
 const candidate=audit.decisions.find(d=>d.id===record.id),decision=candidate&&(candidate.sourceKey===null?!record.sourceKey:candidate.sourceKey===record.sourceKey)?candidate:null;
 const kind=decision?.kind,engagementTier=kind==='human_direct'?'tier1':kind==='human_referral'?'tier2':'none';
 let category=record.category;
 // The audit establishes authorship/engagement, never releases lifecycle holds.
 if(['active_direct','active_joint','referral_pipeline'].includes(category)){
  if(kind==='human_referral')category='referral_pipeline';
  else if(kind==='human_direct'&&category==='referral_pipeline')category='active_direct';
  else if(!['human_direct','human_referral'].includes(kind)&&sourceKind!=='manual')category='routing_or_verification_hold';
 }
 return {category,engagementTier,engagementReason:decision?decision.summary.slice(0,800):candidate?'Human engagement evidence did not match this source identity. Verification required.':'Human engagement has not been verified for this record.',sourceExcluded:kind==='automatic_only',...(decision?{engagementEvidence:structuredClone(decision)}:{})};
}
function allRows(v){
 const records=new Map(v.snapshot.records.map(r=>[r.id,{record:r,source:r,sourceKind:'snapshot'}]));
 for(const [key,entry] of Object.entries(v.overrides||{})){const source=records.get(key)?.source;records.set(key,{record:{...(source||entry.record),...entry.fields},source,sourceKind:source?'snapshot':'retained',entry});}
 for(const [key,entry] of Object.entries(v.manual||{}))records.set(key,{record:entry.record,sourceKind:'manual',entry});
 return [...records.values()].map(({record,source,sourceKind,entry})=>{const review=reviewedEngagement(record,sourceKind,v.snapshot.engagementAudit);return {...structuredClone(record),...review,sourceKind,sourceValues:source?Object.fromEntries(EDIT_FIELDS.map(k=>[k,source[k]])):null,overriddenFields:sourceKind==='manual'?[]:Object.keys(entry?.fields||{}),changedSourceFields:source&&entry?EDIT_FIELDS.filter(k=>source[k]!==entry.record[k]):[],manuallyEdited:!!entry,editVersion:editVersion(record,entry,source,review),deleted:entry?.deleted||false,tags:structuredClone(v.tags[record.id]||{star:false,bell:false,version:1})};});
}
function opportunityViewHeader(v,now){const {engagementAudit,...snapshot}=structuredClone(v.snapshot);return {...snapshot,...(engagementAudit?{engagementAudit:{version:1,checkedAt:engagementAudit.checkedAt}}:{}),...(v.snapshot.sourceSync?{sourceSync:opportunitySyncView(v.snapshot.sourceSync,now)}:{}),snapshotAvailable:!v.manualOnly,publishedAt:v.publishedAt};}
export function opportunityView(v,now=Date.now()){return {...opportunityViewHeader(v,now),records:allRows(v).filter(r=>!r.deleted&&!r.sourceExcluded).map(({deleted,...r})=>r)};}
export function opportunityAuditView(v,now=Date.now()){return {...opportunityViewHeader(v,now),records:allRows(v)};}
function migrateOpportunityIdentity(old,next,now){
 const tags=structuredClone(old?.tags||{}),manual=structuredClone(old?.manual||{}),overrides=structuredClone(old?.overrides||{});
 if(!old)return {tags,manual,overrides};
 const prior=new Map(old.snapshot.records.map(r=>[r.id,r])),incoming=new Set(next.records.map(r=>r.id)),claims=new Map();
 const exists=key=>prior.has(key)||!!tags[key]||!!overrides[key]||!!manual[key];
 for(const r of next.records)for(const alias of r.legacyIds||[]){if(alias===r.id||!exists(alias))continue;const targets=claims.get(alias)||new Set();targets.add(r.id);claims.set(alias,targets);}
 const targetAliases=new Map();
 for(const [alias,targets] of claims)for(const target of targets){const aliases=targetAliases.get(target)||[];aliases.push(alias);targetAliases.set(target,aliases);}
 for(const [alias,targets] of claims){
  const target=targets.size===1?[...targets][0]:null,newRecord=next.records.find(r=>r.id===target),oldRecord=prior.get(alias)||overrides[alias]?.record;
  const normalizeAccount=v=>String(v||'').toLowerCase().replace(/[^a-z0-9]/g,'');
  const verifiedUpgrade=oldRecord?.sourceKey==='company:'+normalizeAccount(oldRecord.account)&&/^uen:(?:\d{8}[A-Z]|[TSR]\d{2}[A-Z]{2}\d{4}[A-Z])$/.test(newRecord?.sourceKey||'')&&normalizeAccount(oldRecord.account)===normalizeAccount(newRecord.account);
  const sameEntity=!oldRecord?.sourceKey||!newRecord?.sourceKey||oldRecord.sourceKey===newRecord.sourceKey||verifiedUpgrade;
  const safe=target&&targetAliases.get(target)?.length===1&&!incoming.has(alias)&&!exists(target)&&!manual[alias]&&sameEntity;
  if(safe){
   if(tags[alias]){tags[target]=tags[alias];delete tags[alias];}
   if(overrides[alias]){overrides[target]={...overrides[alias],record:{...overrides[alias].record,id:target}};delete overrides[alias];}
   continue;
  }
  // Ambiguous aliases must not distribute a single edit/deletion to multiple
  // legal entities. Keep its prior context (and any tags) independently.
  if(!incoming.has(alias)&&!manual[alias]&&oldRecord){
   const context=overrides[alias]?.record||oldRecord,previousCategory=context.identityNote?.match(/Previous category: ([a-z_]+)\./)?.[1]||context.category;
   const message='Prior source identity retained for review; its alias conflicts with current source identities. Previous category: '+previousCategory+'.';
   if(overrides[alias])overrides[alias].record={...overrides[alias].record,category:'routing_or_verification_hold',identityNote:message};
   else{if(Object.keys(overrides).length>=MAX_MANUAL)fail('Identity review capacity reached; existing data was kept.',409);overrides[alias]={record:{...oldRecord,category:'routing_or_verification_hold',identityNote:message},fields:{},deleted:false,version:1,updatedAt:new Date(now).toISOString()};}
  }
 }
 return {tags,...(Object.keys(manual).length?{manual}:{}),...(Object.keys(overrides).length?{overrides}:{})};
}
function preserveEngagementDecisions(previous,incoming,now){
 if(!incoming)fail('The verified engagement audit must be preserved.',409);
 if(Date.parse(incoming.checkedAt)<Date.parse(previous.checkedAt))fail('An older engagement audit cannot replace current evidence.',409);
 const decisions=new Map(previous.decisions.map(d=>[d.id,d]));
 for(const decision of incoming.decisions){
  const prior=decisions.get(decision.id);
  // A replacement identity must be verified independently. Never transfer an
  // old source's engagement decision simply because its display ID matches.
  if(prior?.sourceKey===decision.sourceKey&&digest(prior)!==digest(decision)&&Date.parse(decision.checkedAt)<Date.parse(prior.checkedAt))fail('Older engagement evidence cannot replace this opportunity decision.',409);
  decisions.set(decision.id,decision);
 }
 // A partial receipt is additive. Omission cannot revive an automatic-only
 // record or erase prior human evidence, including retained edited records.
 return validateOpportunityEngagementAudit({...incoming,decisions:[...decisions.values()]},now);
}
export function ingestOpportunities(state,input,now=Date.now()){
 const next=validateOpportunitySnapshot(input,now),old=state.opportunities;
 if(Date.parse(next.artifactModifiedAt)>now+60000)fail('Snapshot artifact time is in the future.');
 if(next.sourceSync?.status==='error')fail('Publish failed source checks through the health endpoint; records were kept.');
 if(old){
  if(old.snapshot.engagementAudit){next.engagementAudit=preserveEngagementDecisions(old.snapshot.engagementAudit,next.engagementAudit,now);validateOpportunitySnapshot(next,now);}
  if(digest(old.snapshot)===digest(next))return {changed:false,value:{ok:true,changed:false}};
  if(old.snapshot.sourceSync&&!next.sourceSync)fail('The connected Contact Map source cannot be replaced by a legacy snapshot.',409);
  if(old.snapshot.sourceSync&&next.sourceSync&&(Date.parse(next.sourceSync.lastAttemptAt)<=Date.parse(old.snapshot.sourceSync.lastAttemptAt)||(old.snapshot.sourceSync.checkedAt&&Date.parse(next.sourceSync.checkedAt)<Date.parse(old.snapshot.sourceSync.checkedAt))||(old.snapshot.sourceSync.sourceModifiedAt&&Date.parse(next.sourceSync.sourceModifiedAt)<Date.parse(old.snapshot.sourceSync.sourceModifiedAt))))fail('A newer Contact Map source check is required.',409);
  if(Date.parse(next.artifactModifiedAt)<=Date.parse(old.snapshot.artifactModifiedAt))fail('A newer source snapshot is required.',409);
 }
 state.opportunities={snapshot:next,publishedAt:new Date(now).toISOString(),...migrateOpportunityIdentity(old,next,now)};
 return {value:{ok:true,changed:true}};
}
export function updateOpportunityHealth(state,input,now=Date.now()){
 const {sourceSync:incoming}=validateOpportunityHealth(input,now),o=state.opportunities;
 if(!o)fail('Publish the first opportunity snapshot before reporting source health.',404);
 const previous=o.snapshot.sourceSync;
 let next;
 if(incoming.status==='current'){
  if(!previous||incoming.revision!==previous.revision||Date.parse(incoming.sourceModifiedAt)!==Date.parse(previous.sourceModifiedAt))fail('Source revision changed; publish a verified snapshot first.',409);
  if(previous.checkedAt&&Date.parse(incoming.checkedAt)<Date.parse(previous.checkedAt))fail('An older source check cannot replace current health.',409);
  next={...incoming,...(previous.coverage?{coverage:structuredClone(previous.coverage)}:{})};
  if(!previous.coverage)delete next.coverage;
 }else{
  next={...incoming,checkedAt:previous?.checkedAt||null,sourceModifiedAt:previous?.sourceModifiedAt||null,revision:previous?.revision||''};
  if(previous?.coverage)next.coverage=structuredClone(previous.coverage);else delete next.coverage;
 }
 if(previous){
  if(Date.parse(next.lastAttemptAt)<Date.parse(previous.lastAttemptAt))fail('An older sync attempt cannot replace current health.',409);
  if(digest(previous)===digest(next))return {changed:false,value:{ok:true,changed:false,sourceSync:opportunitySyncView(previous,now)}};
  if(Date.parse(next.lastAttemptAt)===Date.parse(previous.lastAttemptAt))fail('This sync attempt conflicts with the saved source check.',409);
 }
 o.snapshot.sourceSync=next;
 return {value:{ok:true,changed:true,sourceSync:opportunitySyncView(next,now)}};
}
export function validateOpportunityTag(v){
 if(!keys(v,['id','version','tag','value'])||!id(v.id)||!Number.isSafeInteger(v.version)||v.version<1||!['star','bell'].includes(v.tag)||typeof v.value!=='boolean')fail('Invalid manual tag.');return v;
}
export function updateOpportunityTag(state,input){
 const v=validateOpportunityTag(input),o=state.opportunities;if(!o||!allRows(o).some(r=>r.id===v.id&&!r.deleted&&!r.sourceExcluded))fail('Opportunity is no longer on this board. Refresh the board.',404);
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
 const o=state.opportunities,existing=allRows(o).find(r=>r.id===v.id),value=()=>({opportunities:opportunityView(o,now)});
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
