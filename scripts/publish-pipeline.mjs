import {readFile,writeFile,rename,mkdir,chmod,stat} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
import {PIPELINE_BYTES,validatePipelineSnapshot,validatePipelineFailure,pipelineFingerprint} from '../lib/pipeline.mjs';

const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..'),dir=path.join(root,'.local/pipeline-sync');
async function atomic(name,value){await mkdir(dir,{recursive:true,mode:0o700});await chmod(dir,0o700);const file=path.join(dir,name),temp=file+'.'+process.pid+'.tmp';await writeFile(temp,JSON.stringify(value,null,2),{mode:0o600});await rename(temp,file);await chmod(file,0o600);}
async function readInput(file,limit){const info=await stat(file);if(!info.isFile()||info.size>limit)throw Error('Input exceeds the private Pipeline limit.');try{return JSON.parse(await readFile(file,'utf8'));}catch{throw Error('Pipeline input is unreadable; existing records were kept.');}}
async function configuration(){
 let config;try{config=JSON.parse(await readFile(process.env.OFFICE_BRIDGE_CONFIG||path.join(root,'.local/bridge.json'),'utf8'));}catch{throw Error('The existing bridge configuration is unavailable.');}
 let endpoint;try{endpoint=new URL('/api/board/pipeline',config.url);}catch{throw Error('The existing bridge URL is invalid.');}
 if(endpoint.protocol!=='https:'||endpoint.username||endpoint.password)throw Error('Pipeline publishing requires HTTPS.');
 if(typeof config.bridgeKey!=='string'||!config.bridgeKey)throw Error('The existing bridge key is unavailable.');
 return {endpoint,key:config.bridgeKey};
}
async function request(config,method,input){
 let response;try{response=await fetch(config.endpoint,{method,headers:{Authorization:'Bearer '+config.key,'Content-Type':'application/json'},...(input?{body:JSON.stringify(input)}:{}),redirect:'error',signal:AbortSignal.timeout(20000)});}catch{throw Error('Pipeline publication is unavailable. Retry the same input to reconcile; last good records are retained.');}
 if(!response.ok)throw Error('Pipeline request failed (HTTP '+response.status+'). Existing records were kept.');
 const result=await response.json().catch(()=>null);if(result?.ok!==true)throw Error('Pipeline receipt was unreadable. Verify readback before retrying.');return result;
}
function readbackSnapshot(view){
 if(!view)return null;
 const {schemaVersion,generatedAt,sourceCheckedAt,sourceStatus,limitations,records}=view;
 const snapshot=validatePipelineSnapshot({schemaVersion,generatedAt,sourceCheckedAt,sourceStatus,limitations,records});
 if(pipelineFingerprint(snapshot)!==view.revision)throw Error('Pipeline readback revision did not match its records.');return snapshot;
}
try{
 const args=process.argv.slice(2),mode=args[0],dryRun=args.includes('--dry-run');
 if(!['--input','--error-input','--readback'].includes(mode)||mode==='--readback'&&args.length!==1||mode!=='--readback'&&(args.length!==(dryRun?3:2)||!args[1]||args[1].startsWith('--')||dryRun&&args[2]!=='--dry-run'))throw Error('Use --input <private JSON> [--dry-run], --error-input <private JSON> [--dry-run], or --readback.');
 const input=mode==='--readback'?null:mode==='--input'?validatePipelineSnapshot(await readInput(args[1],PIPELINE_BYTES)):validatePipelineFailure(await readInput(args[1],2048));
 if(dryRun){console.log(JSON.stringify({ok:true,valid:true,writes:false,...(mode==='--input'?{records:input.records.length,sourceStatus:input.sourceStatus,sourceCheckedAt:input.sourceCheckedAt,unknownQuoteValues:input.records.filter(r=>r.quote.tcv===null||r.quote.customerPayable===null).length}:{failure:true})}));}
 else{
  const config=await configuration();let receipt=null;
  if(input)receipt=await request(config,mode==='--input'?'PUT':'POST',input);
  const readback=await request(config,'GET');readbackSnapshot(readback.pipeline);
  if(receipt&&readback.pipeline?.revision!==receipt.revision)throw Error('A different Pipeline revision is live. Reconcile readback before retrying.');
  if(mode==='--input'){
   const view=readback.pipeline;if(view.generatedAt!==input.generatedAt||view.sourceCheckedAt!==input.sourceCheckedAt||view.sourceStatus!==input.sourceStatus||view.records.length!==receipt.records)throw Error('Pipeline publication was not confirmed by readback.');
   const rows=new Map(view.records.map(r=>[r.id,r]));for(const row of input.records)if(JSON.stringify(rows.get(row.id))!==JSON.stringify(row))throw Error('A Pipeline source record was not confirmed by readback.');
   if(input.sourceStatus==='current'&&view.revision!==pipelineFingerprint(input))throw Error('Pipeline full snapshot was not confirmed by readback.');
  }
  if(mode==='--error-input'&&(readback.pipeline.lastAttemptAt!==input.attemptedAt||readback.pipeline.lastError!==input.error))throw Error('Pipeline failure receipt was not confirmed by readback.');
  await atomic('readback.json',readback);
  if(receipt)await atomic('last-publication.json',{receipt,verifiedAt:new Date().toISOString(),boardRevision:readback.boardRevision});
  console.log(JSON.stringify({ok:true,...(receipt?{changed:receipt.changed}:{}),revision:readback.pipeline?.revision??null,records:readback.pipeline?.records.length??0,sourceStatus:readback.pipeline?.sourceStatus??null,status:readback.pipeline?.status??'unpublished',sourceCheckedAt:readback.pipeline?.sourceCheckedAt??null,boardRevision:readback.boardRevision}));
 }
}catch(error){
 const message=error instanceof Error?error.message:'';
 const known=error?.name==='OfficeStorageError'||/^(?:Use --input|Input exceeds|Pipeline input is unreadable|The existing bridge|Pipeline publishing requires|Pipeline publication is unavailable|Pipeline request failed \(HTTP \d{3}\)|Pipeline receipt was unreadable|Pipeline readback revision|A different Pipeline revision|Pipeline publication was not confirmed|A Pipeline source record|Pipeline full snapshot|Pipeline failure receipt)/.test(message);
 console.error(known?message:'Pipeline publication failed; private source and last good state were retained.');process.exitCode=1;
}
