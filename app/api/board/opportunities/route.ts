import {NextResponse} from 'next/server';
import {authorized,bridgeAuthorized,sameOrigin,botCheckResponse} from '../../../../lib/server';
import {storageErrorResponse} from '../../../../lib/storage';
import {mutateBoardState,readBoardConditional} from '../../../../lib/board-storage';
import {validateOpportunitySnapshot,ingestOpportunities,validateOpportunityTag,updateOpportunityTag,validateOpportunityEdit,updateOpportunity,opportunityView,validateOpportunityHealth,updateOpportunityHealth} from '../../../../lib/board-opportunities.mjs';
export const runtime='nodejs';export const dynamic='force-dynamic';
const headers={'Cache-Control':'private, no-store'};
async function body(req:Request,limit:number){
 if(req.headers.get('content-type')?.split(';')[0].trim()!=='application/json')throw Error('JSON required');
 const reader=req.body?.getReader();if(!reader)throw Error('Body required');const chunks:Uint8Array[]=[];let size=0;
 try{for(;;){const {done,value}=await reader.read();if(done)break;size+=value.length;if(size>limit){await reader.cancel();throw Error('Payload too large');}chunks.push(value);}}finally{reader.releaseLock();}return JSON.parse(Buffer.concat(chunks).toString());
}
export async function GET(req:Request){
 if(!bridgeAuthorized(req))return NextResponse.json({error:'Unauthorized'},{status:401,headers});
 try{const {state}=await readBoardConditional();return NextResponse.json({ok:true,opportunities:state?.opportunities?opportunityView(state.opportunities):null,boardRevision:state?.revision??null},{headers});}catch(e){return storageErrorResponse(e,'Opportunity readback is unavailable.');}
}
export async function PUT(req:Request){
 if(!bridgeAuthorized(req))return NextResponse.json({error:'Unauthorized'},{status:401,headers});
 let input;try{input=validateOpportunitySnapshot(await body(req,512000));}catch{return NextResponse.json({error:'Invalid bounded opportunity snapshot.'},{status:400,headers});}
 try{return NextResponse.json(await mutateBoardState(s=>ingestOpportunities(s,input)),{headers});}catch(e){return storageErrorResponse(e,'Snapshot publication failed; existing data was kept.');}
}
export async function POST(req:Request){
 if(!bridgeAuthorized(req))return NextResponse.json({error:'Unauthorized'},{status:401,headers});
 let input;try{input=validateOpportunityHealth(await body(req,8192));}catch{return NextResponse.json({error:'Invalid source health update.'},{status:400,headers});}
 try{return NextResponse.json(await mutateBoardState(s=>updateOpportunityHealth(s,input)),{headers});}catch(e){return storageErrorResponse(e,'Source health could not be saved; existing opportunities were kept.');}
}
export async function PATCH(req:Request){
 if(!authorized(req)||!sameOrigin(req))return NextResponse.json({error:'Unauthorized'},{status:401,headers});const denied=await botCheckResponse();if(denied)return denied;
 let input;try{const raw=await body(req,16384);input=raw?.op===undefined?validateOpportunityTag(raw):validateOpportunityEdit(raw);}catch{return NextResponse.json({error:'Invalid opportunity change.'},{status:400,headers});}
 try{return NextResponse.json(await mutateBoardState(s=>'op' in input?updateOpportunity(s,input):updateOpportunityTag(s,input)),{headers});}catch(e){return storageErrorResponse(e,'Opportunity could not be saved. Refresh before retrying.');}
}
