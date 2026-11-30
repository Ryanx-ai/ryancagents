import {NextResponse} from 'next/server';
import {authorized,sameOrigin,botCheckResponse} from '../../../lib/server';
import {readJSON,readOfficeStateConditional,acknowledgeOfficeReview,acknowledgeOfficeReviews,storageErrorResponse} from '../../../lib/storage';
import {completionKey,reviewWatermarks} from '../../../lib/completions.mjs';
const headers={'Cache-Control':'private, no-store'};
export const dynamic='force-dynamic';
export async function GET(req:Request){
 if(!await authorized(req))return NextResponse.json({error:'Unauthorized'},{status:401,headers});
 try{
  const result=await readOfficeStateConditional(req.headers.get('if-none-match')||undefined);
  const responseHeaders={...headers,ETag:result.etag};
  if(result.notModified)return new NextResponse(null,{status:304,headers:responseHeaders});
  const {completed}=result.state;const reviewed=reviewWatermarks({},completed);
  return NextResponse.json(new URL(req.url).searchParams.get('details')==='1'?{reviewed,completed}:reviewed,{headers:responseHeaders});
 }catch(error){return storageErrorResponse(error,'Reviews unavailable. Retrying shortly.');}
}
export async function POST(req:Request){
 if(!await authorized(req)||!sameOrigin(req))return NextResponse.json({error:'Unauthorized'},{status:401,headers});
 const denied=await botCheckResponse();if(denied)return denied;
 let data;try{const raw=await req.text();if(Buffer.byteLength(raw)>512*1024)return NextResponse.json({error:'Review selection is too large.'},{status:413,headers});data=JSON.parse(raw);}catch{return NextResponse.json({error:'Invalid review'},{status:400,headers});}
 if(data?.action!==undefined){
  try{return NextResponse.json(await acknowledgeOfficeReviews(data),{headers});}
  catch(error){return storageErrorResponse(error,'Could not save the selected reviews. Retry the same selection.');}
 }
 const key=typeof data?.completedAt==='string'?completionKey(data.agentId,data.completedAt):null;
 if(!key)return NextResponse.json({error:'Invalid review'},{status:400,headers});
 try{
  try{return NextResponse.json(await acknowledgeOfficeReview(key),{headers});}
  catch(error){
   if((error as {code?:string})?.code!=='COMPLETION_NOT_FOUND')throw error;
   // Compatibility for a completion observed just before the archive arrives.
   // Durable reviews need only the state CAS, never an extra snapshot read.
   const snapshot=await readJSON('office/snapshot.json');
   return NextResponse.json(await acknowledgeOfficeReview(key,snapshot),{headers});
  }
 }catch(error){return storageErrorResponse(error,'Could not save review. Try again shortly.');}
}
