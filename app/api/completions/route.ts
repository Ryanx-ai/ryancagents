import {NextResponse} from 'next/server';
import {bridgeAuthorized} from '../../../lib/server';
import {archiveOfficeCompletions,storageErrorResponse} from '../../../lib/storage';
import {validateCompletion} from '../../../lib/completions.mjs';
const headers={'Cache-Control':'private, no-store'};
export const runtime='nodejs';
export async function POST(req:Request){
 if(!bridgeAuthorized(req))return NextResponse.json({error:'Unauthorized'},{status:401,headers});
 const raw=await req.text();if(Buffer.byteLength(raw)>2500000)return NextResponse.json({error:'Output batch is too large.'},{status:413,headers});
 let records;
 try{
  const value=JSON.parse(raw);
  if(!value||value.version!==1||Object.keys(value).some(key=>!['version','completions'].includes(key))||!Array.isArray(value.completions)||!value.completions.length||value.completions.length>100)throw Error();
  records=value.completions.map((item:unknown)=>validateCompletion(item));
 }catch(error){const large=(error as {code?:string})?.code==='COMPLETION_CAPACITY';return NextResponse.json({error:large?'An output exceeds the archive size limit; its original Codex result was kept.':'Invalid output batch.',code:large?'COMPLETION_CAPACITY':'COMPLETION_INPUT'},{status:large?413:400,headers});}
 try{return NextResponse.json(await archiveOfficeCompletions(records),{headers});}
 catch(error){return storageErrorResponse(error,'Output history could not be saved. The Mac will retry.');}
}
