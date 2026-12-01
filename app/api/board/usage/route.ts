import {NextResponse} from 'next/server';
import {bridgeAuthorized} from '../../../../lib/server';
import {storageErrorResponse} from '../../../../lib/storage';
import {mutateBoardState} from '../../../../lib/board-storage';
import {validateUsageReceipt,ingestBoardUsage} from '../../../../lib/board-usage.mjs';
export const runtime='nodejs';
export const dynamic='force-dynamic';
const headers={'Cache-Control':'private, no-store'};
async function body(req:Request){
 if(!/^application\/json(?:\s*;|$)/i.test(req.headers.get('content-type')||''))throw Object.assign(new Error('Use JSON for source-usage receipts.'),{status:415});
 if(Number(req.headers.get('content-length'))>8000)throw Object.assign(new Error('Source-usage receipt is too large.'),{status:413});
 const reader=req.body?.getReader();if(!reader)throw new Error('Body required');let size=0;const chunks:Uint8Array[]=[];
 try{for(;;){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>8000){await reader.cancel();throw Object.assign(new Error('Source-usage receipt is too large.'),{status:413});}chunks.push(value);}}finally{reader.releaseLock();}
 return JSON.parse(Buffer.concat(chunks).toString('utf8'));
}
export async function PUT(req:Request){
 if(!bridgeAuthorized(req))return NextResponse.json({error:'Unauthorized'},{status:401,headers});
 let input;try{input=validateUsageReceipt(await body(req));}catch(error){const status=(error as {status?:number})?.status;return NextResponse.json({error:error instanceof Error&&(error.name==='OfficeStorageError'||status===413||status===415)?error.message:'Enter a valid source-usage receipt.'},{status:status===413||status===415?status:400,headers});}
 try{return NextResponse.json(await mutateBoardState(state=>ingestBoardUsage(state,input)),{headers});}catch(error){return storageErrorResponse(error,'Source-usage publication failed. Existing board data was kept.');}
}
