'use client';
import {useState,useRef,useEffect} from 'react';
import {Star,Bell,ArrowUpRight,Plus,Pencil,Trash2,Search,RefreshCw} from 'lucide-react';
import type {Opportunity,OpportunityView,OpportunityTagInput,OpportunityEditInput,OpportunityFields} from '../lib/board-opportunities.mjs';
import styles from './BoardOpportunities.module.css';
const labels:Record<string,string>={active_direct:'Active',active_joint:'Joint account',warm_outcome_check:'Outcome check',referral_pipeline:'Referral',deferred_nurture:'Deferred',routing_or_verification_hold:'Verification hold'};
const active=(r:Opportunity)=>['active_direct','active_joint'].includes(r.category);
const empty:OpportunityFields={account:'',contact:'',email:'',stage:'Discussion',nextAction:'',nextActionDate:null};
const fieldsOf=(r:Opportunity):OpportunityFields=>({account:r.account,contact:r.contact,email:r.email,stage:r.stage,nextAction:r.nextAction,nextActionDate:r.nextActionDate});
const newId=()=>`opp_${Array.from(crypto.getRandomValues(new Uint8Array(20)),n=>n.toString(16).padStart(2,'0')).join('')}`;
type EditorAction={type:'new'}|{type:'edit';record:Opportunity}|{type:'delete';record:Opportunity}|{type:'cancel'};
function dateValue(value:string|null){return !value?'':/^\d{4}-\d{2}-\d{2}$/.test(value)?value:new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Singapore',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(value));}
function due(value:string){return /^\d{4}-\d{2}-\d{2}$/.test(value)?value:new Intl.DateTimeFormat('en-SG',{timeZone:'Asia/Singapore',dateStyle:'medium',timeStyle:'short'}).format(new Date(value));}
export default function BoardOpportunities({data,onTag,onEdit,onRefresh,onEditorStateChange}:{data?:OpportunityView;onRefresh:()=>void|Promise<void>;onTag:(input:OpportunityTagInput)=>Promise<void>;onEdit?:(input:OpportunityEditInput)=>Promise<void>;onEditorStateChange?:(state:{dirty:boolean;busy:boolean})=>void}){
 const [query,setQuery]=useState(''),[busy,setBusy]=useState<string|null>(null),[error,setError]=useState('');
 const [editor,setEditor]=useState<{id:string;version?:string;fields:OpportunityFields;initial:OpportunityFields}|null>(null),[deleting,setDeleting]=useState<{id:string;version:string;account:string}|null>(null),[pendingAction,setPendingAction]=useState<EditorAction|null>(null);
 const lock=useRef(false),records=data?.records||[],term=query.trim().toLocaleLowerCase();
 const editorStateCallback=useRef(onEditorStateChange);editorStateCallback.current=onEditorStateChange;
 const dirty=!!editor&&(Object.keys(empty) as (keyof OpportunityFields)[]).some(key=>editor.fields[key]!==editor.initial[key]);
 useEffect(()=>{editorStateCallback.current?.({dirty,busy:busy!==null});},[dirty,busy]);
 useEffect(()=>()=>editorStateCallback.current?.({dirty:false,busy:false}),[]);
 useEffect(()=>{if(!dirty)return;const warn=(event:BeforeUnloadEvent)=>{event.preventDefault();event.returnValue='';};window.addEventListener('beforeunload',warn);return()=>window.removeEventListener('beforeunload',warn);},[dirty]);
 const matches=(r:Opportunity)=>!term||[r.account,r.contact,r.email,r.stage,r.nextAction,labels[r.category],r.tags.star?'starred':'',r.tags.bell?'attention':''].some(v=>v?.toLocaleLowerCase().includes(term));
 const rows=records.filter(matches),activeRows=rows.filter(active),otherRows=rows.filter(r=>!active(r)),activeCount=records.filter(active).length;
 async function save(id:string,action:()=>Promise<void>,success?:()=>void){if(lock.current)return;lock.current=true;setBusy(id);setError('');try{await action();success?.();}catch(e){setError(e instanceof Error?e.message:'Could not save. Your changes are still here.');}finally{lock.current=false;setBusy(null);}}
 function applyAction(action:EditorAction){
  setPendingAction(null);setDeleting(null);setError('');
  if(action.type==='cancel'){setEditor(null);return;}
  if(action.type==='delete'){setEditor(null);setDeleting({id:action.record.id,version:action.record.editVersion,account:action.record.account});return;}
  const record=action.type==='edit'?action.record:null,fields=record?fieldsOf(record):{...empty};
  setEditor({id:record?.id||newId(),...(record?{version:record.editVersion}:{}),fields,initial:{...fields}});
 }
 function requestAction(action:EditorAction){if(lock.current)return;if(dirty){setPendingAction(action);return;}applyAction(action);}
 const change=(key:keyof OpportunityFields,value:string|null)=>setEditor(current=>current?{...current,fields:{...current.fields,[key]:value}}:current);
 function row(r:Opportunity){return <li key={r.id}>
  <div className={styles.heading}><div><h4>{r.account}</h4><p>{!active(r)||r.category==='active_joint'?`${labels[r.category]} · `:''}{r.stage}</p></div><div className={styles.tags}>{(['star','bell'] as const).map(t=><button key={t} type="button" disabled={busy!==null} aria-pressed={r.tags[t]} aria-label={`${t==='star'?'Star':'Needs my attention'}: ${r.account}`} onClick={()=>void save(r.id,()=>onTag({id:r.id,version:r.tags.version,tag:t,value:!r.tags[t]}))}>{t==='star'?<Star size={17}/>:<Bell size={17}/>}</button>)}</div></div>
  {(r.contact||r.email)&&<p className={styles.contact}>{r.contact}{r.contact&&r.email?' · ':''}{r.email}</p>}
  <p><strong>Next:</strong> {r.nextAction||'Add your next action'}{r.nextActionDate&&<span> · {due(r.nextActionDate)} SGT</span>}</p>
  <div className={styles.rowActions}><span className={styles.origin}>{r.sourceKind==='manual'?'Manual entry':r.sourceKind==='retained'?'Prior snapshot · manual changes kept':r.manuallyEdited?'Your edits saved':'Manager snapshot'}</span>{onEdit&&<><button type="button" disabled={busy!==null||!r.editVersion} aria-label={`Edit ${r.account}`} onClick={()=>requestAction({type:'edit',record:r})}><Pencil size={14}/> Edit</button><button type="button" disabled={busy!==null||!r.editVersion} aria-label={`Delete ${r.account} from board`} onClick={()=>requestAction({type:'delete',record:r})}><Trash2 size={14}/> Delete</button></>}</div>
  {deleting?.id===r.id&&<div className={styles.confirm}><p>Remove {deleting.account} from this board? Source emails and CRM history stay intact.</p><div><button type="button" className="subtle-button" disabled={busy!==null} onClick={()=>setDeleting(null)}>Cancel</button><button type="button" className={styles.deleteButton} disabled={busy!==null} onClick={()=>void save(r.id,()=>onEdit!({op:'delete',id:deleting.id,version:deleting.version}),()=>setDeleting(null))}>{busy===r.id?'Removing…':'Remove from board'}</button></div></div>}
  {(r.lastInteraction||r.rsvp||r.limits||r.freshness||r.links.length>0)&&<details><summary>Follow-up details & sources</summary>{r.lastInteraction&&<p>{r.lastInteraction}</p>}{r.rsvp&&<p>{r.rsvp}</p>}{r.limits&&<p>{r.limits}</p>}<p className={styles.help}>{r.freshness}</p><div className={styles.links}>{r.links.map((link,i)=><a key={i} href={link.url} target="_blank" rel="noopener noreferrer">{link.label}<ArrowUpRight size={13}/></a>)}</div></details>}
 </li>;}
 return <section className={styles.panel} aria-label="Opportunities inventory">
  <header className={styles.header}><div><h3>{activeCount} active {activeCount===1?'opportunity':'opportunities'}</h3><p>{data&&data.snapshotAvailable!==false?<>Manager snapshot · <time dateTime={data.asOfDate}>{data.asOfDate}</time> SGT</>:'No Manager snapshot published yet'}</p></div>{onEdit&&<button className="primary-button" type="button" disabled={busy!==null} onClick={()=>requestAction({type:'new'})}><Plus size={16}/> Add</button>}</header>
  <div className={styles.searchRow}><label className={styles.search}><Search size={16}/><input type="search" aria-label="Search opportunities" placeholder="Search accounts, contacts, next actions…" value={query} onChange={e=>setQuery(e.target.value)}/></label><button type="button" className={styles.refresh} title="Reload published snapshot" aria-label="Reload published snapshot" onClick={()=>void onRefresh()}><RefreshCw size={16}/></button></div>
  <p className={styles.help}>Star = priority · Bell = attention. Edits stay on your board across snapshot updates.</p>
  {data?.cutoff&&<details className={styles.source}><summary>Source freshness</summary><p>{data.cutoff}</p><p>Reload checks the latest published snapshot; it does not ask an agent to research again. Board actions do not send, schedule, notify or change the CRM.</p></details>}
  {error&&<p role="alert" className={styles.error}>{error}</p>}
  {pendingAction&&<div className={styles.confirm} role="alertdialog" aria-label="Discard opportunity changes?"><p>You have unsaved opportunity changes.</p><div><button type="button" className="subtle-button" onClick={()=>setPendingAction(null)}>Keep editing</button><button type="button" className={styles.deleteButton} onClick={()=>applyAction(pendingAction)}>Discard changes</button></div></div>}
  {editor&&onEdit&&<form className={styles.editor} aria-label={editor.version?'Edit opportunity':'Add opportunity'} onSubmit={e=>{e.preventDefault();const input:OpportunityEditInput=editor.version?{op:'edit',id:editor.id,version:editor.version,fields:editor.fields}:{op:'create',id:editor.id,fields:editor.fields};void save(editor.id,()=>onEdit(input),()=>{setEditor(null);setPendingAction(null);});}}>
   <h4>{editor.version?'Edit opportunity':'Add opportunity'}</h4>
   <label>Account<input disabled={busy!==null} autoFocus required maxLength={240} value={editor.fields.account} onChange={e=>change('account',e.target.value)}/></label>
   <div className={styles.fieldPair}><label>Contact<input disabled={busy!==null} maxLength={2000} value={editor.fields.contact} onChange={e=>change('contact',e.target.value)}/></label><label>Email<input disabled={busy!==null} type="text" inputMode="email" maxLength={2000} value={editor.fields.email} onChange={e=>change('email',e.target.value)}/></label></div>
   <label>Stage<input disabled={busy!==null} maxLength={2000} value={editor.fields.stage} onChange={e=>change('stage',e.target.value)}/></label>
   <label>Next action<textarea disabled={busy!==null} rows={2} maxLength={2000} value={editor.fields.nextAction} onChange={e=>change('nextAction',e.target.value)}/></label>
   <label>Follow-up date (optional, Singapore)<input disabled={busy!==null} type="date" value={dateValue(editor.fields.nextActionDate)} onChange={e=>change('nextActionDate',e.target.value||null)}/></label>
   <p className={styles.help}>Manual planning only. This does not schedule a follow-up or grant send approval.</p>
   <div className={styles.editorActions}><button type="button" className="subtle-button" disabled={busy!==null} onClick={()=>requestAction({type:'cancel'})}>Cancel</button><button type="submit" className="primary-button" disabled={busy!==null}>{busy===editor.id?'Saving…':'Save opportunity'}</button></div>
  </form>}
  {activeRows.length>0?<ul className={styles.rows}>{activeRows.map(row)}</ul>:<p>{term?'No active opportunities match your search.':'No active opportunities. Add one to plan your next conversation.'}</p>}
  {otherRows.length>0&&<details className={styles.other} open={!!term}><summary>{otherRows.length} other {otherRows.length===1?'relationship':'relationships'} · referrals, holds & outcomes</summary><ul className={styles.rows}>{otherRows.map(row)}</ul></details>}
 </section>;
}
