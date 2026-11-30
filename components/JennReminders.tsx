'use client';
import {useId,useMemo,useState,type ChangeEvent,type FormEvent} from 'react';
import {Bell,Check,ChevronDown,Clock3,Plus,RefreshCw,X} from 'lucide-react';
import {REMINDER_LIMIT,REMINDER_TEXT_LIMIT,reminderStatus,singaporeReminderInput,type Reminder} from '../lib/reminders.mjs';
import type {JennReminderController} from './useReminders';
import styles from './JennReminders.module.css';

const dateFormat=new Intl.DateTimeFormat('en-SG',{timeZone:'Asia/Singapore',day:'numeric',month:'short',year:'numeric',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
export default function JennReminders({reminders:controller}:{reminders:JennReminderController}){
 const id=useId(),[expanded,setExpanded]=useState(false),[feedback,setFeedback]=useState('');
 const {reminders,now,draft,setDraft,busy,loading,loaded,error}=controller;
 const [dateValue='',timeValue='']=draft.time.split('T');
 const completeTime=!!singaporeReminderInput(draft.time);
 const active=useMemo(()=>reminders.filter(row=>!row.cancelledAt&&!row.acknowledgedAt),[reminders]);
 const finished=useMemo(()=>reminders.filter(row=>row.cancelledAt||row.acknowledgedAt).sort((a,b)=>Date.parse(b.updatedAt)-Date.parse(a.updatedAt)),[reminders]);
 function changePrompt(event:ChangeEvent<HTMLTextAreaElement>){
  const value=event.currentTarget.value;setDraft(current=>({...current,prompt:value}));
 }
 function changeDate(event:ChangeEvent<HTMLInputElement>){
  const entered=event.currentTarget.value,value=/^[0-9]{8}$/.test(entered)?`${entered.slice(0,4)}-${entered.slice(4,6)}-${entered.slice(6)}`:entered;
  setDraft(current=>({...current,time:`${value}T${current.time.split('T')[1]||''}`}));
 }
 function changeTime(event:ChangeEvent<HTMLInputElement>){
  const entered=event.currentTarget.value,value=/^[0-9]{4}$/.test(entered)?`${entered.slice(0,2)}:${entered.slice(2)}`:entered;
  setDraft(current=>({...current,time:`${current.time.split('T')[0]||''}T${value}`}));
 }
 async function submit(event:FormEvent){
  event.preventDefault();if(busy)return;setFeedback('');
  const dueAt=singaporeReminderInput(draft.time);if(!dueAt){setFeedback('Choose a complete date and time in Singapore time.');return;}
  const input={id:draft.id||crypto.randomUUID(),prompt:draft.prompt,dueAt};setDraft(current=>({...current,id:input.id}));
  try{await controller.create(input);setDraft(current=>current.id===input.id?{id:'',prompt:'',time:''}:current);setFeedback('Reminder saved. It will appear when due in an open office.');}
  catch(error){setFeedback(error instanceof Error?error.message:'Reminder was not saved. Your draft is kept.');}
 }
 async function change(row:Reminder,action:'cancel'|'acknowledge'){
  setFeedback('');try{await (action==='cancel'?controller.cancel(row):controller.acknowledge(row));setFeedback(action==='cancel'?'Reminder cancelled.':'Reminder acknowledged.');}
  catch(error){setFeedback(error instanceof Error?error.message:'Reminder was not changed.');}
 }
 function card(row:Reminder){
  const status=reminderStatus(row,now),pending=busy===row.id;
  return <li key={row.id} className={status==='due'?styles.due:undefined}>
   <div className={styles.rowHeading}><span>{status==='due'?<Bell size={12}/>:<Clock3 size={12}/>} {status==='due'?'Due':status==='scheduled'?'Scheduled':status==='cancelled'?'Cancelled':'Acknowledged'}</span><time dateTime={row.dueAt}>{dateFormat.format(new Date(row.dueAt))} SGT</time></div>
   <p>{row.prompt}</p>
   {!row.cancelledAt&&!row.acknowledgedAt&&<div className={styles.actions}>{status==='due'&&<button type="button" disabled={!!busy} onClick={()=>void change(row,'acknowledge')}><Check size={13}/>{pending?'Saving…':'Acknowledge'}</button>}<button type="button" disabled={!!busy} onClick={()=>void change(row,'cancel')}><X size={12}/>{pending?'Saving…':'Cancel'}</button></div>}
  </li>;
 }
 return <section className={styles.panel} aria-labelledby={`${id}-title`}>
  <header><h3 id={`${id}-title`}><Bell size={15}/> Reminders <span>{active.length}</span></h3><button type="button" aria-label="Refresh Jenn reminders" disabled={loading||!!busy} onClick={()=>void controller.refresh()}><RefreshCw size={14} className={loading?styles.spin:undefined}/></button></header>
  <p className={styles.scope}>Shows while the office is open and visible. If you’re away, due reminders wait here when you return. No background notification or task runs.</p>
  <form method="post" onSubmit={submit}>
   <label htmlFor={`${id}-prompt`}>Remind me<textarea id={`${id}-prompt`} rows={2} maxLength={REMINDER_TEXT_LIMIT} required placeholder="What would you like Jenn to remind you about?" value={draft.prompt} disabled={!!busy} onChange={changePrompt}/></label>
   <div className={styles.formRow}><div className={styles.dateTime}><label htmlFor={`${id}-date`}>Date · Singapore<input id={`${id}-date`} type="text" inputMode="numeric" autoComplete="off" placeholder="YYYY-MM-DD" pattern="[0-9]{4}-[0-9]{2}-[0-9]{2}" maxLength={10} required value={dateValue} disabled={!!busy} onChange={changeDate}/></label><label htmlFor={`${id}-time`}>Time · 24-hour<input id={`${id}-time`} type="text" inputMode="numeric" autoComplete="off" placeholder="HH:mm" pattern="[0-9]{2}:[0-9]{2}" maxLength={5} required value={timeValue} disabled={!!busy} onChange={changeTime}/></label></div><button className={styles.save} type="submit" disabled={!loaded||!!busy||!draft.prompt.trim()||!completeTime}><Plus size={14}/>{busy===draft.id?'Saving…':'Set reminder'}</button></div>
  </form>
  {(feedback||error)&&<p className={styles.feedback} role="status">{error||feedback}</p>}
  {!loaded&&<p className={styles.empty} role="status">{loading?'Loading saved reminders…':'Reminders have not loaded yet.'}</p>}
  {loaded&&!active.length&&<p className={styles.empty}>No pending reminders.</p>}
  {!!active.length&&<ol className={styles.list} aria-label="Pending Jenn reminders">{active.map(card)}</ol>}
  {!!finished.length&&<div className={styles.history}><button type="button" aria-expanded={expanded} aria-controls={`${id}-history`} onClick={()=>setExpanded(value=>!value)}>Finished ({finished.length})<ChevronDown size={13}/></button>{expanded&&<ol id={`${id}-history`} className={styles.list} aria-label="Finished Jenn reminders">{finished.map(card)}</ol>}</div>}
  <small className={styles.retention}>Up to {REMINDER_LIMIT} retained reminders. Finished reminders expire after 30 days; pending reminders stay.</small>
 </section>;
}
