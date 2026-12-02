'use client';
import {useState,useRef} from 'react';
import {Star,Bell,ArrowUpRight} from 'lucide-react';
import type {OpportunityView,OpportunityTagInput} from '../lib/board-opportunities.mjs';
import styles from './BoardOpportunities.module.css';
const groups=[['active','Active opportunities'],['warm_outcome_check','Outcome checks'],['referral_pipeline','Referrals'],['deferred_nurture','Deferred'],['routing_or_verification_hold','Verification holds']] as const;
export default function BoardOpportunities({data,onTag,onRefresh}:{data?:OpportunityView;onRefresh:()=>void|Promise<void>;onTag:(input:OpportunityTagInput)=>Promise<void>}){
 const [group,setGroup]=useState('active'),[filter,setFilter]=useState('all'),[busy,setBusy]=useState<string|null>(null),[error,setError]=useState('');const lock=useRef(false);
 if(!data)return <section className={styles.panel}><h3>Active opportunities</h3><p>No Manager snapshot has been published yet.</p></section>;
 const rows=data.records.filter(r=>(group==='active'?['active_direct','active_joint'].includes(r.category):r.category===group)&&(filter==='all'||r.tags[filter as 'star'|'bell']));
 const activeCount=data.records.filter(r=>['active_direct','active_joint'].includes(r.category)).length;
 async function tag(input:OpportunityTagInput){if(lock.current)return;lock.current=true;setBusy(input.id);setError('');try{await onTag(input);}catch(e){setError(e instanceof Error?e.message:'Could not save tag.');}finally{lock.current=false;setBusy(null);}}
 return <section className={styles.panel} aria-label="Opportunities inventory">
  <header><h3>{group==='active'?`${activeCount} active opportunities`:groups.find(g=>g[0]===group)?.[1]}</h3><p>Manager snapshot · <time dateTime={data.asOfDate}>{data.asOfDate}</time> SGT · manual refresh of source required</p><p>{data.cutoff}</p></header>
  <div className={styles.filters}><label>Relationships<select value={group} onChange={e=>setGroup(e.target.value)}>{groups.map(([key,label])=><option key={key} value={key}>{label}</option>)}</select></label><label>Manual tags<select value={filter} onChange={e=>setFilter(e.target.value)}><option value="all">All</option><option value="star">Starred</option><option value="bell">Needs my attention</option></select></label></div>
  <button className="subtle-button" type="button" onClick={()=>void onRefresh()}>Reload published snapshot</button><p className={styles.help}>Star = priority · Bell = needs my attention. Saved across HQ devices. Tags do not send, schedule, notify or change the CRM.</p>
  {error&&<p role="alert" className={styles.error}>{error}</p>}
  {!rows.length&&<p>No relationships match this view.</p>}
  <ul className={styles.rows}>{rows.map(r=><li key={r.id}><div className={styles.heading}><div><h4>{r.account}</h4><p>{r.category==='active_joint'?'Joint account · ':''}{r.stage}</p></div><div className={styles.tags}>{(['star','bell'] as const).map(t=><button key={t} type="button" disabled={busy!==null} aria-pressed={r.tags[t]} aria-label={`${t==='star'?'Star':'Needs my attention'}: ${r.account}`} onClick={()=>void tag({id:r.id,version:r.tags.version,tag:t,value:!r.tags[t]})}>{t==='star'?<Star size={17}/>:<Bell size={17}/>}</button>)}</div></div><p className={styles.contact}>{r.contact}{r.email&&<> · {r.email}</>}</p><p><strong>Next:</strong> {r.nextAction}{r.nextActionDate&&<span> · {/^\d{4}-\d{2}-\d{2}$/.test(r.nextActionDate)?r.nextActionDate:new Intl.DateTimeFormat('en-SG',{timeZone:'Asia/Singapore',dateStyle:'medium',timeStyle:'short'}).format(new Date(r.nextActionDate))} SGT</span>}</p><details><summary>Follow-up details & sources</summary><p>{r.lastInteraction}</p><p>{r.rsvp}</p><p>{r.limits}</p><p className={styles.help}>{r.freshness}</p><div className={styles.links}>{r.links.map((link,i)=><a key={i} href={link.url} target="_blank" rel="noopener noreferrer">{link.label}<ArrowUpRight size={13}/></a>)}</div></details></li>)}</ul>
 </section>;
}
