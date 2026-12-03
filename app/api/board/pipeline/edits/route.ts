import {NextResponse} from 'next/server';
import {authorized,bridgeAuthorized,sameOrigin,botCheckResponse} from '../../../../../lib/server';
import {getOfficeState,mutateOfficeState,storageErrorResponse} from '../../../../../lib/storage';
import {readBoardConditional} from '../../../../../lib/board-storage';
import {pipelineEditViews,validatePipelineEditInput,queuePipelineEdit,validatePipelineEditReceipt,savePipelineEditReceipt} from '../../../../../lib/pipeline-edits.mjs';

export const runtime='nodejs';
export const dynamic='force-dynamic';
const headers={'Cache-Control':'private, no-store'};
async function body(req:Request){
 if(!/^application\/json(?:\s*;|$)/i.test(req.headers.get('content-type')||''))throw Object.assign(Error('JSON required'),{status:415});
 if(Number(req.headers.get('content-length'))>8192)throw Object.assign(Error('Payload too large'),{status:413});
 const reader=req.body?.getReader();if(!reader)throw Error('Body required');const chunks:Uint8Array[]=[];let size=0;
 try{for(;;){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>8192){await reader.cancel();throw Object.assign(Error('Payload too large'),{status:413});}chunks.push(value);}}finally{reader.releaseLock();}
 return JSON.parse(Buffer.concat(chunks).toString('utf8'));
}
function invalid(error:unknown){const e=error as {name?:string;status?:number};if(e?.name==='OfficeStorageError')return storageErrorResponse(error);return NextResponse.json({error:'Invalid bounded Pipeline change. Existing requests were kept.'},{status:e?.status===413||e?.status===415?e.status:400,headers});}
export async function GET(req:Request){
 const bridge=bridgeAuthorized(req);if(!bridge&&!await authorized(req))return NextResponse.json({error:'Unauthorized'},{status:401,headers});
 try{
  const state=await getOfficeState(),edits=pipelineEditViews(state),id=new URL(req.url).searchParams.get('requestId');
  if(id){const edit=edits.find(item=>item.requestId===id);if(!edit)return NextResponse.json({error:'Request not found'},{status:404,headers});return NextResponse.json({ok:true,edit,...(bridge?{operation:state.pipelineEdits[id]}:{})},{headers});}
  return NextResponse.json({ok:true,pipelineEdits:edits},{headers});
 }catch(error){return storageErrorResponse(error,'Pipeline requests are unavailable. Existing requests were kept.');}
}
export async function POST(req:Request){
 if(!await authorized(req)||!sameOrigin(req))return NextResponse.json({error:'Unauthorized'},{status:401,headers});
 const denied=await botCheckResponse();if(denied)return denied;
 let input;try{input=validatePipelineEditInput(await body(req));}catch(error){return invalid(error);}
 try{const {state:board}=await readBoardConditional();const result=await mutateOfficeState(state=>queuePipelineEdit(state,input,board?.pipeline));return NextResponse.json(result,{status:result.created?201:200,headers});}catch(error){return storageErrorResponse(error,'The source request could not be saved. Retry with the same request ID.');}
}
export async function PATCH(req:Request){
 if(!bridgeAuthorized(req))return NextResponse.json({error:'Unauthorized'},{status:401,headers});
 let input;try{input=validatePipelineEditReceipt(await body(req));}catch(error){return invalid(error);}
 try{const {state:board}=await readBoardConditional();return NextResponse.json(await mutateOfficeState(state=>savePipelineEditReceipt(state,input,board?.pipeline)),{headers});}catch(error){return storageErrorResponse(error,'Source confirmation could not be saved. The request is retained.');}
}
