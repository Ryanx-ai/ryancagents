import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {validateFollowupSnapshot,ingestBoardFollowups,followupFingerprint} from '../lib/board-followups.mjs';
import {newBoardState,checkedBoardState,boardView,updateBoardNote,createBoardNote,atomicBoardUpdate,validateCalendarSnapshot,ingestBoardCalendar} from '../lib/board.mjs';
import {boardAgendaNotes,boardUndatedFollowups,boardNotesForView,boardCalendarCoverage,boardSourceLabel,boardFollowupStateLabel,boardFollowupLink} from '../lib/board-view.ts';
const NOW=Date.parse('2026-11-30T04:00:00Z'),at=offset=>new Date(NOW+offset).toISOString();
const row=(extra={})=>({taskId:randomUUID(),kind:'followup_email',company:'Fixture Company',contactDisplay:'Fixture Contact',dueAt:'2026-11-30T13:00:00+08:00',timezone:'Asia/Singapore',status:'scheduled',reason:'Fixture conditional follow-up.',sourceCheckedAt:at(0),sourceRef:'https://mail.google.com/mail/u/0/#fixture',sourceScheduler:{automationId:'fixture-automation',itemKey:'fixture-key'},conditional:true,boardDoneCancelsSource:false,...extra});
const snapshot=(tasks=[row()],extra={})=>({schemaVersion:1,ready:true,generatedAt:at(0),timezone:'Asia/Singapore',scope:'Fixture read-only task projection',readOnly:true,boardDoneCancelsSource:false,tasks,...extra});
const ingest=(state,value,now=NOW)=>ingestBoardFollowups(state,validateFollowupSnapshot(value,now),now);
const calendar=()=>({version:2,day:'2026-11-30',rangeStart:'2026-11-30',rangeEnd:'2026-12-13',timeZone:'Asia/Singapore',accountId:'fixture@example.test',calendarId:'fixture-calendar',observedAt:at(0),complete:true,events:[{eventId:'fixture-event',title:'Fixture meeting',body:'',start:'2026-11-30T12:30:00+08:00',end:'2026-11-30T13:30:00+08:00',allDay:false}]});
function addCalendar(state){const input=calendar();return ingestBoardCalendar(state,validateCalendarSnapshot(input,{accountId:input.accountId,calendarId:input.calendarId},NOW),NOW);}

