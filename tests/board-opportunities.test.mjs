import test from 'node:test';import assert from 'node:assert/strict';
import {projectManagerOpportunities,ingestOpportunities,updateOpportunityTag,validateOpportunitySnapshot,updateOpportunity,opportunityView,checkedOpportunities,validateOpportunityEdit} from '../lib/board-opportunities.mjs';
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
