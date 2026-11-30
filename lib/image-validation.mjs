import {createHash} from 'node:crypto';
import {IMAGE_ATTACHMENT_LIMITS,IMAGE_MIME_TYPES,ImageAttachmentError,attachmentIdentity,validateImageAttachment} from './image-attachments.mjs';
export function imageSignature(bytes){
 if(bytes.length>=24&&bytes.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10]))&&bytes.toString('ascii',12,16)==='IHDR')return 'image/png';
 if(bytes.length>=4&&bytes[0]===255&&bytes[1]===216&&bytes[2]===255)return 'image/jpeg';
 if(bytes.length>=16&&bytes.toString('ascii',0,4)==='RIFF'&&bytes.toString('ascii',8,12)==='WEBP')return 'image/webp';
 return null;
}
export function verifyImageBytes(bytes,value){
 const item=validateImageAttachment(value);
 if(!Buffer.isBuffer(bytes)||bytes.length!==item.size||imageSignature(bytes)!==item.contentType||createHash('sha256').update(bytes).digest('hex')!==item.sha256)throw new ImageAttachmentError('ATTACHMENT_INTEGRITY','Image verification failed. Choose the image again.',409);
 return item;
}
function animatedImage(bytes,contentType){
 if(contentType==='image/png'){
  for(let offset=8;offset+12<=bytes.length;){const length=bytes.readUInt32BE(offset);if(length>bytes.length-offset-12)break;if(bytes.toString('ascii',offset+4,offset+8)==='acTL')return true;offset+=length+12;}
 }
 if(contentType==='image/webp'&&bytes.toString('ascii',12,16)==='VP8X'&&bytes.length>20&&(bytes[20]&2))return true;
 return false;
}
export async function inspectImageBytes(bytes,contentType,messageId,id){
 attachmentIdentity(messageId,id);
 if(!Buffer.isBuffer(bytes)||!bytes.length||bytes.length>IMAGE_ATTACHMENT_LIMITS.bytes)throw new ImageAttachmentError('ATTACHMENT_SIZE','Each image must be 3 MiB or smaller.',413);
 if(!IMAGE_MIME_TYPES.includes(contentType)||imageSignature(bytes)!==contentType)throw new ImageAttachmentError('ATTACHMENT_TYPE','Use a PNG, JPEG or WebP image with the correct file type.');
 if(animatedImage(bytes,contentType))throw new ImageAttachmentError('ATTACHMENT_ANIMATION','Use a still PNG, JPEG or WebP image. Animated images are not supported.');
 // Only the server uses the decoder. The installed Mac bridge verifies the
 // already-validated bytes by exact signature, size and SHA-256, without sharp.
 const {default:sharp}=await import('sharp');let metadata;
 try{
  const image=sharp(bytes,{failOn:'warning',limitInputPixels:IMAGE_ATTACHMENT_LIMITS.pixels,animated:false}).timeout({seconds:5});metadata=await image.metadata();
  if(!metadata.width||!metadata.height||metadata.width>IMAGE_ATTACHMENT_LIMITS.edge||metadata.height>IMAGE_ATTACHMENT_LIMITS.edge||metadata.width*metadata.height>IMAGE_ATTACHMENT_LIMITS.pixels||(metadata.pages||1)!==1||metadata.format!=={'image/png':'png','image/jpeg':'jpeg','image/webp':'webp'}[contentType])throw Error();
  await image.stats();
 }catch{throw new ImageAttachmentError('ATTACHMENT_DECODE','This image cannot be read safely. Use a still PNG, JPEG or WebP up to 20 megapixels.');}
 return validateImageAttachment({id,messageId,sha256:createHash('sha256').update(bytes).digest('hex'),contentType,size:bytes.length,width:metadata.width,height:metadata.height});
}
export async function readBoundedImage(stream,length){
 if(length!==null&&length!==undefined&&(!/^\d+$/.test(String(length))||Number(length)>IMAGE_ATTACHMENT_LIMITS.bytes))throw new ImageAttachmentError('ATTACHMENT_SIZE','Each image must be 3 MiB or smaller.',413);
 if(!stream)throw new ImageAttachmentError('ATTACHMENT_INPUT','Choose an image.');
 const reader=stream.getReader(),chunks=[];let count=0,timer;
 const deadline=new Promise((_,reject)=>{timer=setTimeout(()=>{void reader.cancel().catch(()=>{});reject(new ImageAttachmentError('ATTACHMENT_TIMEOUT','Image transfer timed out. Try again.',408));},20000);});
 try{return await Promise.race([(async()=>{for(;;){const {done,value}=await reader.read();if(done)break;count+=value.byteLength;if(count>IMAGE_ATTACHMENT_LIMITS.bytes){void reader.cancel().catch(()=>{});throw new ImageAttachmentError('ATTACHMENT_SIZE','Each image must be 3 MiB or smaller.',413);}chunks.push(Buffer.from(value));}return Buffer.concat(chunks,count);})(),deadline]);}
 finally{clearTimeout(timer);}
}
