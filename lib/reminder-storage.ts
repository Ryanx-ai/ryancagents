import {get,put,BlobPreconditionFailedError} from '@vercel/blob';
import {requireStrongETag} from './office-store.mjs';
import {REMINDERS_PATH,newReminderState,checkedReminderState,atomicReminderUpdate,type ReminderState,type ReminderMutation} from './reminders.mjs';

type Stored={value:ReminderState;etag:string};
const globals=globalThis as typeof globalThis&{__ryanRemindersDev?:Stored};
const developmentStore=()=>process.env.NODE_ENV==='development'&&process.env.OFFICE_REMINDERS_DEV_STORE==='1';
const adapter={
 async read():Promise<Stored|null>{
  if(developmentStore())return globals.__ryanRemindersDev?structuredClone(globals.__ryanRemindersDev):null;
  const blob=await get(REMINDERS_PATH,{access:'private',useCache:false,headers:{'Accept-Encoding':'identity'}});
  if(!blob)return null;if(blob.statusCode!==200)throw new Error('Reminder storage read failed');
  return {value:checkedReminderState(await new Response(blob.stream).json()),etag:requireStrongETag(blob.blob.etag)};
 },
 async write(value:ReminderState,etag:string|null){
  if(developmentStore()){
   if((globals.__ryanRemindersDev?.etag??null)!==etag)throw new BlobPreconditionFailedError();
   globals.__ryanRemindersDev={value:structuredClone(value),etag:`"dev-${value.revision}"`};return;
  }
  await put(REMINDERS_PATH,JSON.stringify(value),{access:'private',addRandomSuffix:false,contentType:'application/json',cacheControlMaxAge:60,...(etag?{allowOverwrite:true,ifMatch:etag}:{allowOverwrite:false})});
 },
 isConflict(error:unknown){return error instanceof BlobPreconditionFailedError;},
};
export function mutateReminderState(mutate:(state:ReminderState)=>ReminderMutation){return atomicReminderUpdate(adapter,mutate);}
// A daily representation boundary lets finished history age out without writes.
// Due status is derived by the client clock and is not frozen into a 304 body.
export async function readRemindersConditional(ifNoneMatch?:string,now=Date.now()){
 const day=new Date(now).toISOString().slice(0,10),representation=(etag:string)=>`"reminders.${Buffer.from(etag).toString('base64url')}.${day}"`;
 const match=typeof ifNoneMatch==='string'&&ifNoneMatch.length<=512?/^"reminders\.([A-Za-z0-9_-]+)\.(\d{4}-\d{2}-\d{2})"$/.exec(ifNoneMatch):null;
 const validator=match?.[2]===day?Buffer.from(match[1],'base64url').toString():undefined;
 if(developmentStore()){const current=await adapter.read(),etag=representation(current?.etag||'missing');return {notModified:ifNoneMatch===etag,etag,state:current?.value??newReminderState()};}
 const blob=await get(REMINDERS_PATH,{access:'private',useCache:false,...(validator&&validator!=='missing'?{ifNoneMatch:validator}:{})});
 const etag=representation(blob?.blob.etag||'missing');
 if(blob?.statusCode===304||ifNoneMatch===etag)return {notModified:true,etag,state:null};
 return {notModified:false,etag,state:blob?checkedReminderState(await new Response(blob.stream).json()):newReminderState()};
}
