import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {normalizeManagerUsageReceipt,validateUsageReceipt,ingestBoardUsage,usageView} from '../lib/board-usage.mjs';
import {newBoardState,checkedBoardState,boardView,atomicBoardUpdate,createBoardNote} from '../lib/board.mjs';
const NOW=Date.parse('2026-12-01T02:00:00Z'),MINUTE=60000,at=offset=>new Date(NOW+offset).toISOString();
const receipt=(extra={})=>({schemaVersion:1,mode:'low_usage',status:'partial',appliedAt:at(-MINUTE),verifiedAt:at(0),expiresAt:null,restoresAt:null,restorePolicy:'manual',cadenceMinutes:{outreach:45,calendar:15},exceptions:['calendar_unchanged','daily_briefing_unchanged','finite_followups_unchanged','manual_tasks_available'],...extra});
const manager=()=>({...receipt(),restorePolicy:'No automatic restore authorised; Monday budget reset is context, not an instruction to restore cadence.',sources:[{automationId:'private-fixture-id',name:'Private fixture worker',rrule:'RRULE:FREQ=MINUTELY;INTERVAL=45',status:'ACTIVE',targetThreadId:'private-fixture-chat',updatedAt:NOW-MINUTE}],exceptions:['Scheduler stays at15minutes to protect appointment handling','Daily9ambriefing unchanged','Finite OOO jobs unchanged','Active manual tasks remain available'],scope:'Private source scope',newWave:'Private operational instructions'});
function sourcedState(age=0){const state=newBoardState();state.source={accountId:'fixture@example.test',calendarId:'fixture',day:'2026-12-01',rangeStart:'2026-12-01',rangeEnd:'2026-12-14',observedAt:at(-age),lastAttemptAt:at(-age),reason:null,fingerprint:'fixture'};state.followups={notes:[],flags:{},source:{observedAt:at(-age),fingerprint:'a'.repeat(64)}};return state;}

