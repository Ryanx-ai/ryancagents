'use client';
import {useEffect,useId,useRef,useState,useSyncExternalStore} from 'react';
import {ArrowUpCircle,CheckCircle2,ChevronRight,X} from 'lucide-react';
import {OFFICE_RELEASE,RELEASE_HEADER,newerRelease} from '../lib/release.mjs';
import {releaseNotes,roadmapNotes} from '../lib/release-notes';
import styles from './ReleaseStatus.module.css';

let observed='';
const listeners=new Set<()=>void>();
const subscribe=(listener:()=>void)=>{listeners.add(listener);return()=>{listeners.delete(listener);};};
export function observeRelease(headers:Headers){
 const value=headers.get(RELEASE_HEADER);
 if(!value||(!newerRelease(value)&&value!==OFFICE_RELEASE))return;
 if(observed&&value!==observed&&!newerRelease(value,observed))return;
 if(value!==observed){observed=value;listeners.forEach(listener=>listener());}
}
function ReleaseNotes({onClose}:{onClose:()=>void}){
 const dialogRef=useRef<HTMLDialogElement>(null),backdropPress=useRef(false),dismissed=useRef(false),id=useId();
 useEffect(()=>{
  const dialog=dialogRef.current;if(!dialog)return;
  const trigger=document.activeElement instanceof HTMLElement?document.activeElement:null;
  dismissed.current=false;dialog.showModal();
  return()=>{if(dialog.open)dialog.close();if(trigger?.isConnected)trigger.focus({preventScroll:true});};
 },[]);
 function dismiss(){if(dismissed.current)return;dismissed.current=true;dialogRef.current?.close();onClose();}
 function outside(event:{clientX:number;clientY:number}){const box=dialogRef.current?.getBoundingClientRect();return !!box&&(event.clientX<box.left||event.clientX>box.right||event.clientY<box.top||event.clientY>box.bottom);}
 return <dialog ref={dialogRef} className={styles.dialog} aria-labelledby={`${id}-title`} aria-describedby={`${id}-version`}
  onCancel={event=>{event.preventDefault();event.stopPropagation();dismiss();}}
  onClose={()=>{if(!dialogRef.current?.open)dismiss();}}
  onKeyDownCapture={event=>{if(event.key==='Escape'){event.preventDefault();event.stopPropagation();dismiss();}}}
  onPointerDown={event=>{backdropPress.current=event.target===event.currentTarget&&outside(event);}}
  onPointerCancel={()=>{backdropPress.current=false;}}
  onClick={event=>{if(backdropPress.current&&event.target===event.currentTarget&&outside(event))dismiss();backdropPress.current=false;}}
 >
  <div className={styles.shell}>
   <header className={styles.header}><div><h2 id={`${id}-title`}>What’s new</h2><p id={`${id}-version`}>Bucky {OFFICE_RELEASE} <small>ALPHA</small></p></div><button type="button" className={styles.close} aria-label="Close version notes" onClick={dismiss} autoFocus><X size={19}/></button></header>
   <div className={styles.body}><time dateTime={releaseNotes.date}>{releaseNotes.dateLabel}</time><ul className={styles.notes}>{releaseNotes.items.map(note=><li key={note.title}><h3>{note.title}</h3><p>{note.text}</p></li>)}</ul>
    <section className={styles.roadmap} aria-labelledby={`${id}-roadmap`}><h2 id={`${id}-roadmap`}>{roadmapNotes.title}</h2><p>{roadmapNotes.introduction}</p><ul className={styles.notes}>{roadmapNotes.items.map(note=><li key={note.title}><h3>{note.title}</h3><p>{note.text}</p></li>)}</ul></section>
   </div>
  </div>
 </dialog>;
}
export default function ReleaseStatus({busy}:{busy:boolean}){
 const latest=useSyncExternalStore(subscribe,()=>observed,()=>''),update=newerRelease(latest);
 const [notesOpen,setNotesOpen]=useState(false);
 return <section className="release-status" aria-label="Office version">
  <div className="setting-row"><span>Version</span><button type="button" className={styles.version} aria-haspopup="dialog" aria-label={`View Bucky ${OFFICE_RELEASE} version notes`} onClick={()=>setNotesOpen(true)}><b>Bucky {OFFICE_RELEASE} <small>(ALPHA)</small></b><ChevronRight size={13} aria-hidden="true"/></button></div>
  <div className={`release-state ${update?'available':''}`} role="status">{update?<ArrowUpCircle size={14}/>:latest?<CheckCircle2 size={14}/>:null}<span>{update?`Update available · Bucky ${latest}`:latest?'Latest version':'Checking version…'}</span></div>
  {update&&<><button type="button" className="settings-action" disabled={busy} onClick={()=>{if(!busy&&!document.querySelector('dialog[open]'))window.location.reload();}}><ArrowUpCircle size={16}/>Load update</button><p className="release-hint">{busy?'Finish or clear your drafts and pending actions first.':'Reloads the office and asks for both access keys.'}</p></>}
  {notesOpen&&<ReleaseNotes onClose={()=>setNotesOpen(false)}/>}
 </section>;
}
