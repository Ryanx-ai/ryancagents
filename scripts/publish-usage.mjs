import {readFile,stat} from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {normalizeManagerUsageReceipt} from '../lib/board-usage.mjs';

const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const args=process.argv.slice(2),index=args.indexOf('--input'),inputPath=index>=0?args[index+1]:null;
try{
 if(typeof inputPath!=='string'||inputPath.startsWith('--'))throw Error('Provide --input with the verified Manager receipt path.');
 const info=await stat(inputPath);if(!info.isFile()||info.size>64000)throw Error('Usage receipt is too large or unavailable.');
 const bytes=await readFile(inputPath);if(bytes.length>64000)throw Error('Usage receipt is too large.');
 let raw;try{raw=JSON.parse(bytes.toString('utf8'));}catch{throw Error('Usage receipt JSON is invalid.');}
 const scheduleIndex=args.indexOf('--calendar-schedule');
 if(scheduleIndex>=0){
  const file=args[scheduleIndex+1];if(!file||(await stat(file)).size>16000)throw Error('Usage calendar receipt invalid.');
  const receipt=JSON.parse(await readFile(file,'utf8')),c=receipt.calendar;
  if(receipt.schemaVersion!==1||receipt.timezone!=='Asia/Singapore'||c?.status!=='ACTIVE'||c.days!=='daily'||c.overrideLowPowerOff!==true||c.rrule!=='RRULE:FREQ=DAILY;BYHOUR=0,8,12,15,18;BYMINUTE=0;BYSECOND=0'||!Number.isSafeInteger(c.updatedAt))throw Error('Usage calendar schedule is not verified.');
  raw.calendarSchedule={timeZone:receipt.timezone,days:c.days,times:c.localTimes,verifiedAt:receipt.verifiedAt};raw.cadenceMinutes.calendar=null;raw.appliedAt=new Date(c.updatedAt).toISOString();raw.verifiedAt=receipt.verifiedAt;raw.exceptions=raw.exceptions.filter(x=>x!=='calendar_unchanged'&&x!=='Scheduler stays at15minutes to protect appointment handling');
 }
 const input=normalizeManagerUsageReceipt(raw);
 if(args.includes('--dry-run')){console.log(JSON.stringify({valid:true,mode:input.mode,status:input.status,cadenceMinutes:input.cadenceMinutes,exceptions:input.exceptions.length}));process.exit(0);}
 let config;try{config=JSON.parse(await readFile(process.env.OFFICE_BRIDGE_CONFIG||path.join(root,'.local/bridge.json'),'utf8'));}catch{throw Error('Usage publisher could not read the existing bridge configuration.');}
 let endpoint;try{endpoint=new URL('/api/board/usage',config.url);}catch{throw Error('Usage publisher bridge URL is invalid.');}
 if(endpoint.username||endpoint.password||endpoint.protocol!=='https:'&&!(endpoint.protocol==='http:'&&['127.0.0.1','localhost'].includes(endpoint.hostname)))throw Error('Usage publication requires HTTPS or local development.');
 if(typeof config.bridgeKey!=='string'||!config.bridgeKey)throw Error('Usage publisher bridge credential is unavailable.');
 let response;try{response=await fetch(endpoint,{method:'PUT',redirect:'error',headers:{Authorization:`Bearer ${config.bridgeKey}`,'Content-Type':'application/json'},body:JSON.stringify(input),signal:AbortSignal.timeout(15000)});}catch{throw Error('Usage publication could not be confirmed. Retry the same verified receipt; it will not be applied twice.');}
 if(!response.ok)throw Error(`Usage publication failed (HTTP ${response.status}). No automation was changed.`);
 const receipt=await response.json().catch(()=>null);if(receipt?.ok!==true)throw Error('Usage publication receipt could not be confirmed.');
 console.log(JSON.stringify({published:true,changed:receipt.changed===true}));
}catch(error){console.error(error instanceof Error&&(error.name==='OfficeStorageError'||error.message.startsWith('Usage ')||error.message.startsWith('Provide --input'))?error.message:'Usage publication failed. Existing board data was kept.');process.exitCode=1;}
