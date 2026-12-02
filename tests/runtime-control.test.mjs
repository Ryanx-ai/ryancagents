import test from 'node:test';import assert from 'node:assert/strict';import {mkdtemp,writeFile,readFile,rm} from 'node:fs/promises';import path from 'node:path';import {tmpdir} from 'node:os';
import {issueRuntimeTicket,verifyRuntimeTicket,verifyRuntimeReceipt} from '../lib/runtime-control.mjs';import {runtimePowerService} from '../scripts/runtime-power-service.mjs';import {STANDARD} from '../scripts/runtime-power.mjs';
import {calendarReadOverdue,checkedCalendarSchedule} from '../lib/calendar-schedule.mjs';
const key='fixture-only-key',origin='https://www.ryancagents.app',installation='fixture-installation';
test('paired runtime proof rejects wrong origin, installation, tampering, expiration and cross-action tickets',()=>{
 const now=Date.now(),ticket=issueRuntimeTicket(key,origin,installation,'on',now);assert.ok(verifyRuntimeTicket(ticket,key,origin,installation,now));assert.equal(verifyRuntimeTicket(ticket,key,origin+'x',installation,now),null);assert.equal(verifyRuntimeTicket(ticket,key,origin,'wrong',now),null);assert.equal(verifyRuntimeTicket(ticket+'x',key,origin,installation,now),null);assert.equal(verifyRuntimeTicket(ticket,key,origin,installation,now+60001),null);assert.throws(()=>issueRuntimeTicket(key,origin,installation,'shell',now));
});
test('paired changes are serialized and replay-safe across restart; signed receipt distinguishes saved and applied',async t=>{
 const dir=await mkdtemp(path.join(tmpdir(),'runtime-proof-'));t.after(()=>rm(dir,{recursive:true,force:true}));const file=path.join(dir,'policy.json');await writeFile(file,JSON.stringify({version:1,mode:'off',timeZone:'Asia/Singapore',weekdays:[1,2,3,4,5],startHour:9,endHour:18,baseline:STANDARD}));
 const options={file,key,installationId:installation,appliedMode:()=> 'off'},service=runtimePowerService(options),now=Date.now(),on=issueRuntimeTicket(key,origin,installation,'on',now),off=issueRuntimeTicket(key,origin,installation,'off',now+1);
 const receipt=await service(on,origin);assert.deepEqual({...verifyRuntimeReceipt(on,receipt,key,origin,installation),checkedAt:null},{savedMode:'on',appliedMode:'off',checkedAt:null});assert.equal(verifyRuntimeReceipt(off,receipt,key,origin,installation),null);
 await service(off,origin);await assert.rejects(runtimePowerService(options)(on,origin));assert.equal(JSON.parse(await readFile(file)).mode,'off');await service(off,origin);assert.deepEqual(JSON.parse(await readFile(file)).baseline,STANDARD);
 await writeFile(file,'corrupt');await assert.rejects(service(issueRuntimeTicket(key,origin,installation,'on',now+2),origin));assert.equal(await readFile(file,'utf8'),'corrupt');
});
test('five daily SGT deadlines handle grace, weekend, midnight and long quiet intervals',()=>{
 const s=checkedCalendarSchedule({timeZone:'Asia/Singapore',days:'daily',times:['00:00','08:00','12:00','15:00','18:00'],verifiedAt:new Date().toISOString()}),at=x=>Date.parse(x+'+08:00');
 assert.equal(calendarReadOverdue('2026-12-02T00:04:00+08:00',s,at('2026-12-02T07:59:00')),false);
 assert.equal(calendarReadOverdue('2026-12-02T00:04:00+08:00',s,at('2026-12-02T08:09:00')),false);
 assert.equal(calendarReadOverdue('2026-12-02T00:04:00+08:00',s,at('2026-12-02T08:11:00')),true);
 assert.equal(calendarReadOverdue('2026-12-04T18:04:00+08:00',s,at('2026-12-05T00:11:00')),true);
 assert.equal(calendarReadOverdue('2026-12-05T00:04:00+08:00',s,at('2026-12-05T00:11:00')),false);
 assert.throws(()=>checkedCalendarSchedule({...s,times:['08:00']}));
});

test('existing paired listener confines runtime actions to the signed route and allowed origin',async t=>{
 const {startStudioLauncher}=await import('../scripts/studio-launcher.mjs');let invoked=0;
 const server=await startStudioLauncher({bridgeKey:key,installationId:installation,origins:[origin],port:0,runStudio:async()=>assert.fail('No Studio launch'),runtimeControl:async(ticket,o)=>{assert.ok(verifyRuntimeTicket(ticket,key,o,installation));invoked++;return 'fixture-receipt';}});t.after(()=>new Promise(r=>server.close(r)));
 const url=`http://127.0.0.1:${server.address().port}/runtime/power`,ticket=issueRuntimeTicket(key,origin,installation,'status');
 const headers={origin,Authorization:`Bearer ${ticket}`,'Content-Type':'application/json'};
 assert.equal((await fetch(url,{method:'POST',headers:{...headers,origin:'https://attacker.test'},body:'{}'})).status,403);
 assert.equal((await fetch(url,{method:'POST',headers,body:'{"command":"anything"}'})).status,403);
 const r=await fetch(url,{method:'POST',headers,body:'{}'});assert.equal(r.status,200);assert.equal((await r.json()).receipt,'fixture-receipt');assert.equal(invoked,1);
});
