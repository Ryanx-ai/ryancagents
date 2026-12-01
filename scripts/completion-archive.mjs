import {createHash} from 'node:crypto';
import {createReadStream} from 'node:fs';
import {readFile,writeFile,rename,chmod} from 'node:fs/promises';
import {createInterface} from 'node:readline';
import {completionFromRecord,validateCompletion} from '../lib/completions.mjs';
import {RequestBackoff,responseError} from './backoff.mjs';
const fingerprint=item=>createHash('sha256').update(JSON.stringify(item)).digest('hex');
export const ARCHIVE_REQUEST_TIMEOUT_MS=20000;

// This journal is separate from the command queue: retaining a result never
// replays a prompt. Only normalized task endings and hashes are stored here.
export class CompletionArchive{
 constructor(config,journalPath,request=fetch){this.config=config;this.path=journalPath;this.request=request;this.acknowledged={};this.pending=new Map();this.backoff=new RequestBackoff();}
 async load(){
  let value;try{value=JSON.parse(await readFile(this.path,'utf8'));}catch(error){if(error.code==='ENOENT')return;throw Error('Output archive journal could not be read. Existing data was kept.');}
  if(value?.version!==1||!value.acknowledged||typeof value.acknowledged!=='object'||Array.isArray(value.acknowledged)||!Array.isArray(value.pending))throw Error('Output archive journal needs attention. Existing data was kept.');
  for(const [id,hash] of Object.entries(value.acknowledged))if(!/^(scheduler|outreach|contacts|manager|designer|proposal|jenn|research)-\d+$/.test(id)||typeof hash!=='string'||!/^[a-f0-9]{64}$/.test(hash))throw Error('Output archive journal needs attention. Existing data was kept.');
  this.acknowledged=value.acknowledged;
  for(const raw of value.pending){const item=validateCompletion(raw);this.pending.set(item.id,item);}
 }
 async save(){
  const data=JSON.stringify({version:1,acknowledged:this.acknowledged,pending:[...this.pending.values()]});
  this.saveChain=(this.saveChain||Promise.resolve()).catch(()=>{}).then(async()=>{await writeFile(this.path+'.tmp',data,{mode:0o600});await rename(this.path+'.tmp',this.path);await chmod(this.path,0o600);});return this.saveChain;
 }
 observe(agentId,record){
  const item=completionFromRecord(agentId,record);if(!item)return;
  const digest=fingerprint(item);if(this.acknowledged[item.id]===digest)return;
  const current=this.pending.get(item.id);if(current&&fingerprint(current)!==digest)throw Error('Conflicting local output identity. Existing history was kept.');
  this.pending.set(item.id,item);
 }
 async backfill(agents,onRecord,onEnd){
  for(const agent of agents){
   const stream=createReadStream(agent.file,{encoding:'utf8'}),lines=createInterface({input:stream,crlfDelay:Infinity});
   try{for await(const line of lines){
    // Large tool/user records are ignored without parsing. Their contents do
    // not enter the archive, even if their text mentions a completion.
    if(!line.includes('task_complete')&&!(onRecord&&(line.includes('task_started')||line.includes('user_message')||line.includes('turn_context')||line.includes('turn_aborted')||line.includes('"user"'))))continue;
    let record;try{record=JSON.parse(line);}catch{continue;}
    if(onRecord)onRecord(agent.id,record);
    this.observe(agent.id,record);
   }}catch(error){if(error.code!=='ENOENT')throw Error('A configured session could not be fully archived. Existing history was kept.');}
   finally{lines.close();stream.destroy();}
   if(onEnd)await onEnd(agent.id);
  }
  if(this.pending.size)await this.save();
 }
 batch(){
  const result=[];let bytes=0;
  for(const item of this.pending.values()){
   const size=Buffer.byteLength(JSON.stringify(item));
   if(result.length&&(result.length>=50||bytes+size>2000000))break;
   if(size>2400000)throw Error('An encoded output exceeds the archive request limit. It remains in the local session.');
   result.push(item);bytes+=size;
  }
  return result;
 }
 async upload(batch){
  const controller=new AbortController();let timer,expired=false;
  const timeout=Object.assign(new Error('Output history POST timed out after 20 seconds. The local batch was kept.'),{code:'ARCHIVE_TIMEOUT'});
  const deadline=new Promise((_,reject)=>{timer=setTimeout(()=>{expired=true;controller.abort();reject(timeout);},ARCHIVE_REQUEST_TIMEOUT_MS);});
  // Keep acknowledgement changes outside the raced operation: a late body
  // must never remove pending outputs after this attempt has already timed out.
  const operation=(async()=>{
   const response=await this.request(new URL('/api/completions',this.config.url),{method:'POST',headers:{Authorization:`Bearer ${this.config.bridgeKey}`,'Content-Type':'application/json'},body:JSON.stringify({version:1,completions:batch}),signal:controller.signal});
   if(!response.ok)throw await responseError(response,'Output history POST');
   return response.json();
  })();
  try{return await Promise.race([operation,deadline]);}
  catch(error){
   if(expired)throw timeout;
   if(Number.isInteger(error?.status))throw error;
   throw new Error(`Output history POST ${error instanceof SyntaxError?'returned invalid JSON':'request failed'}. The local batch was kept.`);
  }finally{clearTimeout(timer);}
 }
 async flush(){
  if(this.inflight)return this.inflight;
  if(!this.pending.size||!this.backoff.ready())return;
  this.inflight=(async()=>{
   const batch=this.batch();await this.save();
   const receipt=await this.upload(batch);
   if(receipt?.ok!==true||!Array.isArray(receipt.accepted)||batch.some(item=>!receipt.accepted.includes(item.id)))throw Error('Output history receipt was incomplete. The local batch was kept.');
   for(const item of batch){const digest=fingerprint(item);this.acknowledged[item.id]=digest;if(this.pending.has(item.id)&&fingerprint(this.pending.get(item.id))===digest)this.pending.delete(item.id);}
   await this.save();this.backoff.success();
  })().catch(error=>{this.backoff.fail(error);throw error;}).finally(()=>{this.inflight=null;});
  return this.inflight;
 }
}
