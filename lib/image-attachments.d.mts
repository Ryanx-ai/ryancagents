export interface ImageAttachment {id:string;messageId:string;sha256:string;contentType:'image/png'|'image/jpeg'|'image/webp';size:number;width:number;height:number}
export const IMAGE_ATTACHMENT_LIMITS:Readonly<{count:number;bytes:number;pixels:number;edge:number;staged:number;stagedLifetime:number}>;
export const IMAGE_MIME_TYPES:readonly string[];
export const IMAGE_BRIDGE_CAPABILITY:string;
export function imageBridgeReady(snapshot:any,now?:number):boolean;
export function attachmentDeliveryAllowed(message:any,capability:string|null|undefined):boolean;
export class ImageAttachmentError extends Error {code:string;status:number;constructor(code:string,message:string,status?:number)}
export function attachmentIdentity(messageId:string,id:string):string;
export function validateImageAttachment(value:unknown,messageId?:string):ImageAttachment;
export function validateMessageAttachments(value:unknown,messageId:string,agentId:string):ImageAttachment[];
export function attachmentPath(value:ImageAttachment):string;
export function sameAttachments(a?:ImageAttachment[],b?:ImageAttachment[]):boolean;
export function checkedImageAttachments(state:any):any;
export function reserveImageAttachment(state:any,value:ImageAttachment,now?:number):{changed?:boolean;value:any};
export function finishImageAttachment(state:any,value:ImageAttachment):{changed?:boolean;value:any};
export function requireMessageAttachments(state:any,message:any):ImageAttachment[];
export function pruneImageAttachments(state:any,expiredMessageIds?:Set<string>,now?:number):boolean;
export function removeStagedImageAttachment(state:any,messageId:string,id:string,now?:number):{changed?:boolean;value:any};
