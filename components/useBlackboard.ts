'use client';
import type {PipelineVisibilityChange} from '../lib/pipeline.mjs';
import type {OpportunityTagInput,OpportunityEditInput} from '../lib/board-opportunities.mjs';
import {useCallback,useEffect,useRef,useState} from 'react';
import {createVisiblePoller,pollRetryDelay,pollRetryAfter,type VisiblePoller,type PollResult} from '../lib/polling.mjs';
import type {BoardResponse,BoardNote,BoardNoteDraft,BoardUpdate} from '../lib/board.mjs';

type Request=(url:string,init?:RequestInit)=>Promise<Response>;
export function useBlackboard(session:string|null,day:string,request:Request,open=false){
 const [data,setData]=useState<BoardResponse|null>(null),[loading,setLoading]=useState(false),[error,setError]=useState<string|null>(null);
 const [busyIds,setBusyIds]=useState<ReadonlySet<string>>(new Set());
 const active=useRef(session),activeDay=useRef(day),refreshCurrent=useRef<()=>Promise<void>>(async()=>{}),etag=useRef(''),sequence=useRef(0),busy=useRef(new Set<string>());
 const controller=useRef<VisiblePoller|null>(null),openRef=useRef(open),failures=useRef(0);
 const busySession=useRef(session);
 active.current=session;activeDay.current=day;openRef.current=open;
 const read=useCallback(async():Promise<PollResult>=>{
  const delay=()=>openRef.current?30000:120000;
  if(!session||active.current!==session||!day)return delay();
  const run=++sequence.current;setLoading(true);let retryAfter:string|null=null;
  try{
   const response=await request(`/api/board?followups=1&day=${encodeURIComponent(day)}`,{cache:'no-store',headers:etag.current?{'If-None-Match':etag.current}:{}});
   retryAfter=response.headers.get('retry-after');const body=response.status===304?null:await response.json();
   if(active.current!==session||activeDay.current!==day||run!==sequence.current)return delay();
   if(response.status!==304){if(!response.ok)throw new Error(body?.error||'The board could not be loaded. Try again.');if(body?.version!==1||body?.day!==day||!Array.isArray(body.notes))throw new Error('The board returned an unreadable response. Try again.');setData(body);etag.current=response.headers.get('etag')||'';}
   failures.current=0;setError(null);return delay();
  }catch(cause){
   if(active.current===session&&activeDay.current===day&&run===sequence.current){setError(cause instanceof Error?cause.message:'The board could not be loaded.');return {delay:Math.max(30000,pollRetryDelay(++failures.current,retryAfter)),retryAfterMs:pollRetryAfter(retryAfter)};}
   return delay();
  }finally{if(active.current===session&&activeDay.current===day&&run===sequence.current)setLoading(false);}
 },[session,day,request]);
 const readRef=useRef(read);readRef.current=read;
 const refresh=useCallback(async()=>{await controller.current?.wake();},[]);
 refreshCurrent.current=refresh;
 useEffect(()=>{
  sequence.current++;etag.current='';failures.current=0;
  // A new calendar day does not cancel saves. Keep their IDs locked until the
  // same-session mutation settles; only an auth change discards private state.
  if(busySession.current!==session){busySession.current=session;busy.current.clear();setBusyIds(new Set());}
  setData(null);setError(null);setLoading(false);
  if(!session||!day)return;
  const poller=createVisiblePoller({task:()=>readRef.current(),visible:()=>!document.hidden,minGap:10000});controller.current=poller;
  const visible=()=>{void poller.visibilityChanged();},wake=()=>{void poller.wake();};
  document.addEventListener('visibilitychange',visible);window.addEventListener('focus',wake);window.addEventListener('online',wake);void poller.start();
  return()=>{poller.stop();if(controller.current===poller)controller.current=null;document.removeEventListener('visibilitychange',visible);window.removeEventListener('focus',wake);window.removeEventListener('online',wake);sequence.current++;};
 },[session,day]);
 // Keep the office's post-it preview fresh even when the board is closed.
 // Opening it accelerates the same single-flight poller, never a second loop.
 useEffect(()=>{if(open)void refresh();},[open,refresh]);
 async function mutate(method:'POST'|'PATCH',input:BoardNoteDraft|BoardUpdate):Promise<BoardNote>{
  if(!session||active.current!==session)throw new Error('Unlock the office first.');
  if(busy.current.has(input.id))throw new Error('This note is still saving.');
  busy.current.add(input.id);setBusyIds(new Set(busy.current));sequence.current++;setLoading(false);
  try{
   const response=await request('/api/board',{method,headers:{'Content-Type':'application/json'},body:JSON.stringify(input)});
   const body=await response.json();if(active.current!==session)throw new Error('The office was locked.');
   if(!response.ok){const failure=Object.assign(new Error(body?.error||'The note could not be saved.'),{status:response.status,code:body?.code,current:body?.current});throw failure;}
   if(!body?.note?.id)throw new Error('The save receipt could not be read. Refresh before retrying.');
   etag.current='';
   // A save can finish across SGT midnight. Reload the active day instead of
   // cancelling its read and leaving the newly cleared board empty.
   if(activeDay.current!==day){void refreshCurrent.current();return body.note;}
   sequence.current++;setLoading(false);setError(null);
   setData(current=>current?{...current,notes:[...current.notes.filter(note=>note.id!==body.note.id),body.note]}:current);
   return body.note;
  }finally{if(active.current===session){busy.current.delete(input.id);setBusyIds(new Set(busy.current));}}
 }
 async function tag(input:OpportunityTagInput){
  if(!session||active.current!==session)throw new Error('Unlock the office first.');
  if(busy.current.has(input.id))throw new Error('This tag is still saving.');
  busy.current.add(input.id);setBusyIds(new Set(busy.current));sequence.current++;setLoading(false);
  try{
   const response=await request('/api/board/opportunities',{method:'PATCH',headers:{'Content-Type':'application/json'},body:JSON.stringify(input)}),body=await response.json();
   if(active.current!==session)throw new Error('The office was locked.');
   if(!response.ok)throw new Error(body.error||'Tag could not be saved. Refresh and retry.');
   if(body.id!==input.id||!Number.isSafeInteger(body.tags?.version))throw new Error('Save receipt unavailable. Refresh before retrying.');
   etag.current='';if(activeDay.current!==day){void refreshCurrent.current();return;}
   sequence.current++;setLoading(false);
   setData(current=>current?.opportunities?{...current,opportunities:{...current.opportunities,records:current.opportunities.records.map(r=>r.id===body.id?{...r,tags:body.tags}:r)}}:current);
  }finally{if(active.current===session){busy.current.delete(input.id);setBusyIds(new Set(busy.current));}}
 }
 async function editOpportunity(input:OpportunityEditInput){
  if(!session||active.current!==session)throw new Error('Unlock the office first.');
  if(busy.current.has(input.id))throw new Error('This opportunity is still saving.');
  busy.current.add(input.id);setBusyIds(new Set(busy.current));sequence.current++;setLoading(false);
  try{
   const response=await request('/api/board/opportunities',{method:'PATCH',headers:{'Content-Type':'application/json'},body:JSON.stringify(input)}),body=await response.json();
   if(active.current!==session)throw new Error('The office was locked.');
   if(!response.ok)throw new Error(body.error||'Opportunity could not be saved. Refresh and retry.');
   if(!Array.isArray(body.opportunities?.records))throw new Error('Save receipt unavailable. Refresh before retrying.');
   etag.current='';if(activeDay.current!==day){void refreshCurrent.current();return;}
   sequence.current++;setLoading(false);setError(null);
   setData(current=>current?{...current,opportunities:body.opportunities}:current);
  }finally{if(active.current===session){busy.current.delete(input.id);setBusyIds(new Set(busy.current));}}
 }
 async function pipelineVisibility(input:PipelineVisibilityChange){
  if(!session||active.current!==session)throw new Error('Unlock the office first.');
  const busyId='pipeline:'+input.id;
  if(busy.current.has(busyId))throw new Error('This pipeline row is still saving.');
  busy.current.add(busyId);setBusyIds(new Set(busy.current));sequence.current++;setLoading(false);
  try{
   const response=await request('/api/board/pipeline',{method:'PATCH',headers:{'Content-Type':'application/json'},body:JSON.stringify(input)}),body=await response.json();
   if(active.current!==session)throw new Error('The office was locked.');
   if(!response.ok){etag.current='';throw new Error(body.error||'The pipeline change could not be saved. Refresh and retry.');}
   if(body.ok!==true||body.id!==input.id||body.visibility?.state!==input.state||!Number.isSafeInteger(body.visibility?.version))throw new Error('Save receipt unavailable. Refresh before retrying.');
   etag.current='';if(activeDay.current!==day){void refreshCurrent.current();return;}
   sequence.current++;setLoading(false);setError(null);
   setData(current=>current?.pipeline?{...current,pipeline:{...current.pipeline,visibility:{...current.pipeline.visibility,[input.id]:body.visibility}}}:current);
  }finally{if(active.current===session){busy.current.delete(busyId);setBusyIds(new Set(busy.current));}}
 }
 return {data,loading,error,busyIds,refresh,tag,editOpportunity,pipelineVisibility,create:(input:BoardNoteDraft)=>mutate('POST',input),update:(input:BoardUpdate)=>mutate('PATCH',input)};
}
