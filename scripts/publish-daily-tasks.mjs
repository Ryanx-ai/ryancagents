import {readFile,stat} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
import {DAILY_TASK_BYTES,validateDailyTasks,projectDailyTasks} from '../lib/board-tasks.mjs';

const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
try{
 const args=process.argv.slice(2),index=args.indexOf('--input'),file=args[index+1];
 if(index<0||!file||file.startsWith('--')||args.some((a,i)=>a!=='--input'&&a!=='--dry-run'&&i!==index+1))throw Error('Use --input <Manager daily-task JSON> [--dry-run].');
 const info=await stat(file);if(!info.isFile()||info.size>DAILY_TASK_BYTES)throw Error('Daily-task snapshot is too large or unreadable.');
 let raw;try{raw=JSON.parse(await readFile(file,'utf8'));}catch{throw Error('Daily-task snapshot could not be read.');}
 const input=validateDailyTasks(raw),notes=projectDailyTasks(input);
 if(args.includes('--dry-run')){console.log(JSON.stringify({valid:true,date:input.date,mode:input.mode,tasks:notes.length,waiting:input.tasks.filter(t=>t.status==='waiting').length,bytes:Buffer.byteLength(JSON.stringify(input)),writes:false}));process.exit(0);}
 let config;try{config=JSON.parse(await readFile(process.env.OFFICE_BRIDGE_CONFIG||path.join(root,'.local/bridge.json'),'utf8'));}catch{throw Error('The existing bridge configuration could not be read.');}
 let endpoint;try{endpoint=new URL('/api/board/tasks',config.url);}catch{throw Error('The configured bridge URL is invalid.');}
 if(endpoint.protocol!=='https:'||endpoint.username||endpoint.password)throw Error('Daily-task publishing requires HTTPS.');
 if(typeof config.bridgeKey!=='string'||!config.bridgeKey)throw Error('The existing bridge key is unavailable.');
 let response;try{response=await fetch(endpoint,{method:'PUT',headers:{Authorization:`Bearer ${config.bridgeKey}`,'Content-Type':'application/json'},body:JSON.stringify(input),redirect:'error',signal:AbortSignal.timeout(15000)});}catch{throw Error('Daily-task publication is unavailable. Retry the same snapshot later; existing tasks are kept.');}
 if(!response.ok)throw Error(`Daily-task publication failed (HTTP ${response.status}). Existing tasks were kept.`);
 const receipt=await response.json().catch(()=>null);
 if(receipt?.ok!==true||receipt.date!==input.date||receipt.mode!=='manual_daily_snapshot'||receipt.total!==notes.length||!Number.isSafeInteger(receipt.added)||!Number.isSafeInteger(receipt.kept)||receipt.added+receipt.kept!==notes.length)throw Error('Daily-task receipt was unreadable. Retry the same snapshot to reconcile.');
 console.log(JSON.stringify(receipt));
}catch(error){console.error(error instanceof Error?error.message:'Daily-task publication failed.');process.exitCode=1;}
