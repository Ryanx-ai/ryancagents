import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm,readFile,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {STANDARD,validatePower,workingHours,runtimeCadence,runtimeActive,powerReader} from '../scripts/runtime-power.mjs';
import {PromptRelay} from '../scripts/prompt-relay.mjs';
const run=promisify(execFile),policy={version:1,mode:'on',timeZone:'Asia/Singapore',weekdays:[1,2,3,4,5],startHour:9,endHour:18,baseline:{...STANDARD}};
const at=s=>Date.parse(s+'+08:00');
test('SGT windows, weekends and active work preserve deliberate cadence boundaries',()=>{
 for(const [s,yes] of [['2026-12-02T08:59:59',false],['2026-12-02T09:00:00',true],['2026-12-02T17:59:59',true],['2026-12-02T18:00:00',false],['2026-12-05T12:00:00',false]])assert.equal(workingHours(policy,at(s)),yes);
 assert.equal(runtimeCadence(policy,false,at('2026-12-02T12:00:00')).queueMs,15000);
 assert.equal(runtimeCadence(policy,false,at('2026-12-02T21:00:00')).queueMs,30000);
 assert.equal(runtimeCadence(policy,true,at('2026-12-02T21:00:00')).queueMs,2000);
 assert.deepEqual(runtimeCadence({...policy,mode:'off'}),STANDARD);
 assert.equal(runtimeActive([{status:'working',updatedAt:new Date().toISOString()}],{}),true);
 assert.equal(runtimeActive([{status:'working',updatedAt:'2020-01-01'}],{}),false);
 assert.throws(()=>validatePower({...policy,startHour:18,endHour:9}));
});
test('CLI preserves saved baseline; bad replacement retains the last valid runtime policy',async t=>{
 const dir=await mkdtemp(path.join(tmpdir(),'hq-power-'));t.after(()=>rm(dir,{recursive:true,force:true}));const file=path.join(dir,'mode.json');
 await run(process.execPath,['scripts/runtime-power-control.mjs','on','--file',file]);const first=JSON.parse(await readFile(file));assert.equal(first.mode,'on');
 const read=powerReader(file);assert.equal((await read(10000)).mode,'on');
 await writeFile(file,'broken');const originalError=console.error;console.error=()=>{};try{assert.equal((await read(16000)).mode,'on');}finally{console.error=originalError;}
 await assert.rejects(run(process.execPath,['scripts/runtime-power-control.mjs','off','--file',file]));
 await writeFile(file,JSON.stringify(first));await run(process.execPath,['scripts/runtime-power-control.mjs','off','--file',file]);const last=JSON.parse(await readFile(file));assert.deepEqual(last.baseline,first.baseline);assert.equal(last.capturedAt,first.capturedAt);assert.equal(last.mode,'off');
});
test('real relay cheap unchanged preflight invokes no model; manual commands dispatch once regardless of work window',async t=>{
 const dir=await mkdtemp(path.join(tmpdir(),'hq-power-relay-'));t.after(()=>rm(dir,{recursive:true,force:true}));let calls=0;
 const relay=new PromptRelay({codexPath:'/fixture',agents:[{id:'research',threadId:'existing-fixture'}]},path.join(dir,'journal.json'),async()=>{calls++;return {};},async()=>assert.fail('No planner wake'));
 relay.flushReceipts=async()=>{};relay.request=async()=>({unchanged:true});await relay.tick();assert.equal(calls,0);
 const command={id:'20261202-00000000-0000-4000-8000-000000000001',agentId:'research',prompt:'Synthetic fixture only',createdAt:new Date().toISOString(),status:'pending'};
 relay.request=async()=>({revision:'new',messages:[command]});await relay.tick();await relay.tick();assert.equal(calls,1);
 relay.entries[command.id].status='uncertain';await relay.tick();assert.equal(calls,1,'ambiguous requests never replay');
 const old={...command,id:'20261202-00000000-0000-4000-8000-000000000002',createdAt:'2020-01-01T00:00:00Z'};relay.request=async()=>({messages:[old]});await relay.tick();assert.equal(calls,1);assert.equal(relay.entries[old.id].status,'expired');
 relay.pending.set('recoverable',command);relay.request=async()=>{throw Error('fixture offline');};await assert.rejects(relay.tick());assert.ok(relay.pending.has('recoverable'));assert.equal(calls,1);
});
