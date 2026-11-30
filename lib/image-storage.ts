import {get,put} from '@vercel/blob';
import {getOfficeState,mutateOfficeState} from './storage';
import {attachmentIdentity,attachmentPath,reserveImageAttachment,finishImageAttachment,removeStagedImageAttachment,ImageAttachmentError,IMAGE_ATTACHMENT_LIMITS,type ImageAttachment} from './image-attachments.mjs';
import {verifyImageBytes,readBoundedImage} from './image-validation.mjs';

export async function storeImageAttachment(bytes:Buffer,attachment:ImageAttachment){
 const reservation=await mutateOfficeState(state=>reserveImageAttachment(state,attachment));
 if(reservation.ready)return {attachment:reservation.attachment as ImageAttachment};
 const pathname=attachmentPath(attachment);
 try{await put(pathname,bytes,{access:'private',addRandomSuffix:false,allowOverwrite:false,contentType:attachment.contentType,cacheControlMaxAge:60,abortSignal:AbortSignal.timeout(20000)});}
 catch(error){
  // A prior identical upload can have committed despite a lost HTTP response.
  // It is reusable only after checking the exact private bytes, never by URL.
  const existing=await get(pathname,{access:'private',useCache:false});
  if(!existing||existing.statusCode!==200)throw error;
  verifyImageBytes(await readBoundedImage(existing.stream,attachment.size),attachment);
 }
 return mutateOfficeState(state=>finishImageAttachment(state,attachment));
}
export async function getImageAttachment(messageId:string,id:string){
 const key=attachmentIdentity(messageId,id),state=await getOfficeState(),record=state.imageAttachments?.[key];
 if(!record?.ready)throw new ImageAttachmentError('ATTACHMENT_NOT_FOUND','Image unavailable.',404);
 if(!state.messages.some((message:{id:string;attachments?:ImageAttachment[]})=>message.id===messageId&&message.attachments?.some(item=>item.id===id))&&Date.now()-Date.parse(record.createdAt)>IMAGE_ATTACHMENT_LIMITS.stagedLifetime)throw new ImageAttachmentError('ATTACHMENT_EXPIRED','This unsent image has expired. Choose it again.',410);
 const blob=await get(attachmentPath(record.attachment),{access:'private'});
 if(!blob||blob.statusCode!==200)throw new ImageAttachmentError('ATTACHMENT_NOT_FOUND','Image unavailable.',404);
 const bytes=await readBoundedImage(blob.stream,record.attachment.size);verifyImageBytes(bytes,record.attachment);
 return {attachment:record.attachment as ImageAttachment,bytes};
}
export function deleteUnsentImageAttachment(messageId:string,id:string){return mutateOfficeState(state=>removeStagedImageAttachment(state,messageId,id));}