test('only complete ready read-only projections with actual scheduled times are accepted',()=>{
 const good=snapshot();assert.equal(validateFollowupSnapshot(good,NOW).tasks[0].dueAt,'2026-11-30T05:00:00.000Z');
 for(const value of [{...good,ready:false},{...good,readOnly:false},{...good,boardDoneCancelsSource:true},{...good,unknown:'field'},{...good,tasks:[row({dueAt:null})]},{...good,tasks:[row({dueAt:'tomorrow'})]},{...good,tasks:[row({dueAt:'2026-02-30T12:00:00+08:00'})]},{...good,tasks:[row({sourceRef:'javascript:alert(1)'})]},{...good,tasks:[row({sourceRef:'https://name:password@example.test/'})]},{...good,tasks:[row({conditional:false})]},{...good,tasks:[row({sourceCheckedAt:at(-3*3600000)})]}])assert.throws(()=>validateFollowupSnapshot(value,NOW));
 assert.throws(()=>validateFollowupSnapshot(snapshot(Array(201).fill(good.tasks[0])),NOW));assert.throws(()=>validateFollowupSnapshot(snapshot([good.tasks[0],good.tasks[0]]),NOW));
});
test('held tasks stay null-dated, availability checks stay reviews, and source completion is not board Done',()=>{
 const state=newBoardState();ingest(state,snapshot([row({status:'held',dueAt:null}),row({kind:'availability_review',dueAt:'2027-05-03T09:00:00+08:00'}),row({status:'completed',dueAt:null})]));
 const view=boardView(state,'2026-11-30',NOW);const held=view.notes.find(note=>note.email.state==='held'),review=view.notes.find(note=>note.email.kind==='availability_review'),completed=view.notes.find(note=>note.email.state==='completed');
 assert.equal(held.date,null);assert.equal(held.email.dueAt,null);assert.equal(review.date,'2027-05-03');assert.equal(boardSourceLabel(review),'Availability review');assert.equal(boardFollowupStateLabel(review),'Review scheduled');assert.equal(completed.done,false);
 assert.equal(boardNotesForView(view,'today').length,0);assert.deepEqual(boardUndatedFollowups(view).map(note=>note.id),[held.id]);assert.equal(view.notes.length,3);
 assert.doesNotMatch(JSON.stringify(view),/sourceScheduler|automationId|itemKey|scope/);
});
test('email dates and source freshness never expand or refresh Google Calendar coverage',()=>{
 const state=newBoardState();addCalendar(state);const before=structuredClone(state.source),range=boardCalendarCoverage(boardView(state,'2026-11-30',NOW));
 ingest(state,snapshot([row({dueAt:'2027-02-18T09:00:00+08:00'})]));const view=boardView(state,'2026-11-30',NOW);
 assert.deepEqual(state.source,before);assert.deepEqual(boardCalendarCoverage(view),range);assert.equal(view.followups.status,'current');
 assert.equal(boardAgendaNotes(view).at(-1).date,'2027-02-18');
 const later=NOW+26*60000;ingest(state,snapshot([row()],{generatedAt:new Date(later).toISOString()}),later);const staleCalendar=boardView(state,'2026-11-30',later);assert.equal(staleCalendar.calendar.status,'stale');assert.equal(staleCalendar.followups.status,'current');
});
test('actual due instants interleave with Calendar times and remain ordered after acknowledgement',()=>{
 const state=newBoardState();addCalendar(state);ingest(state,snapshot([row({taskId:'late',dueAt:'2026-11-30T05:00:00Z'}),row({taskId:'early',dueAt:'2026-11-30T12:00:00+08:00'})]));
 const view=boardView(state,'2026-11-30',NOW),ordered=boardNotesForView(view,'today');assert.deepEqual(ordered.map(note=>note.email?.taskId||'calendar'),['early','calendar','late']);
 updateBoardNote(state,{id:ordered[0].id,version:1,patch:{done:true}},NOW+1);assert.deepEqual(boardAgendaNotes(boardView(state,'2026-11-30',NOW)).map(note=>note.id),ordered.map(note=>note.id));
});
test('board-only acknowledgements survive reschedule, source completion, absence and return',()=>{
 const state=newBoardState(),item=row({taskId:'stable-task'});ingest(state,snapshot([item]));const original=state.followups.notes[0];
 updateBoardNote(state,{id:original.id,version:1,patch:{done:true}},NOW+1);assert.equal(state.followups.notes[0].email.state,'scheduled');
 for(const patch of [{date:'2026-12-01'},{body:'Change source'},{color:'mint'}])assert.throws(()=>updateBoardNote(state,{id:original.id,version:2,patch},NOW+2),/read-only/);
 const moved={...item,dueAt:'2026-12-02T14:00:00+08:00',sourceCheckedAt:at(60000)};ingest(state,snapshot([moved],{generatedAt:at(60000)}),NOW+60000);
 const changed=state.followups.notes[0];assert.equal(changed.id,original.id);assert.equal(changed.done,true);assert.equal(changed.version,3);
 assert.throws(()=>updateBoardNote(state,{id:changed.id,version:2,patch:{done:false}},NOW+60001),error=>error.code==='NOTE_CONFLICT');
 ingest(state,snapshot([],{generatedAt:at(120000)}),NOW+120000);assert.equal(state.followups.notes.length,0);
 ingest(state,snapshot([{...moved,status:'completed',sourceCheckedAt:at(180000)}],{generatedAt:at(180000)}),NOW+180000);assert.equal(state.followups.notes[0].done,true);assert.equal(state.followups.notes[0].email.state,'completed');checkedBoardState(state);
});
test('unchanged source readbacks coalesce but stale and conflicting projections cannot overwrite',()=>{
 const state=newBoardState(),input=snapshot();ingest(state,input);const before=JSON.stringify(state);
 assert.equal(ingest(state,snapshot(input.tasks.map(task=>({...task,sourceCheckedAt:at(60000)})),{generatedAt:at(60000)}),NOW+60000).changed,false);assert.equal(JSON.stringify(state),before);
 assert.throws(()=>ingest(state,snapshot([],{generatedAt:at(-1000)})),error=>error.code==='FOLLOWUP_STALE');
 assert.throws(()=>ingest(state,snapshot([])),error=>error.code==='FOLLOWUP_CONFLICT');
 assert.equal(followupFingerprint(validateFollowupSnapshot(input,NOW)),followupFingerprint(validateFollowupSnapshot({...input,tasks:[...input.tasks].reverse()},NOW)));
});
test('concurrent manual, Calendar and follow-up updates merge through the same board CAS',async()=>{
 let value=null,revision=0;const adapter={read:async()=>value?{value:structuredClone(value),etag:String(revision)}:null,write:async(next,etag)=>{if(etag!==(value?String(revision):null))throw Object.assign(Error(),{conflict:true});value=structuredClone(next);revision++;},isConflict:error=>error.conflict===true};
 const run=fn=>atomicBoardUpdate(adapter,fn,{sleep:async()=>{}});
 await Promise.all([run(state=>createBoardNote(state,{id:randomUUID(),date:'2026-11-30',title:'Fixture manual',body:'',color:'yellow'},NOW)),run(addCalendar),run(state=>ingest(state,snapshot()))]);
 assert.equal(value.manual.length,1);assert.equal(value.calendar.length,1);assert.equal(value.followups.notes.length,1);checkedBoardState(value);
});
test('corrupt optional follow-up storage fails closed while legacy boards remain readable',()=>{
 const legacy=newBoardState();checkedBoardState(legacy);assert.equal(boardView(legacy,'2026-11-30',NOW).followups,undefined);
 const state=newBoardState();ingest(state,snapshot());state.followups.notes[0].date='2026-12-01';assert.throws(()=>checkedBoardState(state),error=>error.code==='FOLLOWUP_STORAGE_INVALID');
 assert.equal(boardFollowupLink({email:{sourceRef:'https://user:secret@example.test/'}}),null);
});
