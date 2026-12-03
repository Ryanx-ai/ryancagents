'use client';
import {useState} from 'react';
import {ArrowUpRight,CalendarDays,Check,CheckSquare2,ChevronLeft,BriefcaseBusiness} from 'lucide-react';
import {boardAgendaNotes,boardDateLabel,boardNoteTime,boardSyncLabel,type BoardData,type BoardNote,type BoardUpdateInput} from '../lib/board-view';
import styles from './OfficeBoard.module.css';
export type BoardTab='calendar'|'opportunities'|'tasks'|'notes';
const tabs=[{id:'calendar',label:'Calendar',icon:CalendarDays},{id:'opportunities',label:'Deals',icon:BriefcaseBusiness},{id:'tasks',label:'Tasks',icon:CheckSquare2}] as const;
export default function OfficeBoard({data,error,busyIds,onOpen,onUpdate,hidden=false}:{data:BoardData|null;error?:string|null;busyIds:ReadonlySet<string>;onOpen:(tab:BoardTab,noteId?:string)=>void;onUpdate:(input:BoardUpdateInput)=>Promise<BoardNote>;hidden?:boolean}){
 const [tab,setTab]=useState<BoardTab>('calendar'),[expanded,setExpanded]=useState(false),[saveError,setSaveError]=useState('');
 if(hidden)return null;
 const tasks=data?.notes.filter(n=>n.source==='manual'&&(n.date===data.day||!n.done&&!!n.date&&n.date<data.day)).sort((a,b)=>Number(a.done)-Number(b.done)||(a.date||'').localeCompare(b.date||'')||a.createdAt.localeCompare(b.createdAt))||[];
 const meetings=data?boardAgendaNotes(data).filter(n=>!n.done||n.date===data.day):[];
 const deals=data?.opportunities?.records.filter(r=>['active_direct','active_joint'].includes(r.category))||[];
 const source=tab==='calendar'?(data?boardSyncLabel(data.calendar):'Calendar unavailable'):tab==='opportunities'?(data?.opportunities?`Manager snapshot · ${data.opportunities.asOfDate}`:'No published deal snapshot'):'Manual tasks · Done changes this board only';
 async function done(note:BoardNote){if(busyIds.has(note.id))return;setSaveError('');try{await onUpdate({id:note.id,version:note.version,patch:{done:!note.done}});}catch(e){setSaveError(e instanceof Error?e.message:'Could not save. Open the board to retry.');}}
 return <aside className={`${styles.quick} ${expanded?styles.expanded:''}`} aria-label="Daily board quick view">
  <section className={styles.panel} id="office-quick-board">
   <header><div><strong>{tab==='opportunities'?`${deals.length} active deals`:tab==='tasks'?'Tasks':'Calendar'}</strong><span>{data?boardDateLabel(data.day):'Today'} · SGT</span></div><button className={styles.collapse} type="button" aria-label="Collapse quick board" onClick={()=>setExpanded(false)}><ChevronLeft size={18}/></button></header>
   <div className={styles.list} aria-live="off">
    {(error||saveError)&&<p role="status" className={styles.error}>{saveError||error}</p>}
    {tab==='opportunities'?<>{deals.map(r=><button type="button" className={styles.card} key={r.id} onClick={()=>onOpen('opportunities')}><small>{r.tags.bell?'Needs attention':r.tags.star?'Priority':r.stage}</small><strong>{r.account}</strong><span>{r.nextAction}</span></button>)}{!deals.length&&<p className={styles.empty}>{data?.opportunities?'No active deals.':'No Manager snapshot yet.'}</p>}</>:<>{(tab==='tasks'?tasks:meetings).map(n=><article key={n.id} className={`${styles.card} ${n.done?styles.done:''}`}><button type="button" className={styles.content} onClick={()=>onOpen(tab,n.id)}><small>{tab==='tasks'?(/\n\nWaiting(?: ·|\n)/.test(n.body)?'Waiting':n.date!==data?.day?'Open from '+n.date:'Today'):`${n.date===data?.day?'Today':n.date?boardDateLabel(n.date):'Undated'} · ${boardNoteTime(n)}`}</small><strong>{n.title}</strong>{n.email&&<span>Email {n.email.kind==='availability_review'?'review':'follow-up'}</span>}</button>{tab==='tasks'&&<button type="button" className={styles.doneButton} aria-label={`${n.done?'Reopen':'Mark done'}: ${n.title}`} disabled={busyIds.has(n.id)} aria-pressed={n.done} onClick={()=>void done(n)}><Check size={14}/>{n.done?'Done':'Mark done'}</button>}</article>)}{!(tab==='tasks'?tasks:meetings).length&&<p className={styles.empty}>{tab==='tasks'?'No tasks on the board. Add one to get started.':data?.calendar.status==='current'?'No upcoming items in the published range.':'Waiting for a calendar snapshot.'}</p>}</>}
   </div>
   <footer><span title={source}>{source}</span><button type="button" onClick={()=>onOpen(tab)}>Open board<ArrowUpRight size={14}/></button></footer>
  </section>
  <nav className={styles.tabs} aria-label="Quick board views">{tabs.map(t=><button key={t.id} type="button" aria-label={`Quick ${t.id==='opportunities'?'Active deals':t.label}`} aria-pressed={tab===t.id} aria-controls="office-quick-board" onClick={()=>{setTab(t.id);setExpanded(true);}}><t.icon size={18}/><span>{t.label}</span></button>)}</nav>
 </aside>;
}
