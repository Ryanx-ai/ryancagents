// Browser-safe descriptors. Image bytes and local paths never enter office JSON.
export const IMAGE_ATTACHMENT_LIMITS=Object.freeze({count:4,bytes:3*1024*1024,pixels:20000000,edge:12000,staged:32,stagedLifetime:86400000});
export const IMAGE_MIME_TYPES=Object.freeze(['image/png','image/jpeg','image/webp']);
export const IMAGE_BRIDGE_CAPABILITY='image-attachments-v1';
export function imageBridgeReady(snapshot,now=Date.now()){const at=Date.parse(snapshot?.observedAt);return snapshot?.capabilities?.imageAttachments===1&&Number.isFinite(at)&&now-at>=-60000&&now-at<=150000;}
export function attachmentDeliveryAllowed(message,capability){return !message.attachments?.length||capability===IMAGE_BRIDGE_CAPABILITY;}
const messagePattern=/^\d{8}-[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/;
const idPattern=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/;
export class ImageAttachmentError extends Error {
 constructor(code,message,status=400){super(message);this.name='OfficeStorageError';this.code=code;this.status=status;}
}
const invalid=()=>{throw new ImageAttachmentError('ATTACHMENT_INPUT','Choose valid PNG, JPEG or WebP images.');};
export function attachmentIdentity(messageId,id){if(typeof messageId!=='string'||!messagePattern.test(messageId)||typeof id!=='string'||!idPattern.test(id))invalid();return `${messageId}/${id}`;}
export function validateImageAttachment(value,messageId){
 if(!value||typeof value!=='object'||Array.isArray(value)||Object.keys(value).some(key=>!['id','messageId','sha256','contentType','size','width','height'].includes(key)))invalid();
 attachmentIdentity(value.messageId,value.id);
 if(messageId!==undefined&&value.messageId!==messageId||typeof value.sha256!=='string'||!/^[a-f0-9]{64}$/.test(value.sha256)||!IMAGE_MIME_TYPES.includes(value.contentType)||!Number.isInteger(value.size)||value.size<1||value.size>IMAGE_ATTACHMENT_LIMITS.bytes||![value.width,value.height].every(n=>Number.isInteger(n)&&n>0&&n<=IMAGE_ATTACHMENT_LIMITS.edge)||value.width*value.height>IMAGE_ATTACHMENT_LIMITS.pixels)invalid();
 return {id:value.id,messageId:value.messageId,sha256:value.sha256,contentType:value.contentType,size:value.size,width:value.width,height:value.height};
}
export function validateMessageAttachments(value,messageId,agentId){
 if(value===undefined)return [];
 if(!Array.isArray(value)||value.length>IMAGE_ATTACHMENT_LIMITS.count||value.length&&agentId!=='designer')invalid();
 const result=value.map(item=>validateImageAttachment(item,messageId));if(new Set(result.map(item=>item.id)).size!==result.length)invalid();return result;
}
export function attachmentPath(value){const item=validateImageAttachment(value);return `office/images/v1/${attachmentIdentity(item.messageId,item.id)}/${item.sha256}.${{'image/png':'png','image/jpeg':'jpg','image/webp':'webp'}[item.contentType]}`;}
export function sameAttachments(a=[],b=[]){return JSON.stringify(a.map(item=>validateImageAttachment(item)))===JSON.stringify(b.map(item=>validateImageAttachment(item)));}
export function checkedImageAttachments(state){
 for(const field of ['imageAttachments','imageAttachmentDeletes']){
  if(state[field]===undefined)continue;
  if(!state[field]||typeof state[field]!=='object'||Array.isArray(state[field]))invalid();
  for(const [key,record] of Object.entries(state[field])){
   const item=validateImageAttachment(record?.attachment);
   if(key!==attachmentIdentity(item.messageId,item.id)||!Number.isFinite(Date.parse(record.createdAt))||typeof record.ready!=='boolean'||record.deleteAfter!==undefined&&!Number.isFinite(Date.parse(record.deleteAfter)))invalid();
  }
 }
 if(state.imageAttachmentRemoved!==undefined){
  if(!state.imageAttachmentRemoved||typeof state.imageAttachmentRemoved!=='object'||Array.isArray(state.imageAttachmentRemoved))invalid();
  for(const [key,until] of Object.entries(state.imageAttachmentRemoved)){const [messageId,id,...extra]=key.split('/');if(extra.length||attachmentIdentity(messageId,id)!==key||typeof until!=='string'||!Number.isFinite(Date.parse(until)))invalid();}
 }
 return state;
}
export function reserveImageAttachment(state,value,now=Date.now()){
 const item=validateImageAttachment(value),key=attachmentIdentity(item.messageId,item.id),existing=state.imageAttachments?.[key],message=state.messages.find(message=>message.id===item.messageId);
 if(state.imageAttachmentDeletes?.[key]||state.imageAttachmentRemoved?.[key])throw new ImageAttachmentError('ATTACHMENT_EXPIRED','This image has expired. Choose it again in a new message.',409);
 if(existing){if(!sameAttachments([existing.attachment],[item]))throw new ImageAttachmentError('ATTACHMENT_CONFLICT','This image ID already belongs to another file.',409);return {changed:false,value:existing};}
 if(message)throw new ImageAttachmentError('ATTACHMENT_SENT','Images cannot be added after a message was sent.',409);
 const records=Object.values(state.imageAttachments||{}),referenced=new Set(state.messages.flatMap(message=>(message.attachments||[]).map(item=>attachmentIdentity(item.messageId,item.id))));
 if(records.filter(record=>record.attachment.messageId===item.messageId).length>=IMAGE_ATTACHMENT_LIMITS.count)throw new ImageAttachmentError('ATTACHMENT_COUNT','Use up to four images in one message.');
 if(records.filter(record=>!referenced.has(attachmentIdentity(record.attachment.messageId,record.attachment.id))).length>=IMAGE_ATTACHMENT_LIMITS.staged)throw new ImageAttachmentError('ATTACHMENT_CAPACITY','Too many unsent images. Remove unused images or try again later.',429);
 const record={attachment:item,createdAt:new Date(now).toISOString(),ready:false};state.imageAttachments={...state.imageAttachments,[key]:record};return {value:record};
}
export function finishImageAttachment(state,value){
 const item=validateImageAttachment(value),record=state.imageAttachments?.[attachmentIdentity(item.messageId,item.id)];
 if(!record||!sameAttachments([record.attachment],[item]))throw new ImageAttachmentError('ATTACHMENT_EXPIRED','Image upload expired. Choose it again in a new message.',409);
 if(record.ready)return {changed:false,value:{attachment:item}};record.ready=true;return {value:{attachment:item}};
}
export function requireMessageAttachments(state,message){
 const items=validateMessageAttachments(message.attachments,message.id,message.agentId);
 for(const item of items){const record=state.imageAttachments?.[attachmentIdentity(item.messageId,item.id)];if(!record?.ready||!sameAttachments([record.attachment],[item]))throw new ImageAttachmentError('ATTACHMENT_UNAVAILABLE','An image is not ready. Upload it again before sending.',409);}
 return items;
}
export function pruneImageAttachments(state,expiredMessageIds=new Set(),now=Date.now()){
 const referenced=new Set(state.messages.flatMap(message=>(message.attachments||[]).map(item=>attachmentIdentity(item.messageId,item.id))));let changed=false;
 for(const [key,until] of Object.entries(state.imageAttachmentRemoved||{}))if(Date.parse(until)<=now){delete state.imageAttachmentRemoved[key];changed=true;}
 for(const [key,record] of Object.entries(state.imageAttachments||{})){
  if(expiredMessageIds.has(record.attachment.messageId)||!referenced.has(key)&&now-Date.parse(record.createdAt)>IMAGE_ATTACHMENT_LIMITS.stagedLifetime){
   state.imageAttachmentDeletes={...state.imageAttachmentDeletes,[key]:{...record,...(!record.ready?{deleteAfter:new Date(now+300000).toISOString()}:{})}};state.imageAttachmentRemoved={...state.imageAttachmentRemoved,[key]:new Date(now+86400000).toISOString()};delete state.imageAttachments[key];changed=true;
  }
 }
 return changed;
}
export function removeStagedImageAttachment(state,messageId,id,now=Date.now()){
 const key=attachmentIdentity(messageId,id);
 if(state.messages.some(message=>message.id===messageId&&message.attachments?.some(item=>item.id===id)))throw new ImageAttachmentError('ATTACHMENT_SENT','Sent images follow their message retention policy.',409);
 const record=state.imageAttachments?.[key];if(!record)return {changed:false,value:{ok:true}};
 // A removed in-progress upload can still be finishing its bounded server PUT.
 // Hide it now, but wait beyond the route's 60-second lifetime before deletion.
 state.imageAttachmentDeletes={...state.imageAttachmentDeletes,[key]:{...record,...(!record.ready?{deleteAfter:new Date(now+300000).toISOString()}:{})}};state.imageAttachmentRemoved={...state.imageAttachmentRemoved,[key]:new Date(now+86400000).toISOString()};delete state.imageAttachments[key];return {value:{ok:true}};
}
