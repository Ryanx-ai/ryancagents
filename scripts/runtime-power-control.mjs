import {readFile,writeFile,rename,mkdir} from 'node:fs/promises';
import {randomBytes} from 'node:crypto';
import {homedir} from 'node:os';
import path from 'node:path';
import {STANDARD,validatePower,runtimeCadence,workingHours} from './runtime-power.mjs';
const mode=process.argv[2],at=process.argv.indexOf('--file');
if(!['on','off','status'].includes(mode))throw Error('Use on, off or status. Optional --file selects an isolated policy path.');
const file=at>=0?process.argv[at+1]:path.join(homedir(),'Library/Application Support/RyanHQ/.local/runtime-power.json');
if(!file||file.startsWith('--'))throw Error('Policy path required.');
let v;try{v=validatePower(JSON.parse(await readFile(file,'utf8')));}catch(e){if(e.code!=='ENOENT')throw e;v={version:1,mode:'off',timeZone:'Asia/Singapore',weekdays:[1,2,3,4,5],startHour:9,endHour:18,baseline:{...STANDARD},capturedAt:new Date().toISOString()};}
if(mode!=='status'){v={...v,mode,lastControlAt:Date.now(),lastControlNonce:randomBytes(24).toString('hex'),changedAt:new Date().toISOString()};validatePower(v);await mkdir(path.dirname(file),{recursive:true,mode:0o700});const tmp=file+'.'+process.pid+'.tmp';await writeFile(tmp,JSON.stringify(v,null,2)+'\n',{mode:0o600,flag:'wx'});await rename(tmp,file);}
let health=null;try{const h=JSON.parse(await readFile(path.join(path.dirname(file),'bridge-status.json'),'utf8'));health={lastPublishedAt:h.lastSync,publicationStale:!Number.isFinite(Date.parse(h.lastSync))||Date.now()-Date.parse(h.lastSync)>150000,runtime:h.runtime||null};}catch{}
console.log(JSON.stringify({health,mode:v.mode,workingHours:workingHours(v),idleCadence:runtimeCadence(v),activeCadence:runtimeCadence(v,true),policy:file,baseline:v.baseline}));
