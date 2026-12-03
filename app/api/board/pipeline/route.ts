import {NextResponse} from 'next/server';
import {bridgeAuthorized,authorized,sameOrigin,botCheckResponse} from '../../../../lib/server';
import {storageErrorResponse} from '../../../../lib/storage';
import {mutateBoardState,readBoardConditional} from '../../../../lib/board-storage';
import {PIPELINE_BYTES,validatePipelineSnapshot,validatePipelineFailure,ingestPipeline,reportPipelineFailure,pipelineView,validatePipelineVisibility,updatePipelineVisibility} from '../../../../lib/pipeline.mjs';

export const runtime='nodejs';
export const dynamic='force-dynamic';
const headers={'Cache-Control':'private, no-store'};
async function body(req:Request,limit:number){
 if(!/^application\/json(?:\s*;|$)/i.test(req.headers.get('content-type')||''))throw Object.assign(Error('JSON required'),{status:415});
 if(Number(req.headers.get('content-length'))>limit)throw Object.assign(Error('Payload too large'),{status:413});
 const reader=req.body?.getReader();if(!reader)throw Error('Body required');const chunks:Uint8Array[]=[];let size=0;
 try{for(;;){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>limit){await reader.cancel();throw Object.assign(Error('Payload too large'),{status:413});}chunks.push(value);}}finally{reader.releaseLock();}
 return JSON.parse(Buffer.concat(chunks).toString('utf8'));
}
function inputError(error:unknown){const status=(error as {status?:number})?.status;return NextResponse.json({error:'Invalid bounded Pipeline input. Existing records were kept.'},{status:status===413||status===415?status:400,headers});}
export async function GET(req:Request){
 if(!bridgeAuthorized(req))return NextResponse.json({error:'Unauthorized'},{status:401,headers});
 try{const {state}=await readBoardConditional();return NextResponse.json({ok:true,pipeline:state?.pipeline?pipelineView(state.pipeline):null,boardRevision:state?.revision??null},{headers});}catch(error){return storageErrorResponse(error,'Pipeline readback is unavailable.');}
}
export async function PUT(req:Request){
 if(!bridgeAuthorized(req))return NextResponse.json({error:'Unauthorized'},{status:401,headers});
 let input;try{input=validatePipelineSnapshot(await body(req,PIPELINE_BYTES));}catch(error){return inputError(error);}
 try{return NextResponse.json(await mutateBoardState(state=>ingestPipeline(state,input)),{headers});}catch(error){return storageErrorResponse(error,'Pipeline publication failed; existing records were kept.');}
}
export async function POST(req:Request){
 if(!bridgeAuthorized(req))return NextResponse.json({error:'Unauthorized'},{status:401,headers});
 let input;try{input=validatePipelineFailure(await body(req,2048));}catch(error){return inputError(error);}
 try{return NextResponse.json(await mutateBoardState(state=>reportPipelineFailure(state,input)),{headers});}catch(error){return storageErrorResponse(error,'Pipeline refresh failure could not be recorded; existing records were kept.');}
}

export async function PATCH(req:Request){
 if(!authorized(req)||!sameOrigin(req))return NextResponse.json({error:'Unauthorized'},{status:401,headers});
 const denied=await botCheckResponse();if(denied)return denied;
 let input;try{input=validatePipelineVisibility(await body(req,1024));}catch(error){return inputError(error);}
 try{return NextResponse.json(await mutateBoardState(state=>updatePipelineVisibility(state,input)),{headers});}catch(error){return storageErrorResponse(error,'Pipeline visibility could not be saved. Refresh before retrying.');}
}
