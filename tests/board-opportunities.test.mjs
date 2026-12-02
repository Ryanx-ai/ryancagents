import test from 'node:test';import assert from 'node:assert/strict';
import {projectManagerOpportunities,ingestOpportunities,updateOpportunityTag,validateOpportunitySnapshot} from '../lib/board-opportunities.mjs';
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
