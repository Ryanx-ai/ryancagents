import type {ImageAttachment} from './image-attachments.mjs';
export function imageSignature(bytes:Buffer):string|null;
export function verifyImageBytes(bytes:Buffer,value:ImageAttachment):ImageAttachment;
export function inspectImageBytes(bytes:Buffer,contentType:string,messageId:string,id:string):Promise<ImageAttachment>;
export function readBoundedImage(stream:ReadableStream<Uint8Array>|null,length?:string|number|null):Promise<Buffer>;
