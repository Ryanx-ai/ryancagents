import {NextResponse} from 'next/server';
import {authorized,sameOrigin,botCheckResponse} from '../../../lib/server';
import {storageErrorResponse} from '../../../lib/storage';
import {readRemindersConditional,mutateReminderState} from '../../../lib/reminder-storage';
import {validateReminderCreate,validateReminderUpdate,createReminder,updateReminder,reminderView} from '../../../lib/reminders.mjs';

export const runtime='nodejs';
export const dynamic='force-dynamic';
const headers={'Cache-Control':'private, no-store'};
async function browserWrite(req:Request){
 if(!authorized(req)||!sameOrigin(req))return NextResponse.json({error:'Unauthorized'},{status:401,headers});
 return botCheckResponse();
}
async function body(req:Request){
 if(!/^application\/json(?:\s*;|$)/i.test(req.headers.get('content-type')||''))throw Object.assign(new Error('Use JSON for reminder requests.'),{status:415});
 const reader=req.body?.getReader();if(!reader)throw new Error('Body required');let size=0;const chunks:Uint8Array[]=[];
 try{for(;;){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>8000){await reader.cancel();throw Object.assign(new Error('Reminder request is too large.'),{status:413});}chunks.push(value);}}finally{reader.releaseLock();}
 return JSON.parse(Buffer.concat(chunks).toString('utf8'));
}
function invalid(error:unknown){const status=(error as {status?:number})?.status;return NextResponse.json({error:error instanceof Error&&(error.name==='OfficeStorageError'||status===413||status===415)?error.message:'Enter valid reminder JSON within the size limit.'},{status:status===413||status===415?status:400,headers});}
function failure(error:unknown){
 const e=error as {current?:unknown;status?:number;message?:string;code?:string};
 if(e.status===409&&e.current)return NextResponse.json({error:e.message,code:e.code,current:e.current},{status:409,headers});
 return storageErrorResponse(error,'Reminders could not be saved or loaded. Your existing reminders are kept. Try again shortly.');
}
export async function GET(req:Request){
 if(!authorized(req))return NextResponse.json({error:'Unauthorized'},{status:401,headers});
 try{const now=Date.now(),result=await readRemindersConditional(req.headers.get('if-none-match')||undefined,now),responseHeaders={...headers,ETag:result.etag};
  if(result.notModified)return new NextResponse(null,{status:304,headers:responseHeaders});
  return NextResponse.json(reminderView(result.state!,now),{headers:responseHeaders});
 }catch(error){return failure(error);}
}
export async function POST(req:Request){
 const denied=await browserWrite(req);if(denied)return denied;
 let input;try{input=validateReminderCreate(await body(req));}catch(error){return invalid(error);}
 try{const result=await mutateReminderState(state=>createReminder(state,input));return NextResponse.json(result,{status:result.created?201:200,headers});}catch(error){return failure(error);}
}
export async function PATCH(req:Request){
 const denied=await browserWrite(req);if(denied)return denied;
 let input;try{input=validateReminderUpdate(await body(req));}catch(error){return invalid(error);}
 try{return NextResponse.json(await mutateReminderState(state=>updateReminder(state,input)),{headers});}catch(error){return failure(error);}
}
