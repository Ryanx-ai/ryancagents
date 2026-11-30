'use client';
import {useEffect,useState} from 'react';
import type {ImageAttachment} from '../lib/image-attachments.mjs';
type Request=(url:string,init?:RequestInit)=>Promise<Response>;
export default function MessageImages({images,request}:{images:ImageAttachment[];request:Request}){
 const identity=images.map(image=>`${image.messageId}:${image.id}:${image.sha256}`).join('|');
 const [open,setOpen]=useState(false),[urls,setUrls]=useState<string[]>([]),[error,setError]=useState(''),[loading,setLoading]=useState(false);
 useEffect(()=>{
  if(!open)return;let disposed=false;const created:string[]=[];const controller=new AbortController();setLoading(true);setError('');setUrls([]);
  void(async()=>{try{
   for(const image of images){const response=await request(`/api/attachments?messageId=${encodeURIComponent(image.messageId)}&id=${encodeURIComponent(image.id)}`,{signal:AbortSignal.any([controller.signal,AbortSignal.timeout(20000)]),cache:'no-store'});if(!response.ok)throw new Error('An attached image could not be loaded.');const blob=await response.blob();if(blob.size!==image.size||blob.type!==image.contentType)throw new Error('An image receipt did not match.');if(disposed)return;created.push(URL.createObjectURL(blob));}
   if(!disposed)setUrls([...created]);
  }catch(cause){created.splice(0).forEach(url=>URL.revokeObjectURL(url));if(!disposed)setError(cause instanceof Error?cause.message:'Images unavailable.');}finally{if(!disposed)setLoading(false);}})();
  return()=>{disposed=true;controller.abort();created.forEach(url=>URL.revokeObjectURL(url));};
 },[open,identity,request]);
 return <div className="message-images"><button type="button" onClick={()=>setOpen(value=>!value)} aria-expanded={open}>{open?'Hide':'View'} {images.length} attached {images.length===1?'image':'images'}</button>{open&&<>{loading&&<small>Loading images…</small>}{error&&<small role="alert">{error}</small>}<div>{urls.map((url,index)=><a key={url} href={url} target="_blank" rel="noopener noreferrer" aria-label={`Open attached image ${index+1}`}><img src={url} alt={`Attached image ${index+1}`}/></a>)}</div></>}</div>;
}
