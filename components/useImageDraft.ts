'use client';
import {useEffect,useRef,useState} from 'react';
import {IMAGE_ATTACHMENT_LIMITS,IMAGE_MIME_TYPES,validateImageAttachment,type ImageAttachment} from '../lib/image-attachments.mjs';
type Request=(url:string,init?:RequestInit)=>Promise<Response>;
export type DraftImage={id:string;name:string;file:File;url?:string;attachment?:ImageAttachment;status:'uploading'|'ready'|'error'|'removing';error?:string};
const messageId=()=>new Date().toISOString().slice(0,10).replaceAll('-','')+'-'+crypto.randomUUID();
export function useImageDraft(session:string|null,request:Request){
 const [items,setItems]=useState<DraftImage[]>([]),[error,setError]=useState('');
 const records=useRef<DraftImage[]>([]),draftId=useRef<string|null>(null),epoch=useRef(0),active=useRef(session);
 const uploads=useRef(new Map<string,Promise<void>>());
 active.current=session;
 const update=(fn:(rows:DraftImage[])=>DraftImage[])=>{records.current=fn(records.current);setItems(records.current);};
 function clear(){epoch.current++;uploads.current.clear();for(const row of records.current)if(row.url)URL.revokeObjectURL(row.url);records.current=[];setItems([]);draftId.current=null;setError('');}
 useEffect(()=>{clear();return()=>{epoch.current++;for(const row of records.current)if(row.url)URL.revokeObjectURL(row.url);};},[session]);
 function upload(row:DraftImage):Promise<void>{
  const existing=uploads.current.get(row.id);if(existing)return existing;
  const current=records.current.find(item=>item.id===row.id);if(!current||current.status==='removing')return Promise.resolve();
  const job=performUpload(current).finally(()=>{if(uploads.current.get(row.id)===job)uploads.current.delete(row.id);});uploads.current.set(row.id,job);return job;
 }
 async function performUpload(row:DraftImage){
  const run=epoch.current,id=draftId.current,token=active.current;if(!token||!id)return;
  update(rows=>rows.map(item=>item.id===row.id?{...item,status:'uploading',error:undefined}:item));
  try{
   const response=await request('/api/attachments',{method:'POST',headers:{'Content-Type':row.file.type,'X-Message-Id':id,'X-Attachment-Id':row.id},body:row.file});
   const body=await response.json();if(run!==epoch.current||active.current!==token)return;
   if(!response.ok)throw new Error(body?.error||'Image upload failed. Retry or remove it.');
   const attachment=validateImageAttachment(body.attachment,id);if(attachment.id!==row.id)throw new Error('Image receipt did not match. Retry the upload.');
   // Keep only a small decoded thumbnail in the composer. Original bytes remain
   // available for a retry until the message is accepted, never in localStorage.
   let blob:Blob=row.file;
   try{if(typeof createImageBitmap==='function'){
    const factor=Math.min(1,256/Math.max(attachment.width,attachment.height));
    const bitmap=await createImageBitmap(row.file,{resizeWidth:Math.max(1,Math.round(attachment.width*factor)),resizeHeight:Math.max(1,Math.round(attachment.height*factor))});
    try{const canvas=document.createElement('canvas');canvas.width=bitmap.width;canvas.height=bitmap.height;canvas.getContext('2d')?.drawImage(bitmap,0,0);blob=await new Promise<Blob>(resolve=>canvas.toBlob(value=>resolve(value||row.file),'image/png'));canvas.width=canvas.height=0;}finally{bitmap.close();}
   }}catch{/* A supported image may still use a browser-native preview. */}
   if(run!==epoch.current||active.current!==token)return;
   const url=URL.createObjectURL(blob);
   if(!records.current.some(item=>item.id===row.id)){URL.revokeObjectURL(url);return;}
   update(rows=>rows.map(item=>{if(item.id!==row.id)return item;if(item.url)URL.revokeObjectURL(item.url);return {...item,attachment,url,status:'ready',error:undefined};}));
  }catch(cause){if(run===epoch.current&&active.current===token)update(rows=>rows.map(item=>item.id===row.id?{...item,status:'error',error:cause instanceof Error?cause.message:'Image upload failed.'}:item));}
 }
 async function add(files:File[]){
  if(!active.current)return;setError('');
  if(records.current.length+files.length>IMAGE_ATTACHMENT_LIMITS.count){setError('Attach up to four images.');return;}
  if(files.some(file=>!IMAGE_MIME_TYPES.includes(file.type)||file.size<1||file.size>IMAGE_ATTACHMENT_LIMITS.bytes)){setError('Use PNG, JPEG or WebP images up to 3 MiB each.');return;}
  if(!files.length)return;
  draftId.current??=messageId();const run=epoch.current;
  const added=files.map(file=>({id:crypto.randomUUID(),name:file.name||'Pasted image',file,status:'uploading' as const}));update(rows=>[...rows,...added]);
  for(const row of added){if(run!==epoch.current)return;await upload(row);}
 }
 async function remove(id:string){
  const row=records.current.find(item=>item.id===id),mid=draftId.current,run=epoch.current,token=active.current;if(!token||!row||!mid||row.status==='uploading'||row.status==='removing')return;
  update(rows=>rows.map(item=>item.id===id?{...item,status:'removing'}:item));
  try{const response=await request(`/api/attachments?messageId=${encodeURIComponent(mid)}&id=${encodeURIComponent(id)}`,{method:'DELETE'});const body=await response.json();if(run!==epoch.current||active.current!==token)return;if(!response.ok)throw new Error(body?.error||'Could not remove the image.');if(row.url)URL.revokeObjectURL(row.url);update(rows=>rows.filter(item=>item.id!==id));if(!records.current.length)draftId.current=null;
  }catch(cause){if(run===epoch.current&&active.current===token)update(rows=>rows.map(item=>item.id===id?{...item,status:'error',error:cause instanceof Error?cause.message:'Could not remove the image.'}:item));}
 }
 return {items,error,add,remove,retry:upload,clear,messageId:()=>draftId.current,attachments:()=>records.current.map(row=>row.attachment!).filter(Boolean),ready:items.length>0&&items.every(row=>row.status==='ready'),busy:items.some(row=>row.status==='uploading'||row.status==='removing')};
}
