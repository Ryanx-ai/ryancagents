import {NextResponse} from 'next/server';
import {bridgeAuthorized} from '../../../../lib/server';
import {storageErrorResponse} from '../../../../lib/storage';
import {mutateBoardState} from '../../../../lib/board-storage';
import {DAILY_TASK_BYTES,validateDailyTasks,ingestDailyTasks} from '../../../../lib/board-tasks.mjs';

export const runtime='nodejs';
export const dynamic='force-dynamic';
const headers={'Cache-Control':'private, no-store'};
async function body(req:Request){
 if(!/^application\/json(?:\s*;|$)/i.test(req.headers.get('content-type')||''))throw Object.assign(new Error('Use JSON for daily tasks.'),{status:415});
 if(Number(req.headers.get('content-length'))>DAILY_TASK_BYTES)throw Object.assign(new Error('Daily-task snapshot is too large.'),{status:413});
 const reader=req.body?.getReader();if(!reader)throw new Error('Body required');const chunks:Uint8Array[]=[];let size=0;
 try{for(;;){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>DAILY_TASK_BYTES){await reader.cancel();throw Object.assign(new Error('Daily-task snapshot is too large.'),{status:413});}chunks.push(value);}}finally{reader.releaseLock();}
 return JSON.parse(Buffer.concat(chunks).toString('utf8'));
}
export async function PUT(req:Request){
 if(!bridgeAuthorized(req))return NextResponse.json({error:'Unauthorized'},{status:401,headers});
 let input;try{input=validateDailyTasks(await body(req));}catch(error){const e=error as {status?:number};return NextResponse.json({error:error instanceof Error&&(error.name==='OfficeStorageError'||e.status===413||e.status===415)?error.message:'Enter a valid daily-task snapshot.'},{status:e.status===413||e.status===415?e.status:400,headers});}
 try{return NextResponse.json(await mutateBoardState(state=>ingestDailyTasks(state,input)),{headers});}
 catch(error){return storageErrorResponse(error,'Daily-task publication failed. Existing notes were kept.');}
}
