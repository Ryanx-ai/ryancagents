'use client';
import {useEffect,useId,useRef,useState} from 'react';
import {LoaderCircle,X} from 'lucide-react';
import type {PipelineRecord} from '../lib/pipeline.mjs';
import type {PipelineEditInput,PipelineEditStage} from '../lib/pipeline-edits.mjs';
import {PIPELINE_STAGES,pipelineStage} from '../lib/pipeline-view';
import styles from './PipelineEditForm.module.css';
export type PipelineFormRequest=PipelineEditInput;
export default function PipelineEditForm({record,onSubmit,onClose,online}:{record:PipelineRecord|null;onSubmit:(input:PipelineFormRequest)=>Promise<void>;onClose:()=>void;online:boolean}){
 const dialog=useRef<HTMLDialogElement>(null),savedRequest=useRef<PipelineFormRequest|null>(null),id=useId();
 const [company,setCompany]=useState(''),[contact,setContact]=useState(''),[email,setEmail]=useState(''),[website,setWebsite]=useState('');
 const [stage,setStage]=useState(record?pipelineStage(record.stage)==='Other'?'':pipelineStage(record.stage):'Scheduled');
 const [saving,setSaving]=useState(false),[error,setError]=useState(''),[retry,setRetry]=useState(false);
 useEffect(()=>{const el=dialog.current,trigger=document.activeElement instanceof HTMLElement?document.activeElement:null;el?.showModal();return()=>{el?.close();trigger?.isConnected&&trigger.focus({preventScroll:true});};},[]);
 async function submit(event:React.FormEvent){
  event.preventDefault();if(saving||!stage||!record&&!company.trim())return;
  const requestId=new Date().toISOString().slice(0,10).replaceAll('-','')+'-'+crypto.randomUUID();
  const input=savedRequest.current||(record?{requestId,kind:'stage' as const,recordId:record.id,expectedStage:record.stage,expectedSourceCheckedAt:record.sourceCheckedAt,stage:stage as PipelineEditStage}:{requestId,kind:'add_company' as const,company:company.trim(),contact:contact.trim()||null,email:email.trim()||null,website:website.trim()||null,stage:stage as PipelineEditStage});
  savedRequest.current=input;setSaving(true);setError('');
  try{await onSubmit(input);onClose();}catch(cause){const status=(cause as {status?:number})?.status;setError(cause instanceof Error?cause.message:'Could not confirm the request.');if(status&&status>=400&&status<500&&status!==408&&status!==429){savedRequest.current=null;setRetry(false);}else setRetry(true);}finally{setSaving(false);}
 }
 return <dialog ref={dialog} className={styles.dialog} aria-labelledby={id} onCancel={e=>{e.preventDefault();if(!saving)onClose();}} onKeyDownCapture={e=>{if(e.key==='Escape'){e.preventDefault();e.stopPropagation();if(!saving)onClose();}}}>
  <header><div><h2 id={id}>{record?'Edit pipeline stage':'Add company'}</h2><p>{record?.company||'Contact Map → Pipeline'}</p></div><button type="button" aria-label="Close pipeline editor" disabled={saving} onClick={onClose}><X size={19}/></button></header>
  <form onSubmit={submit}>
   <fieldset disabled={saving||retry}>
    {!record&&<><label>Company<input required maxLength={240} autoFocus value={company} onChange={e=>setCompany(e.target.value)} placeholder="Company name"/></label><label>Website <span>optional</span><input type="url" maxLength={500} value={website} onChange={e=>setWebsite(e.target.value)} placeholder="https://…"/></label><div className={styles.pair}><label>Contact <span>optional</span><input maxLength={240} value={contact} onChange={e=>setContact(e.target.value)}/></label><label>Email <span>optional</span><input type="email" maxLength={320} value={email} onChange={e=>setEmail(e.target.value)}/></label></div></>}
    <label>Stage<select required autoFocus={!!record} value={stage} onChange={e=>setStage(e.target.value)}><option value="" disabled>Choose stage</option>{PIPELINE_STAGES.map(s=><option key={s}>{s}</option>)}</select></label>
   </fieldset>
   <p className={styles.hint}>Network will check the Contact Map, update it and fill in verified details. The shared Pipeline Tracker stays unchanged.</p>
   <p className={styles.hint}>{online?'Queued for Network on your connected Mac.':'Saved to the queue until your Mac is online.'} HQ shows the change as applied only after source verification. A stage choice does not confirm a meeting, invoice or payment.</p>
   {error&&<p role="alert" className={styles.error}>{error}{retry?' Retry sends the same request. Check pending changes before starting another.':''}</p>}
   <footer><button type="button" disabled={saving} onClick={onClose}>Close</button><button type="submit" disabled={saving||!stage||!record&&!company.trim()}>{saving?<><LoaderCircle size={15} className="spin"/>Queuing…</>:retry?'Retry same request':record?'Queue stage change':'Queue company'}</button></footer>
  </form>
 </dialog>;
}