test('Manager receipt normalizes only verified metadata and never publishes private source mappings',()=>{
 const raw=manager(),before=structuredClone(raw),normalized=normalizeManagerUsageReceipt(raw,NOW);
 assert.deepEqual(normalized,receipt());assert.deepEqual(raw,before);
 const state=sourcedState();ingestBoardUsage(state,normalized,NOW);const view=boardView(state,'2026-12-01',NOW);
 assert.equal(view.usage.status,'partial');assert.equal(view.usage.expired,false);assert.equal(view.usage.restoresAt,null);
 assert.doesNotMatch(JSON.stringify(view),/private-fixture|Private|automationId|targetThreadId|RRULE|newWave|scope/);
});
test('usage validation rejects unverified, malformed, future or automatic-restore instructions',()=>{
 const good=receipt();assert.deepEqual(validateUsageReceipt(good,NOW),good);
 for(const value of [{...good,status:'planned'},{...good,mode:'off'},{...good,sources:[]},{...good,verifiedAt:at(61000)},{...good,appliedAt:at(1)},{...good,verifiedAt:'2026-02-30T00:00:00Z'},{...good,expiresAt:'Monday'},{...good,expiresAt:at(-2*MINUTE)},{...good,restoresAt:at(MINUTE)},{...good,restorePolicy:'automatic'},{...good,exceptions:['some private note']},{...good,cadenceMinutes:{outreach:0,calendar:15}},{...good,cadenceMinutes:{outreach:45,calendar:15,other:1}}])assert.throws(()=>validateUsageReceipt(value,NOW));
 assert.throws(()=>normalizeManagerUsageReceipt({...manager(),exceptions:['Unhandled source exception']},NOW));
 assert.throws(()=>normalizeManagerUsageReceipt({...manager(),sources:[]},NOW));
});
test('partial 45-minute readback extends only Outreach to 55 minutes without restamping evidence',()=>{
 const state=sourcedState(),before={calendar:structuredClone(state.source),followups:structuredClone(state.followups)};ingestBoardUsage(state,receipt(),NOW);
 for(const age of [26,45,54,55]){const view=boardView(state,'2026-12-01',NOW+age*MINUTE);assert.equal(view.followups.status,'current');assert.equal(view.calendar.status,'stale');assert.equal(view.followups.observedAt,at(0));}
 assert.equal(boardView(state,'2026-12-01',NOW+55*MINUTE+1).followups.status,'stale');
 assert.deepEqual(state.source,before.calendar);assert.deepEqual(state.followups,before.followups);
 const alreadyOld=sourcedState(60*MINUTE);ingestBoardUsage(alreadyOld,receipt(),NOW);assert.equal(boardView(alreadyOld,'2026-12-01',NOW).followups.status,'stale');
 state.source.reason='authentication';assert.equal(boardView(state,'2026-12-01',NOW).calendar.status,'error');
});
test('expired receipts remain historical partial metadata and do not imply restoration or stale-data grace',()=>{
 const state=sourcedState(30*MINUTE),input=receipt({expiresAt:at(30000)});ingestBoardUsage(state,input,NOW);
 assert.equal(boardView(state,'2026-12-01',NOW+29999).followups.status,'current');
 const expired=boardView(state,'2026-12-01',NOW+30000);assert.equal(expired.followups.status,'stale');assert.equal(expired.usage.expired,true);assert.equal(expired.usage.mode,'low_usage');assert.equal(expired.usage.status,'partial');assert.equal(expired.usage.restoresAt,null);assert.equal(expired.usage.verifiedAt,at(0));
 assert.equal(usageView(validateUsageReceipt(input,NOW+10*MINUTE),NOW+10*MINUTE).expired,true);
 assert.equal(usageView(receipt(),NOW+30*86400000).expired,false);
});
test('usage publication is exact-idempotent and monotonic; normal requires a new verified receipt',()=>{
 const state=sourcedState(30*MINUTE);ingestBoardUsage(state,receipt(),NOW);const before=structuredClone(state);
 assert.equal(ingestBoardUsage(state,receipt(),NOW+MINUTE).changed,false);assert.deepEqual(state,before);
 assert.throws(()=>ingestBoardUsage(state,receipt({verifiedAt:at(-1)}),NOW),error=>error.code==='USAGE_STALE');
 assert.throws(()=>ingestBoardUsage(state,receipt({cadenceMinutes:{outreach:15,calendar:15}}),NOW),error=>error.code==='USAGE_CONFLICT');
 const normal=receipt({mode:'normal',status:'verified',appliedAt:at(MINUTE),verifiedAt:at(2*MINUTE),restoresAt:at(MINUTE),cadenceMinutes:{outreach:15,calendar:15},exceptions:[]});
 ingestBoardUsage(state,normal,NOW+2*MINUTE);assert.equal(boardView(state,'2026-12-01',NOW+2*MINUTE).followups.status,'stale');assert.deepEqual(state.source,before.source);assert.deepEqual(state.followups,before.followups);
 assert.throws(()=>ingestBoardUsage(state,receipt({verifiedAt:at(3*MINUTE)}),NOW+3*MINUTE),error=>error.code==='USAGE_STALE');
});
test('concurrent receipt and manual writes preserve each other; legacy boards remain valid and corrupt usage fails closed',async()=>{
 let state=newBoardState(),revision=0,writes=0;const adapter={read:async()=>({value:structuredClone(state),etag:String(revision)}),write:async(next,etag)=>{if(etag!==String(revision))throw Object.assign(Error('conflict'),{conflict:true});state=structuredClone(next);revision++;writes++;},isConflict:error=>error.conflict===true};
 const mutate=fn=>atomicBoardUpdate(adapter,fn,{sleep:async()=>{}});
 await Promise.all([mutate(state=>ingestBoardUsage(state,receipt(),NOW)),mutate(state=>createBoardNote(state,{id:randomUUID(),date:'2026-12-01',title:'Fixture note',body:'',color:'yellow'},NOW))]);
 assert.equal(state.manual.length,1);assert.equal(state.usage.cadenceMinutes.outreach,45);assert.equal(writes,2);checkedBoardState(state);checkedBoardState(newBoardState());
 state.usage.unknown='preserve';await assert.rejects(mutate(state=>createBoardNote(state,{id:randomUUID(),date:'2026-12-01',title:'Do not save',body:'',color:'mint'},NOW)),error=>error.code==='USAGE_STORAGE_INVALID');assert.equal(writes,2);
});
