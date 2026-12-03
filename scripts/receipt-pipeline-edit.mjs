import {readFile,writeFile,mkdir,chmod,rename,stat} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
import {validatePipelineEditReceipt} from '../lib/pipeline-edits.mjs';
import {pipelineEditRequestId} from '../lib/pipeline-edit-command.mjs';

const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
async function config(){
 let value;try{value=JSON.parse(await readFile(process.env.OFFICE_BRIDGE_CONFIG||path.join(root,'.local/bridge.json'),'utf8'));}catch{throw Error('The existing bridge configuration is unavailable.');}
 let endpoint;try{endpoint=new URL('/api/board/pipeline/edits',value.url);}catch{throw Error('The existing bridge URL is invalid.');}
 if(endpoint.protocol!=='https:'||endpoint.username||endpoint.password||typeof value.bridgeKey!=='string'||!value.bridgeKey)throw Error('The existing HTTPS bridge configuration is invalid.');
 return {endpoint,key:value.bridgeKey};
}
async function request(configuration,method,id,input){
 const url=new URL(configuration.endpoint);if(id)url.searchParams.set('requestId',id);
 let response;try{response=await fetch(url,{method,headers:{Authorization:'Bearer '+configuration.key,'Content-Type':'application/json'},...(input?{body:JSON.stringify(input)}:{}),redirect:'error',signal:AbortSignal.timeout(20000)});}catch{throw Error('Pipeline edit receipt is unavailable. Keep the same request ID; do not repeat the source write.');}
 if(!response.ok)throw Error(`Pipeline edit receipt failed (HTTP ${response.status}). Source writes must not be repeated without readback.`);
 const result=await response.json().catch(()=>null);if(result?.ok!==true)throw Error('Pipeline edit readback is invalid. Do not repeat the source write.');return result;
}
async function save(id,result){
 const dir=path.join(root,'.local/pipeline-edits');await mkdir(dir,{recursive:true,mode:0o700});await chmod(dir,0o700);
 const file=path.join(dir,id+'.json'),temp=file+'.'+process.pid+'.tmp';await writeFile(temp,JSON.stringify(result,null,2),{mode:0o600});await rename(temp,file);await chmod(file,0o600);return file;
}
try{
 const args=process.argv.slice(2),mode=args[0],dry=args[2]==='--dry-run';
 if(!['--input','--readback'].includes(mode)||!args[1]||args.length!==(dry?3:2)||mode==='--readback'&&dry||mode==='--readback'&&!pipelineEditRequestId(args[1]))throw Error('Use --input <private receipt JSON> [--dry-run] or --readback <request ID>.');
 let input;
 if(mode==='--input'){
  const info=await stat(args[1]);if(!info.isFile()||info.size>8192)throw Error('Pipeline edit receipt exceeds the bounded input limit.');
  input=validatePipelineEditReceipt(JSON.parse(await readFile(args[1],'utf8')));
 }
 if(dry)console.log(JSON.stringify({ok:true,valid:true,writes:false,requestId:input.requestId,status:input.status}));
 else{
  const configuration=await config(),id=input?.requestId||args[1];
  if(input)await request(configuration,'PATCH',null,input);
  const result=await request(configuration,'GET',id);
  if(result.edit?.requestId!==id||!result.operation||input&&JSON.stringify(result.operation.receipt)!==JSON.stringify(input))throw Error('Pipeline edit readback did not match the exact receipt. Do not repeat the source write.');
  const file=await save(id,{...result,verifiedAt:new Date().toISOString()});
  console.log(JSON.stringify({ok:true,requestId:id,status:result.edit.status,recordId:result.edit.recordId,readbackFile:file}));
 }
}catch(error){
 const message=error instanceof Error?error.message:'';
 console.error(error?.name==='OfficeStorageError'||/^(Use --input|The existing|Pipeline edit)/.test(message)?message:'Pipeline edit operation failed. Private data and any prior source write were preserved.');process.exitCode=1;
}
