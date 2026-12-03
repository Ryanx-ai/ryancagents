'use client';
import {Fragment,useId,useMemo,useState} from 'react';
import {ArrowUpRight,ChevronDown,RefreshCw,Search} from 'lucide-react';
import type {PipelineView} from '../lib/pipeline.mjs';
import {pipelineChecked,pipelineDate,pipelineMoney,pipelineStatus} from '../lib/pipeline-view';
import styles from './PipelineTracker.module.css';

export default function PipelineTracker({data,loading,error,onRefresh,demo=false}:{data:PipelineView|null;loading:boolean;error?:string|null;onRefresh:()=>void|Promise<void>;demo?:boolean}){
 const [search,setSearch]=useState(''),[expanded,setExpanded]=useState<string|null>(null),id=useId();
 const rows=useMemo(()=>{const query=search.trim().toLocaleLowerCase();return (data?.records||[]).filter(r=>!query||[r.company,r.contact,r.email,r.stage,r.quote.reference,r.invoice.reference,r.nextAction.text,r.nextAction.owner].filter(Boolean).join(' ').toLocaleLowerCase().includes(query));},[data,search]);
 return <div className={styles.root} role="tabpanel" id="pipeline-tracker-panel" aria-labelledby="pipeline-tracker-tab">
  <div className={styles.toolbar}><label className={styles.search}><Search size={16}/><input aria-label="Search pipeline" placeholder="Company, contact or stage" value={search} onChange={e=>setSearch(e.target.value)}/></label><span className={styles.count}>{rows.length}{search&&data?` / ${data.records.length}`:''} accounts</span><button className={styles.refresh} type="button" aria-label="Reload published pipeline" title="Reload the published tracker" disabled={loading||demo} onClick={()=>void onRefresh()}><RefreshCw size={16} className={loading?styles.spin:''}/><span>Refresh</span></button></div>
  {(error||data?.lastError)&&<p role="status" className={styles.warning}>{error||data?.lastError} {data?'Showing the last saved records.':''}</p>}
  {data?<details className={styles.coverage}><summary>Source checked {pipelineChecked(data.sourceCheckedAt)}{data.sourceStatus==='partial'?' · Partial':''}</summary><div className={styles.coverageBody}><p>Updates after Pipeline Ryan publishes. Refresh reloads the saved tracker.</p>{data.sourceStatus==='partial'&&<p>Partial source check. Each account shows its own check time; earlier records are retained.</p>}{data.limitations.length>0&&<ul>{data.limitations.map((text,i)=><li key={i}>{text}</li>)}</ul>}</div></details>:<p className={styles.freshness}>Awaiting Pipeline Ryan’s first source check.</p>}
  <p className={styles.swipe}>Swipe for columns · Tap a company for details</p>
  <div className={styles.scroll} tabIndex={0} aria-label="Pipeline tracker grid">
   <table className={styles.table}><caption className={styles.srOnly}>Source-backed pipeline. Unknown amounts are not zero. Quotation, invoice and payment statuses are separate.</caption><colgroup><col className={styles.companyCol}/><col className={styles.stageCol}/><col/><col/><col/><col/></colgroup>
    <thead><tr><th scope="col">Company / contact</th><th scope="col">Stage</th><th scope="col">Proposal / quotation</th><th scope="col">Value</th><th scope="col">Invoice</th><th scope="col">Next action</th></tr></thead>
    <tbody>{rows.map((r,index)=>{const open=expanded===r.id,detailId=`${id}-detail-${index}`;return <Fragment key={r.id}><tr className={open?styles.selected:''}>
     <th scope="row"><button className={styles.companyButton} type="button" aria-expanded={open} aria-controls={detailId} onClick={()=>setExpanded(open?null:r.id)}><ChevronDown size={15} className={open?styles.openChevron:''}/><span>{r.company}</span></button><span className={styles.contact}>{r.contact||'Contact not recorded'}</span>{r.email&&<span className={styles.email}>{r.email}</span>}</th>
     <td><span className={styles.stage}>{r.stage}</span></td>
     <td><strong>{pipelineStatus(r.quote.status)}</strong>{r.quote.reference&&<span>{r.quote.reference}</span>}<dl><div><dt>Sent</dt><dd>{pipelineDate(r.quote.sentAt)}</dd></div><div><dt>Follow-up</dt><dd>{pipelineDate(r.quote.followUpAt)}</dd></div></dl></td>
     <td><dl className={styles.money}><div><dt>Total contract value</dt><dd>{pipelineMoney(r.quote.tcv,r.quote.currency)}</dd></div><div><dt>Customer payable</dt><dd>{pipelineMoney(r.quote.customerPayable,r.quote.currency)}</dd></div></dl></td>
     <td><strong>{pipelineStatus(r.invoice.status)}</strong>{r.invoice.reference&&<span>{r.invoice.reference}</span>}<dl><div><dt>Due</dt><dd>{pipelineDate(r.invoice.dueAt)}</dd></div><div><dt>Outstanding</dt><dd className={styles.amount}>{pipelineMoney(r.invoice.outstanding,r.invoice.currency)}</dd></div></dl></td>
     <td className={styles.next}><strong>{r.nextAction.text||'Not recorded'}</strong><span>{r.nextAction.owner||'Owner not recorded'}</span><span>{pipelineDate(r.nextAction.dueAt)}</span></td>
    </tr>{open&&<tr className={styles.detailsRow}><td colSpan={6}><section id={detailId} className={styles.details} aria-label={`${r.company} details`}><div><h3>Account details</h3><p>{r.details||'No additional details recorded.'}</p></div><div><h3>Sources</h3><ul>{r.sources.map((source,i)=><li key={i}>{source.url?<a href={source.url} target="_blank" rel="noopener noreferrer">{source.label}<ArrowUpRight size={13}/></a>:<strong>{source.label}</strong>}<small>{source.ref}</small><small>Checked {pipelineChecked(source.checkedAt)}{source.kind==='file'?' · Local file on office Mac':''}</small></li>)}</ul></div><p className={styles.rowChecked}>Account checked {pipelineChecked(r.sourceCheckedAt)}</p></section></td></tr>}</Fragment>;})}</tbody>
   </table>
   {!rows.length&&<div className={styles.empty} role="status">{demo?'Switch off Demo to view the private tracker.':!data?loading?'Loading the published tracker…':'No pipeline snapshot has been published yet.':search?'No matching accounts.':'No accounts in the published source.'}{search&&<button type="button" onClick={()=>setSearch('')}>Clear search</button>}</div>}
  </div>
  <footer className={styles.footer}>Source view · Quotations, invoices and payments are tracked separately.</footer>
 </div>;
}
