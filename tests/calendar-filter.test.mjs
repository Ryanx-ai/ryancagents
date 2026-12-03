import test from 'node:test';
import assert from 'node:assert/strict';
import {calendarItemMatches,filterCalendarItems,calendarFilterRange,calendarEmptyState} from '../lib/calendar-filter.mjs';
import {boardAgendaNotes,boardUndatedFollowups,boardCalendarCoverage,boardCalendarOverlaps} from '../lib/board-view.ts';

const day='2026-12-03';
const base=(id,date=day)=>({id,date,title:id,body:'',color:'yellow',done:false,version:1,createdAt:'2026-12-02T00:00:00Z',updatedAt:'2026-12-02T00:00:00Z'});
const meeting=(id,start,end)=>({...base(id,start.slice(0,10)),source:'calendar',calendar:{eventId:id,start,end,allDay:false}});
const mail=(id,dueAt,kind='followup_email',state='scheduled')=>({...base(id,dueAt?.slice(0,10)||null),source:'email',email:{taskId:id,dueAt,kind,state}});
const board=notes=>({day,notes,calendar:{status:'current',day,rangeStart:day,rangeEnd:'2026-12-16'},followups:{status:'current',observedAt:'2026-12-03T01:00:00Z'}});

test('source identity separates Calendar events, follow-ups and review tasks without title inference',()=>{
 const rows=[meeting('Email follow-up discussion','2026-12-03T10:00:00+08:00','2026-12-03T11:00:00+08:00'),mail('Meeting reminder','2026-12-03T09:00:00+08:00'),mail('Availability meeting review','2027-01-04T10:00:00+08:00','availability_review'),{...base('Manual meeting note'),source:'manual',calendar:{start:day},email:{dueAt:null}},{...base('Incomplete calendar'),source:'calendar'}];
 assert.deepEqual(filterCalendarItems(rows,'meetings').map(n=>n.id),['Email follow-up discussion']);
 assert.deepEqual(filterCalendarItems(rows,'followups').map(n=>n.id),['Meeting reminder','Availability meeting review']);
 assert.equal(filterCalendarItems(rows,'all').length,3);
 assert.equal(calendarItemMatches({source:'manual',title:'Google Calendar meeting'},'meetings'),false);
});

test('filtering preserves chronological order, board Done and the original snapshot',()=>{
 const first=mail('Mail early','2026-12-03T08:30:00+08:00'),last=mail('Review late','2026-12-03T11:30:00+08:00','availability_review');
 const event=meeting('Meeting middle','2026-12-03T09:00:00+08:00','2026-12-03T10:00:00+08:00');event.done=true;
 const data=board([last,event,first]),before=structuredClone(data),agenda=boardAgendaNotes(data);
 assert.deepEqual(filterCalendarItems(agenda,'all').map(n=>n.id),['Mail early','Meeting middle','Review late']);
 assert.deepEqual(filterCalendarItems(agenda,'followups').map(n=>n.id),['Mail early','Review late']);
 assert.equal(filterCalendarItems(agenda,'meetings')[0].done,true);
 assert.deepEqual(data,before);
});

test('selected dates and multi-day overlap remain Calendar semantics; undated holds only belong to follow-ups',()=>{
 const overnight=meeting('Overnight','2026-12-02T23:30:00+08:00','2026-12-03T01:00:00+08:00');
 const hold=mail('Unknown return',null,'followup_email','held'),completed=mail('Closed undated',null,'followup_email','completed');
 const data=board([overnight,hold,completed,mail('Next day','2026-12-04T09:00:00+08:00')]);
 assert.equal(boardCalendarOverlaps(overnight,day),true);
 assert.deepEqual(filterCalendarItems(boardAgendaNotes(data,day),'meetings').map(n=>n.id),['Overnight']);
 assert.deepEqual(filterCalendarItems(boardAgendaNotes(data,day),'followups'),[]);
 assert.deepEqual(filterCalendarItems(boardUndatedFollowups(data),'followups').map(n=>n.id),['Unknown return']);
 assert.deepEqual(filterCalendarItems(boardUndatedFollowups(data),'meetings'),[]);
});

test('follow-up navigation can reach its real published future dates without expanding Calendar coverage',()=>{
 const data=board([mail('Future review','2027-03-30T10:00:00+08:00','availability_review'),mail('Prior open','2026-12-01T09:00:00+08:00')]),coverage=boardCalendarCoverage(data);
 assert.deepEqual(calendarFilterRange(data,'meetings',coverage),{start:day,end:'2026-12-16'});
 assert.deepEqual(calendarFilterRange(data,'followups',coverage),{start:'2026-12-01',end:'2027-03-30'});
 assert.deepEqual(calendarFilterRange(data,'all',coverage),{start:'2026-12-01',end:'2027-03-30'});
 assert.deepEqual(boardCalendarCoverage(data),coverage,'email dates never alter source coverage');
});

test('follow-up view remains usable when Calendar is unconfigured or stale',()=>{
 const data=board([mail('Due mail','2026-12-08T09:00:00+08:00')]);data.calendar={status:'unconfigured',day:null};
 assert.deepEqual(calendarFilterRange(data,'followups',null),{start:day,end:'2026-12-08'});
 assert.equal(filterCalendarItems(boardAgendaNotes(data),'followups').length,1);
 const empty=calendarEmptyState({filter:'followups',calendarReady:false,followupsStatus:'current',selected:true});
 assert.equal(empty.title,'No follow-up items');assert.equal(empty.refresh,false);assert.match(empty.description,/on this date/);assert.doesNotMatch(empty.description,/Calendar.*unavailable|syncs/);
});

test('empty states describe the selected source rather than inventing successful sync or a real-time refresh',()=>{
 const absent=calendarEmptyState({filter:'followups',calendarReady:true});assert.equal(absent.title,'No follow-ups published yet');assert.match(absent.description,/existing Outreach cycle/);
 const stale=calendarEmptyState({filter:'followups',followupsStatus:'stale'});assert.match(stale.description,/overdue/);
 const meetings=calendarEmptyState({filter:'meetings',calendarReady:false,followupsStatus:'current'});assert.equal(meetings.title,'No synced meetings to show');
 const ready=calendarEmptyState({filter:'meetings',calendarReady:true,selected:true});assert.equal(ready.title,'No meetings');assert.match(ready.description,/Google Calendar meetings on this date/);
 const error=calendarEmptyState({filter:'all',calendarReady:true,followupsStatus:'current',loadError:true});assert.equal(error.refresh,true);assert.equal(error.title,'No published items to show');
});

test('navigation rejects malformed dates and uses today for an undated-only feed',()=>{
 const data=board([mail('Hold',null,'followup_email','held'),{...mail('Malformed',null),date:'2026-02-31'}]);
 assert.deepEqual(calendarFilterRange(data,'followups',null),{start:day,end:day});
 assert.equal(calendarFilterRange(null,'all',null),null);
});
