'use client';
import {useEffect,useRef,useState,type CSSProperties} from 'react';
import {ArrowUpRight,CalendarDays,Check,CheckSquare2,ChevronLeft,BriefcaseBusiness} from 'lucide-react';
import {boardAgendaNotes,boardDateLabel,boardNoteTime,boardSyncLabel,type BoardData,type BoardNote,type BoardUpdateInput} from '../lib/board-view';
import styles from './OfficeBoard.module.css';
import {BOARD_HEIGHT_KEY,BOARD_TABS_KEY,BOARD_TABS,boardTabOrder,moveBoardTab,boardHeightBounds,clampBoardHeight,savedBoardHeight} from '../lib/quick-board-layout.mjs';
export type BoardTab='calendar'|'opportunities'|'tasks'|'notes';
const tabs=[{id:'calendar',label:'Calendar',icon:CalendarDays},{id:'opportunities',label:'Opps',icon:BriefcaseBusiness},{id:'tasks',label:'Tasks',icon:CheckSquare2}] as const;
const opportunityStatus:Record<string,string>={active_direct:'Active',active_joint:'Joint account',referral_pipeline:'Referral',deferred_nurture:'Deferred',routing_or_verification_hold:'Verification hold',warm_outcome_check:'Outcome check',closed_or_excluded:'Closed / excluded'};
export default function OfficeBoard({data,error,busyIds,onOpen,onUpdate,hidden=false,expanded,onExpandedChange,preferenceError,overChat=false}:{data:BoardData|null;error?:string|null;busyIds:ReadonlySet<string>;onOpen:(tab:BoardTab,noteId?:string)=>void;onUpdate:(input:BoardUpdateInput)=>Promise<BoardNote>;hidden?:boolean;expanded:boolean;onExpandedChange:(expanded:boolean)=>void;preferenceError?:string;overChat?:boolean}){
 const [tab,setTab]=useState<BoardTab>('calendar'),[saveError,setSaveError]=useState('');
 const [bounds,setBounds]=useState(()=>boardHeightBounds(1440,900)),[height,setHeight]=useState<number|null>(null),[heightError,setHeightError]=useState('');
 const drag=useRef<{y:number;height:number;previous:number|null}|null>(null);
 const [tabOrder,setTabOrder]=useState<string[]>(()=>[...BOARD_TABS]),[tabPreview,setTabPreview]=useState<string[]|null>(null),[tabMessage,setTabMessage]=useState('');
 const tabDrag=useRef<{id:string;y:number;pointerId:number;order:string[];centers:number[];target:number;moving:boolean}|null>(null),tabNav=useRef<HTMLElement>(null),ignoreClick=useRef(0);
 useEffect(()=>{
  const resize=()=>setBounds(boardHeightBounds(innerWidth,innerHeight));resize();
  try{setHeight(savedBoardHeight(localStorage.getItem(BOARD_HEIGHT_KEY)));}catch{setHeightError('Sidebar height cannot be saved on this device.');}
  window.addEventListener('resize',resize);return()=>window.removeEventListener('resize',resize);
 },[]);
 useEffect(()=>{
  const load=()=>{try{setTabOrder(boardTabOrder(localStorage.getItem(BOARD_TABS_KEY)));}catch{setTabMessage('Tab order cannot be saved on this device.');}};load();
  const changed=(event:StorageEvent)=>{if(event.key===BOARD_TABS_KEY||event.key===null){tabDrag.current=null;setTabPreview(null);load();}};
  const cancel=()=>{tabDrag.current=null;setTabPreview(null);};
  window.addEventListener('storage',changed);window.addEventListener('blur',cancel);return()=>{window.removeEventListener('storage',changed);window.removeEventListener('blur',cancel);};
 },[]);
 function saveTabOrder(next:string[]){try{localStorage.setItem(BOARD_TABS_KEY,JSON.stringify(next));setTabOrder(next);setTabMessage('Sidebar tab order saved on this device.');}catch{setTabMessage('Tab order could not be saved. Previous order kept.');}setTabPreview(null);}
 const actualHeight=clampBoardHeight(height,bounds);
 function saveHeight(next:number){setHeight(next);try{localStorage.setItem(BOARD_HEIGHT_KEY,String(next));setHeightError('');}catch{setHeightError('This height applies until the page closes.');}}
 if(hidden)return null;
 const tasks=data?.notes.filter(n=>n.source==='manual'&&(n.date===data.day||!n.done&&!!n.date&&n.date<data.day)).sort((a,b)=>Number(a.done)-Number(b.done)||(a.date||'').localeCompare(b.date||'')||a.createdAt.localeCompare(b.createdAt))||[];
 const meetings=data?boardAgendaNotes(data,data.day):[];
 const deals=[...(data?.opportunities?.records||[])].sort((a,b)=>{const rank=(category:string)=>['active_direct','active_joint'].includes(category)?0:category==='referral_pipeline'?1:2;return rank(a.category)-rank(b.category);});
 const activeCount=deals.filter(r=>['active_direct','active_joint'].includes(r.category)).length,referralCount=deals.filter(r=>r.category==='referral_pipeline').length,sourceSync=data?.opportunities?.sourceSync;
 const checked=sourceSync?.checkedAt&&Number.isFinite(Date.parse(sourceSync.checkedAt))?new Intl.DateTimeFormat('en-SG',{timeZone:'Asia/Singapore',day:'numeric',month:'short',hour:'2-digit',minute:'2-digit',hour12:false}).format(new Date(sourceSync.checkedAt))+' SGT':null;
 const source=tab==='calendar'?(data?boardSyncLabel(data.calendar):'Calendar unavailable'):tab==='opportunities'?(sourceSync?`${sourceSync.status==='current'?'Source checked':sourceSync.status==='error'?'Source check failed · last good':'Source overdue · last good'} ${checked||'not yet available'}`:data?.opportunities?`Manager snapshot · ${data.opportunities.asOfDate}`:'No published opportunity snapshot'):'Manual tasks · Done changes this board only';
 async function done(note:BoardNote){if(busyIds.has(note.id))return;setSaveError('');try{await onUpdate({id:note.id,version:note.version,patch:{done:!note.done}});}catch(e){setSaveError(e instanceof Error?e.message:'Could not save. Open the board to retry.');}}
 return <aside className={`${styles.quick} ${expanded?styles.expanded:styles.collapsed}`} style={{'--board-height':`${actualHeight}px`,'--board-top':`${bounds.top}px`,zIndex:overChat?21:11} as CSSProperties} aria-label="Daily board quick view" data-office-board>
  <section className={styles.panel} id="office-quick-board">
   <header><div><strong>{tab==='opportunities'?'Opportunities':tab==='tasks'?'Tasks':'Calendar'}</strong><span>{tab==='opportunities'?`${activeCount} active · ${referralCount} referrals`:`${data?boardDateLabel(data.day):'Today'} · SGT`}</span></div><button className={styles.collapse} type="button" aria-label="Collapse quick board" onClick={()=>onExpandedChange(false)}><ChevronLeft size={18}/></button></header>
   <div className={styles.list} aria-live="off">
    {(error||saveError||preferenceError||heightError)&&<p role="status" className={styles.error}>{saveError||error||preferenceError||heightError}</p>}
    {tab==='opportunities'?<>{deals.map(r=><button type="button" className={styles.card} key={r.id} onClick={()=>onOpen('opportunities')}><small>{r.engagementTier==='tier1'?'Tier 1 · ':r.engagementTier==='tier2'?'Tier 2 · ':''}{opportunityStatus[r.category]||r.category}</small><strong>{r.account}</strong><span>{r.tags.bell?'Attention · ':r.tags.star?'Starred · ':''}{r.nextAction||r.stage}</span></button>)}{!deals.length&&<p className={styles.empty}>{data?.opportunities?'No opportunities on the board.':'No source snapshot yet.'}</p>}</>:<>{(tab==='tasks'?tasks:meetings).map(n=><article key={n.id} className={`${styles.card} ${n.done?styles.done:''}`}><button type="button" className={styles.content} onClick={()=>onOpen(tab,n.id)}><small>{tab==='tasks'?(/\n\nWaiting(?: ·|\n)/.test(n.body)?'Waiting':n.date!==data?.day?'Open from '+n.date:'Today'):`${n.date===data?.day?'Today':n.date?boardDateLabel(n.date):'Undated'} · ${boardNoteTime(n)}`}</small><strong>{n.title}</strong>{n.email&&<span>Email {n.email.kind==='availability_review'?'review':'follow-up'}</span>}</button>{tab==='tasks'&&<button type="button" className={styles.doneButton} aria-label={`${n.done?'Reopen':'Mark done'}: ${n.title}`} disabled={busyIds.has(n.id)} aria-pressed={n.done} onClick={()=>void done(n)}><Check size={14}/>{n.done?'Done':'Mark done'}</button>}</article>)}{!(tab==='tasks'?tasks:meetings).length&&<p className={styles.empty}>{tab==='tasks'?'No tasks on the board. Add one to get started.':data?.calendar.status==='current'?'Nothing scheduled today.':'Waiting for a calendar snapshot.'}</p>}</>}
   </div>
   <footer><span title={source}>{source}</span><button type="button" onClick={()=>onOpen(tab)}>Open board<ArrowUpRight size={14}/></button></footer>
   <div role="separator" tabIndex={0} aria-label="Resize sidebar height" aria-orientation="horizontal" aria-controls="office-quick-board" aria-valuemin={bounds.min} aria-valuemax={bounds.max} aria-valuenow={actualHeight} aria-valuetext={`${actualHeight} pixels tall`} title="Drag to resize · Arrow keys to adjust · Home to reset" className={styles.resize}
    onPointerDown={event=>{if(event.button!==0)return;event.preventDefault();event.currentTarget.focus();drag.current={y:event.clientY,height:actualHeight,previous:height};event.currentTarget.setPointerCapture(event.pointerId);}}
    onPointerMove={event=>{if(drag.current)setHeight(clampBoardHeight(drag.current.height+event.clientY-drag.current.y,bounds));}}
    onPointerUp={event=>{if(!drag.current)return;saveHeight(clampBoardHeight(drag.current.height+event.clientY-drag.current.y,bounds));drag.current=null;event.currentTarget.releasePointerCapture(event.pointerId);}}
    onPointerCancel={()=>{if(drag.current)setHeight(drag.current.previous);drag.current=null;}}
    onLostPointerCapture={()=>{drag.current=null;}}
    onDoubleClick={()=>saveHeight(bounds.min)}
    onKeyDown={event=>{let next:number;if(event.key==='ArrowDown')next=actualHeight+24;else if(event.key==='ArrowUp')next=actualHeight-24;else if(event.key==='Home')next=bounds.min;else if(event.key==='End')next=bounds.max;else return;event.preventDefault();saveHeight(clampBoardHeight(next,bounds));}}><span aria-hidden="true"/></div>
  </section>
  <nav ref={tabNav} className={styles.tabs} aria-label="Quick board views" onPointerMove={event=>{const d=tabDrag.current;if(!d||d.pointerId!==event.pointerId)return;if(!d.moving&&Math.abs(event.clientY-d.y)<8)return;if(!d.moving){d.moving=true;event.currentTarget.setPointerCapture(event.pointerId);}event.preventDefault();let target=0;for(let i=1;i<d.centers.length;i++)if(Math.abs(event.clientY-d.centers[i])<Math.abs(event.clientY-d.centers[target]))target=i;d.target=target;setTabPreview(moveBoardTab(d.order,d.id,target));}}
   onPointerUp={event=>{const d=tabDrag.current;if(!d||d.pointerId!==event.pointerId)return;tabDrag.current=null;if(d.moving){ignoreClick.current=Date.now()+600;saveTabOrder(moveBoardTab(d.order,d.id,d.target));}if(event.currentTarget.hasPointerCapture(event.pointerId))event.currentTarget.releasePointerCapture(event.pointerId);}}
   onPointerCancel={()=>{if(tabDrag.current?.moving)ignoreClick.current=Date.now()+600;tabDrag.current=null;setTabPreview(null);}}
   onLostPointerCapture={event=>{if(event.target===event.currentTarget){tabDrag.current=null;setTabPreview(null);}}}>{(tabPreview||tabOrder).map(tabId=>{const t=tabs.find(t=>t.id===tabId)!;return <button key={t.id} type="button" data-board-tab={t.id} aria-label={`Quick ${t.id==='opportunities'?'Opportunities':t.label}`} aria-keyshortcuts="Alt+ArrowUp Alt+ArrowDown" title="Drag to reorder · Alt + Up / Down" aria-pressed={tab===t.id} aria-expanded={expanded&&tab===t.id} aria-controls="office-quick-board" className={tabPreview&&tabDrag.current?.id===t.id?styles.movingTab:''}
   onPointerDown={event=>{if(event.button!==0||!event.isPrimary)return;const buttons=[...tabNav.current!.querySelectorAll<HTMLElement>('[data-board-tab]')];tabDrag.current={id:t.id,y:event.clientY,pointerId:event.pointerId,order:[...tabOrder],centers:buttons.map(b=>{const r=b.getBoundingClientRect();return r.top+r.height/2;}),target:tabOrder.indexOf(t.id),moving:false};event.currentTarget.focus();}}
   onKeyDown={event=>{if(event.key==='Escape'&&tabDrag.current){event.preventDefault();ignoreClick.current=Date.now()+600;tabDrag.current=null;setTabPreview(null);return;}if(event.altKey&&!event.metaKey&&!event.ctrlKey&&['ArrowUp','ArrowDown'].includes(event.key)){event.preventDefault();saveTabOrder(moveBoardTab(tabOrder,t.id,tabOrder.indexOf(t.id)+(event.key==='ArrowUp'?-1:1)));}}}
   onClick={event=>{if(event.detail&&Date.now()<ignoreClick.current){event.preventDefault();return;}setTab(t.id);onExpandedChange(true);}}><t.icon size={18}/><span>{t.label}</span></button>;})}</nav>
  <span className={styles.srOnly} role="status">{tabMessage}</span>
 </aside>;
}
