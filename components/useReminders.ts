'use client';
import {useCallback,useEffect,useMemo,useRef,useState} from 'react';
import {createReminderClient,emptyReminderClient,type ReminderClient,type ReminderClientState} from '../lib/reminder-client.mjs';
import {reminderStatus,type Reminder,type ReminderCreate} from '../lib/reminders.mjs';

type Draft={id:string;prompt:string;time:string};
const emptyDraft=():Draft=>({id:'',prompt:'',time:''});
export default function useReminders(sessionToken:string|null,request:(url:string,init?:RequestInit)=>Promise<Response>,panelOpen=false){
 const [state,setState]=useState<ReminderClientState>(emptyReminderClient),[draft,setDraft]=useState<Draft>(emptyDraft),[now,setNow]=useState(0);
 const client=useRef<ReminderClient|null>(null),requestRef=useRef(request),sessionRef=useRef(sessionToken),loadedSession=useRef<string|null>(null),openRef=useRef(panelOpen);
 requestRef.current=request;sessionRef.current=sessionToken;openRef.current=panelOpen;
 useEffect(()=>{
  loadedSession.current=null;setState(emptyReminderClient());setDraft(emptyDraft());if(!sessionToken)return;
  const active=sessionToken,controller=createReminderClient({request:(url,init)=>requestRef.current(url,init),visible:()=>!document.hidden,onChange:value=>{if(sessionRef.current===active){loadedSession.current=active;setState(value);}}});client.current=controller;
  const wake=()=>controller.visibilityChanged();document.addEventListener('visibilitychange',wake);window.addEventListener('focus',wake);window.addEventListener('online',wake);
  controller.setOpen(openRef.current);void controller.start();
  return()=>{controller.stop();if(client.current===controller)client.current=null;document.removeEventListener('visibilitychange',wake);window.removeEventListener('focus',wake);window.removeEventListener('online',wake);};
 },[sessionToken]);
 useEffect(()=>{client.current?.setOpen(panelOpen);},[panelOpen]);
 const current=sessionToken&&loadedSession.current===sessionToken?state:emptyReminderClient();
 const nextDue=useMemo(()=>current.reminders.filter(row=>!row.cancelledAt&&!row.acknowledgedAt&&Date.parse(row.dueAt)>now).reduce((next,row)=>Math.min(next,Date.parse(row.dueAt)),Infinity),[current.reminders,now]);
 useEffect(()=>{
  let timer:ReturnType<typeof setTimeout>|undefined;
  const tick=()=>{clearTimeout(timer);if(!sessionToken||document.hidden)return;const at=Date.now();setNow(at);if(Number.isFinite(nextDue)&&nextDue>at)timer=setTimeout(tick,Math.min(nextDue-at+20,2147483647));};
  tick();document.addEventListener('visibilitychange',tick);window.addEventListener('focus',tick);window.addEventListener('pageshow',tick);return()=>{clearTimeout(timer);document.removeEventListener('visibilitychange',tick);window.removeEventListener('focus',tick);window.removeEventListener('pageshow',tick);};
 },[sessionToken,nextDue]);
 const due=useMemo(()=>current.reminders.filter(row=>reminderStatus(row,now)==='due'),[current.reminders,now]);
 const refresh=useCallback(()=>client.current?.refresh()||Promise.resolve(),[]);
 const create=useCallback((input:ReminderCreate)=>client.current?.create(input)||Promise.reject(new Error('Unlock the office first.')),[]);
 const cancel=useCallback((reminder:Reminder)=>client.current?.update(reminder,'cancel')||Promise.reject(new Error('Unlock the office first.')),[]);
 const acknowledge=useCallback((reminder:Reminder)=>client.current?.update(reminder,'acknowledge')||Promise.reject(new Error('Unlock the office first.')),[]);
 return {...current,now,due,refresh,create,cancel,acknowledge,draft:sessionToken?draft:emptyDraft(),setDraft};
}
export type JennReminderController=ReturnType<typeof useReminders>;
