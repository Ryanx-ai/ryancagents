'use client';
import {useSyncExternalStore} from 'react';
import {ArrowUpCircle,CheckCircle2} from 'lucide-react';
import {OFFICE_RELEASE,RELEASE_HEADER,newerRelease} from '../lib/release.mjs';

let observed='';
const listeners=new Set<()=>void>();
const subscribe=(listener:()=>void)=>{listeners.add(listener);return()=>{listeners.delete(listener);};};
export function observeRelease(headers:Headers){
 const value=headers.get(RELEASE_HEADER);
 if(!value||(!newerRelease(value)&&value!==OFFICE_RELEASE))return;
 if(observed&&value!==observed&&!newerRelease(value,observed))return;
 if(value!==observed){observed=value;listeners.forEach(listener=>listener());}
}
export default function ReleaseStatus({busy}:{busy:boolean}){
 const latest=useSyncExternalStore(subscribe,()=>observed,()=>''),update=newerRelease(latest);
 return <section className="release-status" aria-label="Office version">
  <div className="setting-row"><span>Version</span><b>Bucky {OFFICE_RELEASE} <small>(ALPHA)</small></b></div>
  <div className={`release-state ${update?'available':''}`} role="status">{update?<ArrowUpCircle size={14}/>:latest?<CheckCircle2 size={14}/>:null}<span>{update?`Update available · Bucky ${latest}`:latest?'Latest version':'Checking version…'}</span></div>
  {update&&<><button type="button" className="settings-action" disabled={busy} onClick={()=>{if(!busy&&!document.querySelector('dialog[open]'))window.location.reload();}}><ArrowUpCircle size={16}/>Load update</button><p className="release-hint">{busy?'Finish or clear your drafts and pending actions first.':'Reloads the office and asks for both access keys.'}</p></>}
 </section>;
}
