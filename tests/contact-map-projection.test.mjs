import test from 'node:test';
import assert from 'node:assert/strict';
import {projectContactMap,classifyOpportunity,explicitDate,currentText,CONTACT_SHEET} from '../lib/contact-map-opportunities.mjs';
import {opportunityView} from '../lib/board-opportunities.mjs';
const headers=['Company Name','Status','Status info','Contact Email','UEN','Latest response / issue','Next email action','Next email action due (SGT)','Contact Person','Email activity status'];
const mapHeaders=['Company Name','Published Entry Channel','Published Person / Role','Suggested Training Champion','Suggested Budget Approver','Suggested Contact Route','AI Use Case to Validate','Opening Question','Map Status / Caveat'];
const apolloHeaders=['Priority','Review status','Company / brand (supplied)','Contact name','Role (Apollo supplied)','Email(s)','Existing account status','Next action'];
const manager={schemaVersion:1,asOfSGTDate:'2026-12-03',sourceCutoff:'Synthetic baseline',records:[]};
const fixture=()=>({schemaVersion:1,spreadsheetId:CONTACT_SHEET,checkedAt:'2026-12-03T03:00:00.000Z',sourceModifiedAt:'2026-12-03T02:00:00.000Z',mainHeaders:headers,mapHeaders,apolloHeaders,main:[],map:[],apollo:[],coverage:{mainRows:10,mapRows:10,apolloRows:2,excludedRows:0}});
const project=v=>projectContactMap(v,manager,'2026-12-02T03:00:00.000Z');
const row=(name,uen='',response='Requested training and a meeting.')=>({row:2,values:[name,'Review','Human reply received.','person@example.com',uen,response,'Discuss course fit','', 'Person','Replied']});
test('no-response, receipt, OOO and generic routes cannot create engaged active opportunities',()=>{
 for(const response of ['Initial email Sent; no reply yet.','Automatic out-of-office response; on leave.','Automatic acknowledgement: please contact us for assistance.']){
  const c=classifyOpportunity({stage:'Sent',response});assert.equal(c.engagementTier,'none');assert.notEqual(c.category,'active_direct');
 }
 const v=fixture();v.main=[row('Cold Example','','Initial email Sent; no reply yet.')];v.main[0].values[2]='No human reply established';v.main[0].values[9]='Sent verified';assert.equal(project(v).records.length,0);
});
test('specific automatic redirect is referral-only; bare suggested route is not',()=>{
 assert.equal(classifyOpportunity({response:'Automatic reply supplies HR route hr@example.com. No human response.'}).engagementTier,'tier2');
 assert.equal(classifyOpportunity({mapStatus:'Published HR contact suggested, not response-tested.'}).engagementTier,'none');
});
test('deferral survives negated opt-out wording and retains review date without scheduling',()=>{
 const v=fixture();v.main=[row('Deferred Example','','Automatic case closure. Not a human decline or opt-out.')];v.main[0].values[2]='DEFERRED — internal review only.';v.main[0].values[6]='Review contact route';v.main[0].values[7]='2027-03-30 10:00:00 SGT';
 v.map=[{row:4,values:['Deferred Example','','','','','Review only','','','DEFERRED\nINTERNAL REVIEW: 30 March 2027. No automatic email.']}];
 const r=project(v).records[0];assert.equal(r.category,'deferred_nurture');assert.equal(r.nextActionDate,'2027-03-30T10:00:00+08:00');
});
test('accepted Apollo meetings expose explicit source dates and RSVPs',()=>{
 const v=fixture();v.apollo=[{row:9,values:['P1','Warm — meeting accepted','Meeting Example','Sam','','sam@example.com','','3 Dec 2026 — MEETING ACCEPTED TODAY, 15:00–16:00 SGT.\nRyan and Sam both accepted.\nNext: Attend existing meeting.']}];
 const r=project(v).records[0];assert.equal(r.engagementTier,'tier1');assert.equal(r.nextActionDate,'2026-12-03T15:00:00+08:00');assert.match(r.rsvp,/both accepted/);
});
test('identity survives row reordering; distinct legal entities with shared email remain separate',()=>{
 const v=fixture();v.main=[row('Entity A','202000001A'),{...row('Entity B','202000002B'),row:3}];
 const first=project(v);v.main.reverse();v.main[0].row=99;v.main[1].row=20;assert.deepEqual(project(v).records.map(r=>r.id).sort(),first.records.map(r=>r.id).sort());assert.equal(new Set(first.records.map(r=>r.sourceKey)).size,2);
});
test('current decision supersedes historical actionable dates and undated holds stay undated',()=>{
 const v=fixture();v.main=[row('Held Example','','Automatic out of office; return unknown.')];v.main[0].values[2]='UNDATED HOLD\nNext: Confirm return.\n\nEarlier history:\nWARM meeting accepted.';v.main[0].values[7]='2027-01-01 10:00:00 SGT';
 const r=project(v).records[0];assert.equal(r.nextActionDate,null);assert.equal(r.category,'routing_or_verification_hold');assert.doesNotMatch(currentText(v.main[0].values[2]),/accepted/);
});
test('invalid dates do not crash the whole refresh or create normalized false dates',()=>{
 for(const d of ['99 December 2027','2027-02-31','2027-99-99','no time agreed'])assert.equal(explicitDate(d,2026),null);
});
test('source negative response overrides an established relationship',()=>{
 const c=classifyOpportunity({baselineCategory:'active_direct',mapStatus:'Next: no longer wish to be contacted.'});assert.equal(c.category,'closed_or_excluded');
});
test('schema drift and incomplete bounded source are rejected rather than wiping last good data',()=>{
 const v=fixture();v.mainHeaders=v.mainHeaders.filter(h=>h!=='UEN');assert.throws(()=>project(v),/headers changed/);
 const missing=fixture();missing.spreadsheetId='wrong';assert.throws(()=>project(missing),/shape/);
});
test('manual changes to Contact Map route remain inspectable behind a stronger current hold',()=>{
 const v=fixture();v.main=[row('Held Route')];v.map=[{row:2,values:['Held Route','','','','','Old route suggestion','','','WARM / MANUAL HOLD\nNext: Await client availability.']}];
 const first=project(v).records[0];v.map[0].values[5]='Ryan edited the route directly in the sheet';const next=project(v).records[0];assert.equal(next.id,first.id);assert.equal(next.category,'routing_or_verification_hold');assert.match(next.limits,/Ryan edited the route directly in the sheet/);assert.notEqual(next.limits,first.limits);assert.match(next.nextAction,/Await client/);
});
test('native audit controls tiers and removes machine-only referrals without discarding source records',()=>{
 const v=fixture();v.main=[row('Automatic Route','','Automatic reply supplies HR route hr@example.com. No human reply.'),{...row('Prior Human','','Automatic out-of-office response; on leave.'),row:3}];
 const candidate=project(v),audit={version:1,checkedAt:v.checkedAt,decisions:candidate.records.map((r,i)=>({id:r.id,sourceKey:r.sourceKey,kind:i?'human_direct':'automatic_only',checkedAt:v.checkedAt,summary:i?'Prior substantive human reply verified; latest OOO does not erase it.':'Native automated sender; no human reply.',evidence:[{type:'gmail',ref:i?'1a00000000000001':'1a00000000000002'}]}))};
 const snapshot=projectContactMap(v,manager,'2026-12-02T03:00:00.000Z',audit);assert.equal(snapshot.records.length,2);assert.equal(snapshot.records[0].engagementTier,'none');assert.equal(snapshot.records[1].engagementTier,'tier1');
 const view=opportunityView({snapshot,publishedAt:v.checkedAt,tags:{}});assert.equal(view.records.length,1);assert.equal(view.records[0].account,'Prior Human');assert.equal(view.records[0].engagementTier,'tier1');assert.equal(view.engagementAudit.decisions,undefined);
});
