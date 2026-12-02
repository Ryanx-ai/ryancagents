import { open, readFile, writeFile, mkdir, stat } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { LABELS, parseRecord, validateSnapshot } from '../lib/telemetry.mjs';
import {normalizeMessageText} from '../lib/message-content.mjs';
import {progressFromRecord,isPublicCommentaryRecord} from '../lib/progress.mjs';
import { PromptRelay } from './prompt-relay.mjs';
import {RequestBackoff,responseError} from './backoff.mjs';
import {CompletionArchive} from './completion-archive.mjs';
import {runtimePowerService} from './runtime-power-service.mjs';
import {powerReader,runtimeCadence,runtimeActive} from './runtime-power.mjs';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const configPath=process.env.OFFICE_BRIDGE_CONFIG||path.join(root,'.local/bridge.json');
let config;try{config=JSON.parse(await readFile(configPath,'utf8'));}catch{console.error('Bridge configuration missing. See README.md for setup.');process.exit(1);}
const endpoint=new URL('/api/ingest',config.url);
if(endpoint.protocol!=='https:'&&endpoint.hostname!=='127.0.0.1'&&endpoint.hostname!=='localhost')throw new Error('Bridge requires HTTPS');
const sources=new Map();const history=new Map();
const relay=new PromptRelay(config,path.join(root,'.local/prompt-journal.json'));
await relay.load();
const archive=new CompletionArchive(config,path.join(root,'.local/completion-archive.json'));
let archiveReady=false;
try{await archive.load();archiveReady=true;}catch{console.error('Output archive journal needs attention. Live activity will continue; history was not replaced.');}
async function readAgent(agent){
 let state=sources.get(agent.id)||{offset:0,carry:'',last:null,status:'offline',activity:LABELS.idle};
 try {
  const info=await stat(agent.file);if(info.size<state.offset){state={offset:0,carry:'',last:null,status:'offline',activity:LABELS.idle};}
  if(info.size!==state.offset){
   const initial=state.offset===0;
   // Read a bounded tail on first connection. Later reads are incremental.
   let start=initial?Math.max(0,info.size-4*1024*1024):state.offset;
   const length=Math.min(info.size-start,8*1024*1024);const file=await open(agent.file,'r');const buffer=Buffer.alloc(length);
   try{await file.read(buffer,0,length,start);}finally{await file.close();}
   let text=(initial?'':state.carry)+buffer.toString('utf8');if(initial&&start>0)text=text.slice(text.indexOf('\n')+1);
   const lines=text.split('\n');state.carry=lines.pop()||'';state.offset=start+length;
   for(const line of lines){let record;try{record=JSON.parse(line);}catch{continue;}if(!record||typeof record!=='object')continue;
    const at=Date.parse(record.timestamp);if(typeof record.timestamp!=='string'||!Number.isFinite(at)||at>Date.now()+60000)continue;
    relay.observe(agent.id,record);
    if(archiveReady)try{archive.observe(agent.id,record);}catch{console.error('An output could not be archived. Its original Codex session was kept.');}
    const payload=record.payload||{};
    const turnId=typeof payload.turn_id==='string'?payload.turn_id:null;
    // Background commands can finish hours after their owning turn closed.
    // Keep those results in history, but never reopen the completed task or
    // overwrite the state of a newer turn. Unknown/unclosed turns stay visible.
    const closedTurnTool=record.type==='event_msg'&&payload.type==='item_completed'&&turnId&&state.closedTurns?.has(turnId);
    const current=(!state.last||at>=Date.parse(state.last))&&!closedTurnTool;
    if(record.type==='event_msg'&&['task_complete','turn_aborted'].includes(payload.type)&&turnId){
     state.closedTurns??=new Set();state.closedTurns.add(turnId);
     if(state.closedTurns.size>256)state.closedTurns.delete(state.closedTurns.values().next().value);
    }
    const progress=progressFromRecord(record);
    // Public commentary can refine a working caption, but cannot manufacture
    // activity, revive stale presence, or add noise to the activity timeline.
    // An unmatched newer public update clears the caption; its timestamp still
    // advances the hint watermark so delayed older text cannot restore it.
    if(isPublicCommentaryRecord(record)&&current&&state.status==='working'&&(!state.progressAt||at>=Date.parse(state.progressAt))){state.progress=progress;state.progressAt=record.timestamp;}
    const parsed=parseRecord(record);if(!parsed)continue;
    if(current){
     state.last=record.timestamp;state.status=parsed.status;state.activity=LABELS[parsed.kind];
     if(record.type==='event_msg'&&['task_started','task_complete','turn_aborted'].includes(record.payload?.type)){state.progress=null;state.progressAt=null;}
    }
    // Quiet heartbeat endings update presence without replacing useful work or
    // adding another item to the bounded activity/review history.
    if(parsed.kind==='idle')continue;
    if(current){
     if(parsed.kind==='completed')state.completedAt=record.timestamp;
     if(record.type==='event_msg'&&record.payload?.type==='task_complete'&&['completed','waiting'].includes(parsed.kind))state.result=Buffer.from(normalizeMessageText(String(record.payload.last_agent_message||'')),'utf8').subarray(0,4000).toString('utf8');
     if(parsed.status==='waiting'||parsed.status==='error')state.attentionAt=record.timestamp;
    }
    const id=createHash('sha256').update(agent.id+record.timestamp+parsed.kind).digest('hex').slice(0,24);
    history.set(id,{id,agentId:agent.id,at:record.timestamp,...parsed,label:LABELS[parsed.kind]});
   }
  }
  sources.set(agent.id,state);
  const old=state.last&&Date.now()-Date.parse(state.last)>10*60*1000;
  const progress=state.status==='working'&&!old&&state.progressAt&&Date.now()-Date.parse(state.progressAt)<=3*60*1000?state.progress||null:null;
  return {id:agent.id,status:old&&state.status==='working'?'waiting':state.status,activity:old&&state.status==='working'?LABELS.waiting:state.activity,updatedAt:state.last,completedAt:state.completedAt||null,attentionAt:state.attentionAt||null,result:state.result||null,progress};
 }catch{ return {id:agent.id,status:'offline',activity:LABELS.idle,updatedAt:null,progress:null}; }
}
let stopping=false,studioLauncher=null;
const readPower=powerReader(path.join(root,'.local/runtime-power.json'));
let power=null;
const cadence=()=>runtimeCadence(power,runtimeActive(relay.context?.agents||[],relay.entries));
for(const signal of ['SIGINT','SIGTERM'])process.on(signal,()=>{stopping=true;studioLauncher?.close();studioLauncher?.closeAllConnections?.();});
await mkdir(path.join(root,'.local'),{recursive:true});
let lastPublished=0,lastFingerprint='',publishing=null;
const ingestBackoff=new RequestBackoff();
async function tick(force=false){
 power=await readPower();
 const agents=await Promise.all(config.agents.map(readAgent));
 relay.context={agents,events:[...history.values()].sort((a,b)=>Date.parse(b.at)-Date.parse(a.at)).slice(0,25)};
 if(!agents.some(a=>a.id==='manager'))agents.push(relay.managerState());
 const events=[...history.values()].sort((a,b)=>Date.parse(b.at)-Date.parse(a.at)).slice(0,100);
 history.clear();events.forEach(e=>history.set(e.id,e));
 const snapshot=validateSnapshot({version:1,observedAt:new Date().toISOString(),agents,events,capabilities:{imageAttachments:1}});
 if(process.argv.includes('--dry-run')){console.log(JSON.stringify(snapshot,null,2));return;}
 if(Object.values(relay.entries).some(e=>e.dirty))await relay.save();
 const fingerprint=JSON.stringify({agents,events});
 if(!force&&fingerprint===lastFingerprint&&Date.now()-lastPublished<cadence().heartbeatMs)return;
 if(publishing||!ingestBackoff.ready())return;
 // Bound uploads during rapidly changing chats; local sampling remains 1s.
 if(!force&&Date.now()-lastPublished<cadence().publishMinMs)return;
 // One upload at a time; sampling keeps running while the network is busy.
 // The next tick publishes the latest state if it changed during this upload.
 publishing=publish(snapshot,fingerprint,agents).catch(e=>{const delay=ingestBackoff.fail(e);console.error(`${new Date().toISOString()} ${e.message}; retrying in ${Math.ceil(delay/1000)}s`);}).finally(()=>{publishing=null;});
 if(force)await publishing;
}
async function publish(snapshot,fingerprint,agents){
 const response=await fetch(endpoint,{method:'POST',headers:{'Authorization':`Bearer ${config.bridgeKey}`,'Content-Type':'application/json'},body:JSON.stringify(snapshot),signal:AbortSignal.timeout(15000)});
 if(!response.ok)throw await responseError(response,'Office');
 ingestBackoff.success();lastPublished=Date.now();lastFingerprint=fingerprint;
 await writeFile(path.join(root,'.local/bridge-status.json'),JSON.stringify({lastSync:snapshot.observedAt,runtime:{mode:power?.mode||'off',cadence:cadence(),queueLastSuccessAt:relay.lastQueueSuccessAt||null,queueLastFailureAt:relay.lastQueueFailureAt||null},agents:agents.map(a=>({id:a.id,status:a.status}))}),{mode:0o600});
 console.log(`${snapshot.observedAt} synced ${agents.length} agents, ${snapshot.events.length} recent events`);
}
async function safely(task){try{await task();}catch(e){console.error(`${new Date().toISOString()} ${e.message}`);}}
async function loop(task,interval){
 while(!stopping){const started=Date.now();await safely(task);if(!stopping)await new Promise(r=>setTimeout(r,Math.max(250,(typeof interval==='function'?interval():interval)-(Date.now()-started))));}
}
// Observe local logs every second and publish changes immediately; unchanged
// snapshots keep a sixty-second heartbeat. Prompt pickup never waits for ingest.
// This optional listener accepts only signed, user-clicked Studio launch tickets.
// It is never started by dry-run/one-shot checks and adds no polling or uploads.
if(config.studio&&!process.argv.includes('--dry-run')&&!process.argv.includes('--once')){
 try{
  const {startStudioLauncher}=await import('./studio-launcher.mjs');
  studioLauncher=await startStudioLauncher({bridgeKey:config.bridgeKey,installationId:config.studio.installationId,studioDirectory:config.studio.studioDirectory,origins:config.studio.origins,runtimeControl:runtimePowerService({file:path.join(root,'.local/runtime-power.json'),key:config.bridgeKey,installationId:config.studio.installationId,appliedMode:()=>power?.mode||'off'}),port:4175,nodePath:process.execPath});
  console.log('Local Proposal Studio launcher is available.');
 }catch{console.error('Local Proposal Studio launcher unavailable. The office bridge will continue; use the manual Studio launcher.');}
}
await safely(()=>tick(true));
if(process.argv.includes('--dry-run'))process.exit(0);
// Backfill only the configured session finals. It is independent of live
// snapshots and never dispatches a prompt or uploads raw session records.
const backfill=archiveReady?archive.backfill(config.agents,(id,record)=>relay.historyRecord(id,record),async id=>{if(relay.finishHistory(id))await relay.save();}).catch(()=>console.error('Output backfill is incomplete. Existing local and server history was kept.')):Promise.resolve();
if(process.argv.includes('--once')){await backfill;if(archiveReady)await safely(()=>archive.flush());await safely(()=>relay.tick());await safely(()=>relay.flushReceipts());}
else await Promise.all([backfill,loop(()=>tick(),()=>cadence().sampleMs),loop(()=>relay.tick(),()=>cadence().queueMs),loop(()=>relay.flushReceipts(),500),loop(()=>archiveReady?archive.flush():Promise.resolve(),1000)]);
