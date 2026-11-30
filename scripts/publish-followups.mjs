import {readFile,writeFile,rename,mkdir,open,unlink,stat,chmod} from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {validateFollowupSnapshot,followupFingerprint} from '../lib/board-followups.mjs';
import {boardPublishFailure,BOARD_CHECKIN_MS} from './board-publisher.mjs';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..'),privateDir=path.join(root,'.local');
const args=process.argv.slice(2),inputIndex=args.indexOf('--input');
const inputPath=inputIndex>=0?args[inputIndex+1]:path.join(privateDir,'board-followups-input.json');
const journalPath=path.join(privateDir,'followups-publish-state.json'),lockPath=path.join(privateDir,'followups-publish.lock');
async function atomic(file,value){const temporary=`${file}.${process.pid}.tmp`;await writeFile(temporary,JSON.stringify(value),{mode:0o600});await rename(temporary,file);await chmod(file,0o600);}
async function journal(){try{return JSON.parse(await readFile(journalPath,'utf8'));}catch(error){if(error.code==='ENOENT')return {};throw Error('Follow-up publisher journal could not be read. Existing state was kept.');}}
async function acquire(){
 try{const handle=await open(lockPath,'wx',0o600);await handle.writeFile(JSON.stringify({pid:process.pid}));return handle;}
 catch(error){
  if(error.code!=='EEXIST')throw error;const info=await stat(lockPath);let alive=true;
  try{const owner=JSON.parse(await readFile(lockPath,'utf8'));if(!Number.isSafeInteger(owner.pid)||owner.pid<1)alive=false;else try{process.kill(owner.pid,0);}catch(cause){if(cause.code==='ESRCH')alive=false;}}catch{alive=false;}
  if(!alive&&Date.now()-info.mtimeMs>120000){await unlink(lockPath);return acquire();}return null;
 }
}
let lock;
try{
 if(typeof inputPath!=='string'||inputPath.startsWith('--'))throw Error('Provide the approved follow-up display input path.');
 const info=await stat(inputPath);if(!info.isFile()||info.size>750000)throw Error('Follow-up display input is too large or unavailable.');
 const bytes=await readFile(inputPath);if(bytes.length>750000)throw Error('Follow-up display input is too large.');
 let raw;try{raw=JSON.parse(bytes.toString('utf8'));}catch{throw Error('Follow-up display input could not be read.');}
 // This strict gate is before config reads, locks, journals or network calls.
 const input=validateFollowupSnapshot(raw),counts={tasks:input.tasks.length,scheduledEmails:input.tasks.filter(row=>row.kind==='followup_email'&&row.status==='scheduled').length,availabilityReviews:input.tasks.filter(row=>row.kind==='availability_review').length,undated:input.tasks.filter(row=>row.dueAt===null).length};
 if(args.includes('--dry-run')){console.log(JSON.stringify({valid:true,ready:true,...counts}));process.exit(0);}
 await mkdir(privateDir,{recursive:true,mode:0o700});lock=await acquire();if(!lock){console.log(JSON.stringify({published:false,reason:'publisher-busy'}));process.exit(0);}
 const state=await journal(),fingerprint=followupFingerprint(input),now=Date.now();
 if(Number.isFinite(state.retryAt)&&state.retryAt>now)console.log(JSON.stringify({published:false,reason:'backoff'}));
 else if(state.fingerprint===fingerprint&&now-state.publishedAt<BOARD_CHECKIN_MS)console.log(JSON.stringify({published:false,reason:'unchanged'}));
 else{
  let config;try{config=JSON.parse(await readFile(process.env.OFFICE_BRIDGE_CONFIG||path.join(privateDir,'bridge.json'),'utf8'));}catch{throw Error('The existing bridge configuration could not be read.');}
  let endpoint;try{endpoint=new URL('/api/board/followups',config.url);}catch{throw Error('The bridge URL is invalid.');}
  if(endpoint.protocol!=='https:'&&!['127.0.0.1','localhost'].includes(endpoint.hostname))throw Error('Follow-up publication requires HTTPS.');
  if(typeof config.bridgeKey!=='string'||!config.bridgeKey)throw Error('The existing bridge credential is unavailable.');
  let response;
  try{response=await fetch(endpoint,{method:'PUT',headers:{Authorization:`Bearer ${config.bridgeKey}`,'Content-Type':'application/json'},body:JSON.stringify(input),signal:AbortSignal.timeout(15000)});}
  catch{await atomic(journalPath,boardPublishFailure(state));throw Error('Follow-up publication unavailable. The next existing cycle will retry with backoff.');}
  if(!response.ok){await atomic(journalPath,boardPublishFailure(state,response.status,response.headers.get('retry-after')));throw Error(`Follow-up publication failed (HTTP ${response.status}). No source task changed.`);}
  const receipt=await response.json().catch(()=>null);if(receipt?.ok!==true){await atomic(journalPath,boardPublishFailure(state));throw Error('Follow-up publish receipt was unreadable.');}
  await atomic(journalPath,{fingerprint,publishedAt:Date.now(),failures:0,retryAt:0});console.log(JSON.stringify({published:true,...counts}));
 }
}catch(error){console.error(error instanceof Error&&error.name==='OfficeStorageError'?error.message:error instanceof Error&&['Provide','Follow-up','The existing','The bridge'].some(prefix=>error.message.startsWith(prefix))?error.message:'Follow-up publication failed. Existing board data was kept.');process.exitCode=1;}
finally{if(lock){await lock.close();await unlink(lockPath).catch(()=>{});}}
