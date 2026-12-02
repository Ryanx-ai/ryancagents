'use client';
import {useEffect,useId,useRef,useState,type MouseEvent} from 'react';
import {Clock3,Leaf,X} from 'lucide-react';
import type {BoardUsageStatus} from '../lib/board-usage.mjs';
import RuntimePowerControl from './RuntimePowerControl';
import styles from './LowUsageControl.module.css';

type Props={request?:(url:string,init?:RequestInit)=>Promise<Response>;calendar?:{observedAt:string|null;status:string};lowPower:boolean;onChange:(value:boolean)=>void;usage:BoardUsageStatus|null;loading?:boolean;error?:string|null;preferenceError?:string|null};
const verifiedTime=new Intl.DateTimeFormat('en-SG',{timeZone:'Asia/Singapore',day:'numeric',month:'short',year:'numeric',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});

function UsageDialog({lowPower,onChange,usage,loading,error,preferenceError,request,calendar,onClose}:Props&{onClose:()=>void}){
 const dialogRef=useRef<HTMLDialogElement>(null),dismissed=useRef(false),backdropPress=useRef(false),id=useId();
 useEffect(()=>{
  const dialog=dialogRef.current;if(!dialog)return;
  const previous=document.activeElement instanceof HTMLElement?document.activeElement:null;
  dismissed.current=false;dialog.showModal();
  return()=>{if(dialog.open)dialog.close();if(previous?.isConnected&&previous.getClientRects().length&&!previous.closest('[inert]'))previous.focus({preventScroll:true});};
 },[]);
 function dismiss(){if(dismissed.current)return;dismissed.current=true;dialogRef.current?.close();onClose();}
 function outside(event:{clientX:number;clientY:number}){const box=dialogRef.current?.getBoundingClientRect();return !!box&&(event.clientX<box.left||event.clientX>box.right||event.clientY<box.top||event.clientY>box.bottom);}
 function backdropClick(event:MouseEvent<HTMLDialogElement>){if(backdropPress.current&&event.target===event.currentTarget&&outside(event))dismiss();backdropPress.current=false;}
 const timestamp=usage?new Date(usage.verifiedAt):null;
 const unchanged=usage?.exceptions||[];
 const sourceLabel=usage?.expired?'Verification expired':usage?.mode==='low_usage'?(usage.status==='partial'?'Partial low usage':'Low usage verified'):(usage?.status==='partial'?'Partial schedule verification':'Normal usage verified');
 return <dialog ref={dialogRef} className={styles.dialog} aria-labelledby={`${id}-title`}
  onCancel={event=>{event.preventDefault();event.stopPropagation();dismiss();}}
  onClose={()=>{if(!dialogRef.current?.open)dismiss();}}
  onKeyDownCapture={event=>{if(event.key==='Escape'){event.preventDefault();event.stopPropagation();dismiss();}}}
  onPointerDown={event=>{backdropPress.current=event.target===event.currentTarget&&outside(event);}}
  onPointerCancel={()=>{backdropPress.current=false;}}
  onClick={backdropClick}
 >
  <div className={styles.shell}>
   <header className={styles.header}><div><Leaf size={17} aria-hidden="true"/><h2 id={`${id}-title`}>Low usage</h2></div><button type="button" className={styles.close} aria-label="Close low usage" onClick={dismiss}><X size={18} aria-hidden="true"/></button></header>
   <div className={styles.body}>
    <section className={styles.browser} aria-labelledby={`${id}-browser`}>
     <div className={styles.switchRow}><div><h3 id={`${id}-browser`}>This browser</h3><p>{lowPower?'Low power on':'Low power off'}</p></div><button type="button" role="switch" aria-checked={lowPower} aria-label="Low power in this browser" aria-describedby={`${id}-effect`} className={styles.switch} onClick={()=>onChange(!lowPower)} autoFocus><span aria-hidden="true"/></button></div>
     <p id={`${id}-effect`} className={styles.explanation}>{lowPower?'Idle updates every 60 seconds. Motion follows your animation setting.':'Idle updates every 10 seconds. Motion follows your animation setting.'}</p>
     <p className={styles.secondary}>Sends and pending replies stay responsive. Calendar checks and Jenn’s due reminders stay unchanged.</p>
     {preferenceError?<p className={styles.warning} role="status">{preferenceError}</p>:<small className={styles.local}>Applies to this browser only.</small>}
    </section>
    {request&&<RuntimePowerControl request={request}/>}
    <section className={styles.source} aria-labelledby={`${id}-source`} aria-busy={loading}>
     <div className={styles.sourceHeading}><h3 id={`${id}-source`}><Clock3 size={14} aria-hidden="true"/>Source automations</h3><span>Read only</span></div>
     {error&&<p className={styles.warning} role="status">{error}{usage?' Showing the last verified receipt.':''}</p>}
     {!usage?<p className={styles.pending} role="status">{loading?'Loading verified schedule…':error?'Source status is unavailable.':'No verified source receipt yet.'}</p>:<>
      <p className={`${styles.sourceStatus} ${usage.expired?styles.expired:''}`}>{sourceLabel}</p>
      <dl className={styles.cadence}><div><dt>Outreach checks</dt><dd>Every {usage.cadenceMinutes.outreach} min</dd></div><div><dt>Inbox / Calendar checks{unchanged.includes('calendar_unchanged')&&<small>Unchanged</small>}</dt><dd style={{whiteSpace:usage.calendarSchedule?'normal':undefined,textAlign:'right',maxWidth:150}}>{usage.calendarSchedule?usage.calendarSchedule.times.join(' · '):`Every ${usage.cadenceMinutes.calendar} min`}</dd></div></dl>
      {(unchanged.includes('daily_briefing_unchanged')||unchanged.includes('finite_followups_unchanged'))&&<p className={styles.secondary}>{unchanged.includes('daily_briefing_unchanged')&&unchanged.includes('finite_followups_unchanged')?'Daily briefing and finite follow-up jobs are unchanged.':unchanged.includes('daily_briefing_unchanged')?'Daily briefing is unchanged.':'Finite follow-up jobs are unchanged.'}</p>}
      {usage.calendarSchedule&&<p className={styles.secondary}>Daily · Singapore time · applies with runtime On or Off. Midnight checks the new day.</p>}
      {calendar&&<p className={styles.verified}>Last Calendar read: {calendar.observedAt?verifiedTime.format(new Date(calendar.observedAt))+' SGT':'Not received'} · {calendar.status==='stale'?'Overdue / awaiting fresh read':calendar.status}</p>}
      {timestamp&&Number.isFinite(timestamp.getTime())&&<p className={styles.verified}>Verified <time dateTime={usage.verifiedAt}>{verifiedTime.format(timestamp)} SGT</time></p>}
     </>}
     <p className={styles.boundary}>This switch does not change automations. Source changes go through Manager.</p>
     {usage?.restorePolicy==='manual'&&<small className={styles.local}>No automatic restoration is scheduled.</small>}
    </section>
   </div>
  </div>
 </dialog>;
}

export default function LowUsageControl(props:Props){
 const [open,setOpen]=useState(false);
 return <>
  <button type="button" className={`${styles.trigger} ${props.lowPower?styles.on:''}`} title={`Low usage: browser low power ${props.lowPower?'on':'off'}`} aria-label={`Low usage, browser low power ${props.lowPower?'on':'off'}`} aria-haspopup="dialog" aria-expanded={open} onClick={()=>setOpen(true)}><Leaf size={18} aria-hidden="true"/>{props.lowPower&&<i aria-hidden="true"/>}</button>
  {open&&<UsageDialog {...props} onClose={()=>setOpen(false)}/>}
 </>;
}
