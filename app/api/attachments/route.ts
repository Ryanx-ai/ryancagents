import {NextResponse} from 'next/server';
import {authorized,bridgeAuthorized,sameOrigin,botCheckResponse} from '../../../lib/server';
import {storageErrorResponse} from '../../../lib/storage';
import {attachmentIdentity,ImageAttachmentError} from '../../../lib/image-attachments.mjs';
import {inspectImageBytes,readBoundedImage} from '../../../lib/image-validation.mjs';
import {storeImageAttachment,getImageAttachment,deleteUnsentImageAttachment} from '../../../lib/image-storage';
const headers={'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'};
export const dynamic='force-dynamic';
export const runtime='nodejs';
export const maxDuration=60;
export async function POST(req:Request){
 if(!await authorized(req)||!sameOrigin(req))return NextResponse.json({error:'Unauthorized'},{status:401,headers});
 const denied=await botCheckResponse();if(denied)return denied;
 try{
  const messageId=req.headers.get('x-message-id')||'',id=req.headers.get('x-attachment-id')||'';attachmentIdentity(messageId,id);
  if(!messageId.startsWith(new Date().toISOString().slice(0,10).replaceAll('-','')+'-'))throw new ImageAttachmentError('ATTACHMENT_DATE','Refresh and choose the image again.');
  const bytes=await readBoundedImage(req.body,req.headers.get('content-length'));
  const attachment=await inspectImageBytes(bytes,req.headers.get('content-type')||'',messageId,id);
  return NextResponse.json(await storeImageAttachment(bytes,attachment),{status:201,headers});
 }catch(error){return storageErrorResponse(error,'Image upload unavailable. Retry with the same image.');}
}
export async function GET(req:Request){
 if(!bridgeAuthorized(req)&&!await authorized(req))return NextResponse.json({error:'Unauthorized'},{status:401,headers});
 try{
  const query=new URL(req.url).searchParams,{attachment,bytes}=await getImageAttachment(query.get('messageId')||'',query.get('id')||'');
  return new NextResponse(new Uint8Array(bytes),{headers:{...headers,'Content-Type':attachment.contentType,'Content-Length':String(attachment.size),'Content-Disposition':`inline; filename="image.${attachment.contentType==='image/jpeg'?'jpg':attachment.contentType.split('/')[1]}"`}});
 }catch(error){return storageErrorResponse(error,'Image unavailable. Try again shortly.');}
}
export async function DELETE(req:Request){
 if(!await authorized(req)||!sameOrigin(req))return NextResponse.json({error:'Unauthorized'},{status:401,headers});
 const denied=await botCheckResponse();if(denied)return denied;
 try{const query=new URL(req.url).searchParams;return NextResponse.json(await deleteUnsentImageAttachment(query.get('messageId')||'',query.get('id')||''),{headers});}
 catch(error){return storageErrorResponse(error,'Could not remove the image. Try again shortly.');}
}
