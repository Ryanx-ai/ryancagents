import test from 'node:test';import assert from 'node:assert/strict';
import {projectManagerOpportunities,ingestOpportunities,updateOpportunityTag,validateOpportunitySnapshot,updateOpportunity,opportunityView,checkedOpportunities,validateOpportunityEdit,validateOpportunitySourceSync,updateOpportunityHealth,nextOpportunityCheckAt} from '../lib/board-opportunities.mjs';
import {newBoardState,atomicBoardUpdate,boardView,createBoardNote} from '../lib/board.mjs';
const now=Date.parse('2026-12-02T10:00:00Z');
const record=(account='Example',category='active_direct')=>({account,category,contact:'Sample Contact',email:'sample@example.com',stage:'Discussion',nextAction:'Review scope',nextActionDate:null,rsvp:'Not confirmed',limits:'No send authority',lastInteraction:'Scoping email only',sourceFreshness:'Dated source',sources:[{sheet:'Contact Map',url:'https://docs.google.com/spreadsheets/d/example/edit'},{path:'/private/file'},{url:'https://evil.example/token'}]});
const source=(records=[record()])=>({schemaVersion:1,asOfSGTDate:'2026-12-02',sourceCutoff:'Manual inventory',records});
const snapshot=(records,at=now)=>projectManagerOpportunities(source(records),new Date(at).toISOString());
test('projection keeps stable identities, category boundaries and strips local paths/unapproved links',()=>{
 const a=snapshot([record(),record('Deferred','deferred_nurture')]),b=snapshot([record('Deferred','deferred_nurture'),record()]);assert.equal(a.records[0].id,b.records[1].id);assert.equal(a.records[1].category,'deferred_nurture');assert.equal(a.records[0].links.length,1);assert.doesNotMatch(JSON.stringify(a),/private|evil/);
 assert.throws(()=>validateOpportunitySnapshot({...a,records:[...a.records,a.records[0]]}));assert.throws(()=>validateOpportunitySnapshot({...a,asOfDate:'2026-02-30'}));
 const hfg=snapshot([record('MOH Healthcare Finance Group (HFG)','active_joint')]);assert.match(hfg.records[0].stage,/scoping approach \/ local draft/);
});
test('private board retains tags through publication and rejects stale conflicting edits without source mutation',()=>{
 const s=newBoardState(),p=snapshot();ingestOpportunities(s,p,now);const id=p.records[0].id;
 updateOpportunityTag(s,{id,version:1,tag:'star',value:true});const before=JSON.stringify(s.opportunities.snapshot);
 assert.throws(()=>updateOpportunityTag(s,{id,version:1,tag:'bell',value:true}),e=>e.status===409);
 assert.equal(updateOpportunityTag(s,{id,version:1,tag:'star',value:true}).changed,false);
 assert.equal(JSON.stringify(s.opportunities.snapshot),before);
 const newer=snapshot([record(),record('Other')],now+1000);ingestOpportunities(s,newer,now+1000);assert.equal(boardView(s).opportunities.records[0].tags.star,true);assert.equal(ingestOpportunities(s,newer,now+1000).changed,false);assert.throws(()=>ingestOpportunities(s,p,now+2000));
 assert.throws(()=>updateOpportunityTag(s,{id,version:2,tag:'send',value:true}));assert.equal(s.calendar.length,0);
});
test('concurrent CAS writers preserve notes and independent opportunity tags',async()=>{
 let value=newBoardState(),etag=0;const p=snapshot([record(),record('Other')]);ingestOpportunities(value,p,now);
 const adapter={read:async()=>({value:structuredClone(value),etag:String(etag)}),write:async(v,e)=>{if(e!==String(etag))throw Object.assign(Error('conflict'),{conflict:true});value=structuredClone(v);etag++;},isConflict:e=>e.conflict};
 await Promise.all([atomicBoardUpdate(adapter,s=>updateOpportunityTag(s,{id:p.records[0].id,version:1,tag:'star',value:true})),atomicBoardUpdate(adapter,s=>updateOpportunityTag(s,{id:p.records[1].id,version:1,tag:'bell',value:true})),atomicBoardUpdate(adapter,s=>createBoardNote(s,{id:'00000000-0000-4000-8000-000000000001',date:'2026-12-02',title:'Keep this',body:'',color:'yellow'},now))]);
 assert.equal(value.manual.length,1);assert.equal(value.opportunities.tags[p.records[0].id].star,true);assert.equal(value.opportunities.tags[p.records[1].id].bell,true);
});
const editFields=r=>({account:r.account,contact:r.contact,email:r.email,stage:r.stage,nextAction:r.nextAction,nextActionDate:r.nextActionDate});
const current=(s,id)=>opportunityView(s.opportunities).records.find(r=>r.id===id);
test('manual field overrides and delete tombstones survive newer source snapshots without mutating them',()=>{
 const s=newBoardState(),p=snapshot([record(),record('Remove')]);ingestOpportunities(s,p,now);const [keep,remove]=opportunityView(s.opportunities).records;
 updateOpportunity(s,{op:'edit',id:keep.id,version:keep.editVersion,fields:{...editFields(keep),nextAction:'Ryan will call himself'}},now);
 updateOpportunityTag(s,{id:keep.id,version:1,tag:'star',value:true});
 updateOpportunity(s,{op:'delete',id:remove.id,version:remove.editVersion},now);
 assert.deepEqual(s.opportunities.snapshot,p);
 const newer=snapshot([{...record(),stage:'Source stage changed',nextAction:'Source suggestion'},record('Remove')],now+1000);
 ingestOpportunities(s,newer,now+1000);checkedOpportunities(s.opportunities);
 const result=opportunityView(s.opportunities);assert.equal(result.records.length,1);assert.equal(result.records[0].nextAction,'Ryan will call himself');assert.equal(result.records[0].stage,'Source stage changed');assert.equal(result.records[0].tags.star,true);assert.equal(s.calendar.length,0);
 // A missing source row must not erase Ryan's explicit edit; its provenance changes.
 ingestOpportunities(s,snapshot([],now+2000),now+2000);assert.equal(current(s,keep.id).sourceKind,'retained');assert.equal(current(s,keep.id).nextAction,'Ryan will call himself');assert.equal(current(s,remove.id),undefined);
});
test('manual creation works before first publication and survives source replacement and retry',()=>{
 const s=newBoardState(),id='opp_'+'b'.repeat(40),fields=editFields(record('Manual account'));
 updateOpportunity(s,{op:'create',id,fields},now);checkedOpportunities(s.opportunities);assert.equal(opportunityView(s.opportunities).snapshotAvailable,false);
 assert.equal(updateOpportunity(s,{op:'create',id,fields},now+1).changed,false);
 assert.throws(()=>updateOpportunity(s,{op:'create',id,fields:{...fields,account:'Other'}},now),e=>e.status===409);
 ingestOpportunities(s,snapshot(),now);const row=current(s,id);assert.equal(row.sourceKind,'manual');assert.equal(opportunityView(s.opportunities).snapshotAvailable,true);
 updateOpportunity(s,{op:'edit',id,version:row.editVersion,fields:{...fields,stage:'Call planned'}},now+1000);
 assert.equal(current(s,id).stage,'Call planned');assert.equal(opportunityView(s.opportunities).records.length,2);checkedOpportunities(s.opportunities);
});
test('stale field edits and deletes conflict after user or source changes; tag-only changes are independent',()=>{
 const s=newBoardState();ingestOpportunities(s,snapshot(),now);const row=opportunityView(s.opportunities).records[0];
 updateOpportunityTag(s,{id:row.id,version:1,tag:'bell',value:true});assert.equal(current(s,row.id).editVersion,row.editVersion);
 const edit={op:'edit',id:row.id,version:row.editVersion,fields:{...editFields(row),stage:'My revision'}};
 updateOpportunity(s,edit,now);assert.throws(()=>updateOpportunity(s,edit,now),e=>e.status===409);assert.throws(()=>updateOpportunity(s,{op:'delete',id:row.id,version:row.editVersion},now),e=>e.status===409);
 const before=current(s,row.id);ingestOpportunities(s,snapshot([{...record(),contact:'New source contact'}],now+1000),now+1000);
 assert.throws(()=>updateOpportunity(s,{op:'edit',id:row.id,version:before.editVersion,fields:editFields(before)},now+1000),e=>e.status===409);
 assert.equal(current(s,row.id).contact,'New source contact');assert.equal(current(s,row.id).stage,'My revision');
});
test('atomic opportunity edits and board notes retain independent changes across CAS retries',async()=>{
 let value=newBoardState(),etag=0;ingestOpportunities(value,snapshot([record(),record('Other')]),now);
 const [a,b]=opportunityView(value.opportunities).records;
 const adapter={read:async()=>({value:structuredClone(value),etag:String(etag)}),write:async(v,e)=>{if(e!==String(etag))throw Object.assign(Error('conflict'),{conflict:true});value=structuredClone(v);etag++;},isConflict:e=>e.conflict};
 await Promise.all([atomicBoardUpdate(adapter,s=>updateOpportunity(s,{op:'edit',id:a.id,version:a.editVersion,fields:{...editFields(a),nextAction:'My call'}},now)),atomicBoardUpdate(adapter,s=>updateOpportunity(s,{op:'delete',id:b.id,version:b.editVersion},now)),atomicBoardUpdate(adapter,s=>createBoardNote(s,{id:'00000000-0000-4000-8000-000000000002',date:'2026-12-02',title:'Keep note',body:'',color:'yellow'},now))]);
 assert.equal(value.manual.length,1);assert.equal(current(value,a.id).nextAction,'My call');assert.equal(current(value,b.id),undefined);checkedOpportunities(value.opportunities);
});
test('manual edit validation rejects malformed input and stored corruption without silently resetting old state',()=>{
 const s=newBoardState();ingestOpportunities(s,snapshot(),now);assert.equal(checkedOpportunities(s.opportunities),s.opportunities);
 const row=opportunityView(s.opportunities).records[0],input={op:'edit',id:row.id,version:row.editVersion,fields:editFields(row)};
 for(const bad of [{...input,command:'send'},{...input,fields:{...input.fields,account:' '}},{...input,fields:{...input.fields,nextActionDate:'2026-02-30'}},{...input,version:'1'},{...input,fields:{...input.fields,category:'active_direct'}},{...input,fields:{...input.fields,nextAction:'x'.repeat(2001)}}])assert.throws(()=>validateOpportunityEdit(bad));
 assert.throws(()=>checkedOpportunities({...s.opportunities,manual:{bad:{}}}));
 assert.throws(()=>checkedOpportunities({...s.opportunities,overrides:[]}),e=>e.status===503);
});
const sync=(at=now,extra={})=>({kind:'contact_map',checkedAt:new Date(at).toISOString(),lastAttemptAt:new Date(at).toISOString(),sourceModifiedAt:new Date(now-1000).toISOString(),revision:'drive-version-1',status:'current',cadenceMinutes:45,refreshMode:'existing_agent_cycle',coverage:{mainRows:20,mapRows:20,apolloRows:10,excludedRows:30},...extra});
const connected=(records,at=now,extra={})=>({...snapshot(records,at),sourceSync:sync(at,extra)});
const canonical=(r,key,aliases=[])=>({...r,id:'opp_'+key.repeat(40),sourceKey:'uen:'+key,legacyIds:aliases,engagementTier:'tier1',engagementReason:'Substantive human reply',sourceLabel:'Contact Map'});
test('legacy snapshots remain readable; bounded connected provenance and tiers are validated',()=>{
 const p=snapshot(),s=newBoardState();ingestOpportunities(s,p,now);assert.equal(opportunityView(s.opportunities,now).sourceSync,undefined);
 const good=connected();good.records[0]={...good.records[0],engagementTier:'tier2',engagementReason:'Redirected to relevant owner',category:'closed_or_excluded',sourceLabel:'Contact Map',sourceKey:'uen:123',identityNote:'Separate legal entity',legacyIds:['opp_'+'a'.repeat(40)]};
 assert.deepEqual(validateOpportunitySnapshot(good,now),good);
 for(const patch of [{engagementTier:'buying'},{engagementReason:'x'.repeat(801)},{sourceKey:'x'.repeat(241)},{sourceLabel:'x'.repeat(81)},{identityNote:'x'.repeat(801)},{legacyIds:Array(6).fill('opp_'+'a'.repeat(40))},{legacyIds:['bad']}])assert.throws(()=>validateOpportunitySnapshot({...good,records:[{...good.records[0],...patch}]},now));
 assert.throws(()=>validateOpportunitySnapshot({...good,records:Array.from({length:251},(_,n)=>({...good.records[0],id:'opp_'+n.toString(16).padStart(40,'0')}))},now));
 const large={...good,records:Array.from({length:250},(_,n)=>({...good.records[0],id:'opp_'+n.toString(16).padStart(40,'0'),nextAction:'x'.repeat(2000)}))};assert.throws(()=>validateOpportunitySnapshot(large,now));
 for(const patch of [{checkedAt:null},{sourceModifiedAt:null},{revision:''},{lastAttemptAt:new Date(now+1).toISOString()},{checkedAt:new Date(now+1).toISOString()},{lastAttemptAt:'2026-02-30T09:00:00Z'},{checkedAt:'2026-12-02T24:00:00Z'},{cadenceMinutes:15},{refreshMode:'live'},{coverage:{mainRows:1}}])assert.throws(()=>validateOpportunitySourceSync(sync(now,patch),now));
});
test('unchanged source health advances verified freshness without replacing data, edits, tags or publication time',()=>{
 const s=newBoardState();ingestOpportunities(s,connected(),now);const row=current(s,s.opportunities.snapshot.records[0].id);
 updateOpportunity(s,{op:'edit',id:row.id,version:row.editVersion,fields:{...editFields(row),nextAction:'My action'}},now);updateOpportunityTag(s,{id:row.id,version:1,tag:'bell',value:true});
 const preserved=structuredClone(s.opportunities),health={sourceSync:sync(now+45000,{coverage:{mainRows:99,mapRows:99,apolloRows:99,excludedRows:99}})};
 assert.equal(updateOpportunityHealth(s,health,now+45000).value.changed,true);
 assert.deepEqual(s.opportunities.snapshot.records,preserved.snapshot.records);assert.deepEqual(s.opportunities.overrides,preserved.overrides);assert.deepEqual(s.opportunities.tags,preserved.tags);assert.equal(s.opportunities.publishedAt,preserved.publishedAt);
 assert.equal(s.opportunities.snapshot.sourceSync.checkedAt,health.sourceSync.checkedAt);assert.deepEqual(s.opportunities.snapshot.sourceSync.coverage,preserved.snapshot.sourceSync.coverage);
 assert.equal(updateOpportunityHealth(s,health,now+45000).changed,false);
 for(const patch of [{revision:'drive-version-2'},{sourceModifiedAt:new Date(now).toISOString()}])assert.throws(()=>updateOpportunityHealth(s,{sourceSync:sync(now+60000,patch)},now+60000),e=>e.status===409);
 assert.throws(()=>updateOpportunityHealth(s,{sourceSync:sync(now+10000)},now+60000),e=>e.status===409);
 assert.throws(()=>updateOpportunityHealth(s,{sourceSync:sync(now+45000,{status:'error',error:'Denied'})},now+60000),e=>e.status===409);
 checkedOpportunities(s.opportunities);
});
test('failed checks retain last good records and success timestamps; recovery needs the saved revision',()=>{
 const s=newBoardState();ingestOpportunities(s,connected(),now);const before=structuredClone(s.opportunities),failure={sourceSync:sync(now+60000,{checkedAt:null,sourceModifiedAt:null,revision:'unread',status:'error',error:'Source temporarily unavailable'})};
 updateOpportunityHealth(s,failure,now+60000);assert.deepEqual(s.opportunities.snapshot.records,before.snapshot.records);assert.equal(s.opportunities.publishedAt,before.publishedAt);
 const health=opportunityView(s.opportunities,now+60000).sourceSync;assert.equal(health.status,'error');assert.equal(health.checkedAt,before.snapshot.sourceSync.checkedAt);assert.equal(health.sourceModifiedAt,before.snapshot.sourceSync.sourceModifiedAt);assert.equal(health.revision,before.snapshot.sourceSync.revision);assert.equal(health.lastAttemptAt,failure.sourceSync.lastAttemptAt);
 assert.equal(updateOpportunityHealth(s,failure,now+60000).changed,false);
 assert.throws(()=>ingestOpportunities(s,connected([],now+120000,{status:'error',error:'Do not erase rows'}),now+120000));assert.equal(s.opportunities.snapshot.records.length,1);
 updateOpportunityHealth(s,{sourceSync:sync(now+120000)},now+120000);assert.equal(opportunityView(s.opportunities,now+120000).sourceSync.status,'current');
 assert.throws(()=>ingestOpportunities(s,snapshot([],now+180000),now+180000),e=>e.status===409);
 const legacy=newBoardState();ingestOpportunities(legacy,snapshot(),now);updateOpportunityHealth(legacy,failure,now+60000);assert.equal(legacy.opportunities.snapshot.records.length,1);assert.equal(legacy.opportunities.snapshot.sourceSync.checkedAt,null);
 assert.throws(()=>updateOpportunityHealth(newBoardState(),failure,now+60000),e=>e.status===404);
});
test('freshness uses weekday Singapore work windows, morning grace and deterministic view time',()=>{
 const samples=[['2026-12-03T09:00:00+08:00','2026-12-03T02:00:00.000Z'],['2026-12-03T17:30:00+08:00','2026-12-04T01:45:00.000Z'],['2026-12-04T17:45:00+08:00','2026-12-07T01:45:00.000Z'],['2026-12-05T12:00:00+08:00','2026-12-07T01:45:00.000Z'],['2026-12-07T08:00:00+08:00','2026-12-07T01:45:00.000Z']];
 for(const [checked,expected] of samples)assert.equal(nextOpportunityCheckAt(checked),expected);
 const at=Date.parse('2026-12-03T09:00:00+08:00'),s=newBoardState();ingestOpportunities(s,connected(undefined,at),at);
 assert.equal(opportunityView(s.opportunities,at+3599999).sourceSync.status,'current');assert.equal(opportunityView(s.opportunities,at+3600000).sourceSync.status,'stale');
 assert.equal(boardView(s,'2026-12-03',at+3600000).opportunities.sourceSync.status,'stale');
 // An already missed daytime check must not become fresh again overnight.
 assert.equal(opportunityView(s.opportunities,Date.parse('2026-12-03T22:00:00+08:00')).sourceSync.status,'stale');
});
test('source values and conflicts stay visible behind manual fields and invalidate stale editors',()=>{
 const s=newBoardState();ingestOpportunities(s,snapshot(),now);const row=opportunityView(s.opportunities).records[0];
 updateOpportunity(s,{op:'edit',id:row.id,version:row.editVersion,fields:{...editFields(row),nextAction:'My call'}},now);const edited=current(s,row.id);
 ingestOpportunities(s,snapshot([{...record(),nextAction:'New source request',stage:'Source response'}],now+1000),now+1000);const latest=current(s,row.id);
 assert.equal(latest.nextAction,'My call');assert.equal(latest.sourceValues.nextAction,'New source request');assert.deepEqual(latest.overriddenFields,['nextAction']);assert.deepEqual(latest.changedSourceFields,['stage','nextAction']);assert.notEqual(latest.editVersion,edited.editVersion);
 assert.throws(()=>updateOpportunity(s,{op:'edit',id:row.id,version:edited.editVersion,fields:editFields(edited)},now+1000),e=>e.status===409);
 const before=latest;ingestOpportunities(s,snapshot([{...record(),nextAction:'Yet another source request',stage:'Source response'}],now+2000),now+2000);assert.notEqual(current(s,row.id).editVersion,before.editVersion);
 ingestOpportunities(s,snapshot([],now+3000),now+3000);assert.equal(current(s,row.id).sourceValues,null);
});
test('one-to-one canonical identities preserve edits, tags and delete tombstones',()=>{
 const s=newBoardState(),old=snapshot([record('Keep'),record('Delete')]);ingestOpportunities(s,old,now);const [keep,remove]=opportunityView(s.opportunities).records;
 updateOpportunity(s,{op:'edit',id:keep.id,version:keep.editVersion,fields:{...editFields(keep),nextAction:'Keep my action'}},now);updateOpportunityTag(s,{id:keep.id,version:1,tag:'star',value:true});updateOpportunity(s,{op:'delete',id:remove.id,version:remove.editVersion},now);
 const next=connected([record('Keep'),record('Delete')],now+1000);next.records=next.records.map((r,n)=>canonical(r,n?'b':'a',[old.records[n].id]));ingestOpportunities(s,next,now+1000);
 const rows=opportunityView(s.opportunities).records;assert.equal(rows.length,1);assert.equal(rows[0].id,next.records[0].id);assert.equal(rows[0].nextAction,'Keep my action');assert.equal(rows[0].tags.star,true);assert.equal(current(s,keep.id),undefined);assert.equal(s.opportunities.overrides[next.records[1].id].deleted,true);assert.equal(s.opportunities.overrides[remove.id],undefined);checkedOpportunities(s.opportunities);
});
test('ambiguous legacy aliases preserve prior context and never spread edits across different legal entities',()=>{
 const s=newBoardState(),old=snapshot();ingestOpportunities(s,old,now);const row=opportunityView(s.opportunities).records[0];updateOpportunity(s,{op:'edit',id:row.id,version:row.editVersion,fields:{...editFields(row),nextAction:'Private manual context'}},now);updateOpportunityTag(s,{id:row.id,version:1,tag:'bell',value:true});
 const next=connected([record('Entity A'),record('Entity B')],now+1000);next.records=next.records.map((r,n)=>canonical(r,n?'b':'a',[row.id]));ingestOpportunities(s,next,now+1000);
 const retained=current(s,row.id);assert.equal(retained.sourceKind,'retained');assert.equal(retained.nextAction,'Private manual context');assert.equal(retained.tags.bell,true);assert.match(retained.identityNote,/retained for review/);assert.equal(retained.category,'routing_or_verification_hold');assert.match(retained.identityNote,/Previous category: active_direct\./);
 assert.equal(current(s,next.records[0].id).nextAction,'Review scope');assert.equal(current(s,next.records[1].id).nextAction,'Review scope');assert.equal(opportunityView(s.opportunities).records.length,3);checkedOpportunities(s.opportunities);
 const tagOnly=newBoardState();ingestOpportunities(tagOnly,old,now);updateOpportunityTag(tagOnly,{id:row.id,version:1,tag:'star',value:true});ingestOpportunities(tagOnly,next,now+1000);assert.equal(current(tagOnly,row.id).sourceKind,'retained');assert.equal(current(tagOnly,row.id).tags.star,true);
});
test('a unique same-company provisional identity upgrade preserves manual edits and tombstones',()=>{
 const s=newBoardState(),old=connected([record('Alpha Pte Ltd'),record('Beta Pte Ltd')]);
 old.records=old.records.map((r,i)=>({...r,id:'opp_'+(i?'b':'a').repeat(40),sourceKey:'company:'+(i?'betapteltd':'alphapteltd')}));ingestOpportunities(s,old,now);
 const [keep,remove]=opportunityView(s.opportunities).records;updateOpportunity(s,{op:'edit',id:keep.id,version:keep.editVersion,fields:{...editFields(keep),nextAction:'My retained action'}},now);updateOpportunityTag(s,{id:keep.id,version:1,tag:'star',value:true});updateOpportunity(s,{op:'delete',id:remove.id,version:remove.editVersion},now);
 const next=connected([record('Alpha Pte. Ltd.'),record('Beta Pte Ltd')],now+1000);next.records=next.records.map((r,i)=>({...r,id:'opp_'+(i?'d':'c').repeat(40),sourceKey:i?'uen:20260002B':'uen:20260001A',legacyIds:[old.records[i].id]}));ingestOpportunities(s,next,now+1000);
 assert.equal(opportunityView(s.opportunities).records.length,1);const migrated=current(s,next.records[0].id);assert.equal(migrated.nextAction,'My retained action');assert.equal(migrated.tags.star,true);assert.equal(migrated.category,'active_direct');assert.equal(s.opportunities.overrides[next.records[1].id].deleted,true);assert.equal(s.opportunities.overrides[remove.id],undefined);checkedOpportunities(s.opportunities);
});
test('identity upgrades require matching account identity and do not transfer between verified UENs',()=>{
 for(const [oldKey,newKey,newName] of [['company:original','uen:20260001A','Different'],['uen:20260001A','uen:20260002B','Original'],['company:wrongidentity','uen:20260001A','Original']]){
  const s=newBoardState(),old=connected([record('Original')]);old.records[0]={...old.records[0],sourceKey:oldKey};ingestOpportunities(s,old,now);const row=opportunityView(s.opportunities).records[0];updateOpportunityTag(s,{id:row.id,version:1,tag:'star',value:true});
  const next=connected([record(newName)],now+1000);next.records[0]={...next.records[0],id:'opp_'+'e'.repeat(40),sourceKey:newKey,legacyIds:[row.id]};ingestOpportunities(s,next,now+1000);
  assert.equal(current(s,row.id).category,'routing_or_verification_hold');assert.equal(current(s,row.id).tags.star,true);assert.equal(current(s,next.records[0].id).tags.star,false);
  const again={...structuredClone(next),artifactModifiedAt:new Date(now+2000).toISOString(),sourceSync:sync(now+2000)};ingestOpportunities(s,again,now+2000);assert.match(current(s,row.id).identityNote,/Previous category: active_direct\./);
 }
});
test('different source keys and multiple legacy predecessors cannot silently merge',()=>{
 const s=newBoardState(),old=connected();old.records[0]=canonical(old.records[0],'c');ingestOpportunities(s,old,now);const row=opportunityView(s.opportunities).records[0];updateOpportunityTag(s,{id:row.id,version:1,tag:'star',value:true});
 const next=connected(undefined,now+1000);next.records[0]=canonical(next.records[0],'d',[row.id]);ingestOpportunities(s,next,now+1000);assert.equal(current(s,row.id).sourceKind,'retained');assert.equal(current(s,next.records[0].id).tags.star,false);
 const many=newBoardState(),legacy=snapshot([record('Legacy A'),record('Legacy B')]);ingestOpportunities(many,legacy,now);for(const r of legacy.records)updateOpportunityTag(many,{id:r.id,version:1,tag:'bell',value:true});
 const merged=connected(undefined,now+1000);merged.records[0]=canonical(merged.records[0],'e',legacy.records.map(r=>r.id));ingestOpportunities(many,merged,now+1000);assert.equal(opportunityView(many.opportunities).records.length,3);for(const r of legacy.records)assert.equal(current(many,r.id).tags.bell,true);assert.equal(current(many,merged.records[0].id).tags.bell,false);
});
