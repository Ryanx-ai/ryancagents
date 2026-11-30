import {get,put,del,BlobPreconditionFailedError} from '@vercel/blob';
import {NextResponse} from 'next/server';
import {OFFICE_STATE_PATH,checkedState,requireStrongETag,atomicOfficeUpdate,queueOfficeMessage,saveOfficeReceipt,acknowledgeKnownCompletion,acknowledgeSelectedReviews,mergeOfficeCompletions,officeHistoryExpiry} from './office-store.mjs';
import {attachmentPath,pruneImageAttachments} from './image-attachments.mjs';
export async function readJSON(name:string) {const blob=await get(name,{access:'private',useCache:false});if(!blob||blob.statusCode!==200)return null;return new Response(blob.stream).json();}
export async function writeJSON(name:string,value:unknown,overwrite=true) {return put(name,JSON.stringify(value),{access:'private',addRandomSuffix:false,allowOverwrite:overwrite,contentType:'application/json',cacheControlMaxAge:60});}
const adapter={
 // Brotli/gzip responses have weak ETags that Blob correctly rejects for CAS.
 // Mutation reads require the strong validator for the exact stored bytes.
 async read(){const blob=await get(OFFICE_STATE_PATH,{access:'private',useCache:false,headers:{'Accept-Encoding':'identity'}});if(!blob||blob.statusCode!==200)return null;return {value:await new Response(blob.stream).json(),etag:requireStrongETag(blob.blob.etag)};},
 async write(state:unknown,etag:string){await put(OFFICE_STATE_PATH,JSON.stringify(state),{access:'private',addRandomSuffix:false,allowOverwrite:true,ifMatch:etag,contentType:'application/json',cacheControlMaxAge:60});},
 isConflict(error:unknown){return error instanceof BlobPreconditionFailedError;},
};
export async function getOfficeState(){return checkedState((await adapter.read())?.value);}
export async function readOfficeStateConditional(ifNoneMatch?:string){
 const day=new Date().toISOString().slice(0,10),match=/^"history\.([^.]*)\.(\d{4}-\d{2}-\d{2})"$/.exec(ifNoneMatch||'');
 const validator=match?.[2]===day?Buffer.from(match[1],'base64url').toString('utf8'):undefined;
 let blob=await get(OFFICE_STATE_PATH,{access:'private',useCache:false,...(validator?{ifNoneMatch:validator}:{})});
 if(!blob){checkedState(null);throw new Error('Unreachable');}
 const representation=(etag:string)=>`"history.${Buffer.from(etag).toString('base64url')}.${day}"`;
 if(blob.statusCode===304)return {notModified:true,etag:representation(blob.blob.etag),state:null};
 let state=checkedState(await new Response(blob.stream).json());const expiry=officeHistoryExpiry(state);
 const imageExpiry=pruneImageAttachments(structuredClone(state));
 if(expiry.outputIds.size||expiry.messageIds.size||imageExpiry||Object.values(state.imageAttachmentDeletes||{}).some((record:any)=>!record.deleteAfter||Date.parse(record.deleteAfter)<=Date.now())){
  await mutateOfficeState(()=>({changed:false,value:null}));
  blob=await get(OFFICE_STATE_PATH,{access:'private',useCache:false});if(!blob||blob.statusCode!==200)throw new Error('History refresh unavailable');
  state=checkedState(await new Response(blob.stream).json());
 }
 return {notModified:false,etag:representation(blob.blob.etag),state};
}
export async function mutateOfficeState(mutate:(state:any)=>{value?:any;changed?:boolean}){
 let cleanup:Record<string,any>={};
 const wrapped={...adapter,async read(){const value=await adapter.read();cleanup=value?.value?.imageAttachmentDeletes||{};return value;},async write(state:any,etag:string){await adapter.write(state,etag);cleanup=state.imageAttachmentDeletes||{};}};
 const result=await atomicOfficeUpdate(wrapped,mutate),entries=Object.entries(cleanup).filter(([,record])=>!record.deleteAfter||Date.parse(record.deleteAfter)<=Date.now()).slice(0,8);
 // The private deletion outbox commits with task expiry/removal. Blob deletion
 // is retryable; its failure never rolls back or falsely fails the user action.
 if(entries.length)try{
  await del(entries.map(([,record])=>attachmentPath(record.attachment)));
  await atomicOfficeUpdate(adapter,(state:any)=>{let changed=false;for(const [key,record] of entries)if(state.imageAttachmentDeletes?.[key]&&JSON.stringify(state.imageAttachmentDeletes[key])===JSON.stringify(record)){delete state.imageAttachmentDeletes[key];changed=true;}return {changed};});
 }catch{console.error('Private image cleanup deferred; deletion records retained.');}
 return result;
}
export async function enqueueOfficeMessage(message:any,requireManagerParent=false,bridgeReady=true){return mutateOfficeState(state=>queueOfficeMessage(state,message,requireManagerParent,bridgeReady));}
export async function recordOfficeReceipt(id:string,receipt:any){return mutateOfficeState(state=>saveOfficeReceipt(state,id,receipt));}
export async function acknowledgeOfficeReview(key:string,snapshot?:any){return mutateOfficeState(state=>acknowledgeKnownCompletion(state,key,snapshot));}
export async function acknowledgeOfficeReviews(input:any){return mutateOfficeState(state=>acknowledgeSelectedReviews(state,input));}
export async function archiveOfficeCompletions(records:any[]){return mutateOfficeState(state=>mergeOfficeCompletions(state,records));}
export function storageErrorResponse(error:unknown,fallback='Office storage unavailable. Retrying shortly.'){
 const e=error as {name?:string;code?:string;message?:string;status?:number;retryAfter?:number};
 const known=e?.name==='OfficeStorageError';
 const paused=e?.name==='BlobStoreSuspendedError'||/quota|usage limit|store.+suspend/i.test(e?.message||'');
 const code=known?e.code:paused?'STORAGE_LIMIT':'STORAGE_UNAVAILABLE';
 const message=known?e.message:paused?'Office storage is paused or has reached its usage limit. Check Vercel storage usage.':fallback;
 const status=known?e.status:503;
 return NextResponse.json({error:message,code},{status:status||503,headers:{'Cache-Control':'private, no-store',...((status||503)>=500?{'Retry-After':String(Math.max(5,Math.min(3600,e?.retryAfter||30)))}:{})}});
}
