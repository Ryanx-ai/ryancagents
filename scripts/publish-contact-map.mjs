import {readFile,writeFile,rename,mkdir,chmod,stat,unlink} from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
import {projectContactMap} from '../lib/contact-map-opportunities.mjs';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..'),dir=path.join(root,'.local/contact-map-sync');
const managerFile=path.resolve(root,'../manager-2026-12-02/ACTIVE-LEADS.json');
const digest=v=>createHash('sha256').update(JSON.stringify(v)).digest('hex');
const read=async file=>JSON.parse(await readFile(file,'utf8'));
async function atomic(name,value){const file=path.join(dir,name),tmp=file+'.'+process.pid+'.tmp';await writeFile(tmp,JSON.stringify(value),{mode:0o600});await rename(tmp,file);}
async function request(method,body,audit=false){const config=await read(path.join(root,'.local/bridge.json')),url=new URL('/api/board/opportunities'+(audit?'?includeDeleted=1':''),config.url);if(url.protocol!=='https:'||url.username||url.password)throw Error('HTTPS required');const r=await fetch(url,{method,headers:{Authorization:'Bearer '+config.bridgeKey,'Content-Type':'application/json'},...(body?{body:JSON.stringify(body)}:{}),redirect:'error',signal:AbortSignal.timeout(20000)});if(!r.ok)throw Error('HQ publication HTTP '+r.status);const result=await r.json();if(result.ok!==true)throw Error('HQ receipt invalid');return result;}
try{
 await mkdir(dir,{recursive:true,mode:0o700});await chmod(dir,0o700);
 const args=process.argv.slice(2),flag=name=>args.includes(name),arg=name=>args[args.indexOf(name)+1];
 let engagementAudit;try{engagementAudit=await read(path.join(dir,'engagement-audit.json'));}catch(e){if(e.code!=='ENOENT')throw Error('Engagement audit unreadable; preserved');}
 const manager=await read(managerFile),managerInfo=await stat(managerFile),contextHash=digest([manager,engagementAudit||null,await readFile(path.join(root,'lib/contact-map-opportunities.mjs'),'utf8'),await readFile(path.join(root,'scripts/contact-map-reader.js'),'utf8')]);let journal=null;try{journal=await read(path.join(dir,'journal.json'));}catch(e){if(e.code!=='ENOENT')throw Error('Sync journal unreadable; preserved');}
 if(flag('--preflight')){console.log(JSON.stringify({sourceModifiedAt:journal?.sourceSync?.sourceModifiedAt||null,contextUnchanged:journal?.contextHash===contextHash,hasSnapshot:!!journal?.sourceSync,watchNames:manager.records.map(r=>r.account),watchEmails:[...new Set(manager.records.flatMap(r=>String(r.email||'').toLowerCase().match(/[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}/g)||[]))]}));}
 else if(flag('--readback')||flag('--audit-readback')){const result=await request('GET',undefined,flag('--audit-readback'));await atomic(flag('--audit-readback')?'audit-readback.json':'readback.json',result);console.log(JSON.stringify({ok:true,boardRevision:result.boardRevision,records:result.opportunities?.records.length||0,...(result.audit?{auditRows:result.audit.records.length,deleted:result.audit.records.filter(r=>r.deleted).length,sourceExcluded:result.audit.records.filter(r=>r.sourceExcluded).length}:{}),sourceSync:result.opportunities?.sourceSync||null}));}
 else if(flag('--restore-input')){const file=path.resolve(arg('--restore-input'));if(path.dirname(file)!==dir||(await stat(file)).size>1000)throw Error('Invalid restore input');const input=await read(file);if(input.op!=='restore'||Object.keys(input).sort().join(',')!=='id,op,version')throw Error('Invalid restore input');const receipt=await request('POST',input);await atomic('restore-receipt.json',receipt);console.log(JSON.stringify({ok:true,restoredId:input.id}));}
 else if(flag('--error')||flag('--unchanged')){
  const now=new Date().toISOString(),error=flag('--error')?arg('--error'):null;if(error&&!/^[a-z_]{1,80}$/.test(error))throw Error('Invalid error code');
  if(!error&&(!journal?.sourceSync||arg('--unchanged')!==journal.sourceSync.sourceModifiedAt||contextHash!==journal.contextHash))throw Error('Unchanged revision not verified');
  const sourceSync={...(journal?.sourceSync||{kind:'contact_map',checkedAt:null,sourceModifiedAt:null,revision:'',cadenceMinutes:45,refreshMode:'existing_agent_cycle'}),lastAttemptAt:now,status:error?'error':'current',...(error?{error:'Contact Map refresh failed ('+error+'). Last good records retained.'}:{checkedAt:now})};if(!error)delete sourceSync.error;
  if(flag('--dry-run'))console.log(JSON.stringify({ok:true,dryRun:true,unchanged:!error,rangeReads:0}));
  else{const receipt=await request('POST',{sourceSync});if(journal){journal.sourceSync=sourceSync;await atomic('journal.json',journal);}console.log(JSON.stringify({...receipt,unchanged:!error,rangeReads:0}));}
 }else{
  if(!flag('--input'))throw Error('Use --preflight, --input, --unchanged, --error or --readback');
  const file=path.resolve(arg('--input'));if(path.dirname(file)!==dir)throw Error('Input must be in private sync directory');await chmod(file,0o600);const info=await stat(file);if(info.size>2_000_000)throw Error('Bounded source input too large');
  if(journal?.engagementAuditInstalled&&!engagementAudit)throw Error('Engagement audit missing; last good source retained');
  const input=await read(file),snapshot=projectContactMap(input,manager,managerInfo.mtime.toISOString(),engagementAudit);
  const counts=snapshot.records.reduce((out,r)=>({...out,[r.category]:(out[r.category]||0)+1}),{}),tiers=snapshot.records.reduce((out,r)=>({...out,[r.engagementTier]:(out[r.engagementTier]||0)+1}),{});
  await atomic('candidate.json',snapshot);
  if(flag('--dry-run'))console.log(JSON.stringify({ok:true,dryRun:true,records:snapshot.records.length,counts,tiers,bytes:Buffer.byteLength(JSON.stringify(snapshot)),coverage:snapshot.sourceSync.coverage}));
  else{
   const receipt=await request('PUT',snapshot),readback=await request('GET');if(readback.opportunities?.sourceSync?.revision!==snapshot.sourceSync.revision)throw Error('Published source revision not confirmed');await atomic('readback.json',readback);
   await atomic('last-good-input.json',input);await atomic('last-good-snapshot.json',snapshot);await atomic('journal.json',{version:1,contextHash,engagementAuditInstalled:!!engagementAudit,sourceSync:snapshot.sourceSync,publishedAt:new Date().toISOString(),counts,tiers});
   if(path.basename(file).startsWith('incoming-'))await unlink(file);
   console.log(JSON.stringify({...receipt,records:snapshot.records.length,counts,tiers,revision:snapshot.sourceSync.revision}));
  }
 }
}catch(e){const known=['HTTPS required','HQ receipt invalid','Sync journal unreadable; preserved','Invalid error code','Unchanged revision not verified','Input must be in private sync directory','Bounded source input too large','Published source revision not confirmed','Invalid opportunity snapshot.','Invalid opportunity record.'];const message=e instanceof Error?e.message:'';console.error(known.includes(message)||/^HQ publication HTTP \d{3}$/.test(message)?message:'Contact Map publication failed; private source and last good state were retained.');process.exitCode=1;}
