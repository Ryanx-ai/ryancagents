'use client';
import {memo,useState} from 'react';
import {ArrowUpRight,Check,ChevronRight,RefreshCw,TriangleAlert,MessageSquare,GitBranch,Activity} from 'lucide-react';
import {agents,type AgentId,type AgentState,type Activity as AgentActivity} from '../lib/model';
import {reviewSheetState} from '../lib/completions.mjs';
import {currentAttentionText,type ChatOutput} from '../lib/chat-history.mjs';
import {bulkReviewTargets,type BulkReviewState} from '../lib/bulk-review.mjs';
import {extractMessageLinks} from '../lib/message-links.mjs';
import {normalizeMessageText} from '../lib/message-content.mjs';
import MessageContent from './MessageContent';
import IntegrationLogo,{integrationMeta,type IntegrationName} from './IntegrationLogo';
import './review-sheet.css';

type Completion={id:string;agentId:AgentId;completedAt:string;title:string;result?:string|null;current:boolean;done:boolean;kind?:'completed'|'waiting'};
const services:IntegrationName[]=['gmail','calendar','contacts','sheets','gohighlevel','studio'];
const serviceLabels:Record<string,string>={gmail:'Gmail',calendar:'Calendar',contacts:'Contacts',sheets:'Sheets',gohighlevel:'GHL',studio:'Studio · Mac'};
function timestamp(at:string){return new Intl.DateTimeFormat('en-SG',{timeZone:'Asia/Singapore',day:'numeric',month:'short',hour:'numeric',minute:'2-digit'}).format(new Date(at));}
function preview(text:string){const first=text.trim().split(/\n\s*\n/)[0].replace(/\[([^\]]+)\]\([^)]+\)/g,'$1').replace(/(^|\s)#{1,6}\s/g,'$1').replace(/[*_`]/g,'').replace(/\s+/g,' ');return first.length>240?first.slice(0,237)+'…':first;}
const ResultContent=memo(MessageContent);

export default function ReviewSheet({states,events,history,expired,reviewed,completed,online,pending,loading,error,bulkState,onRetry,onDone,onAllDone,onSelect,onPanel}:{states:AgentState[];events:AgentActivity[];history:ChatOutput[];expired:Record<string,boolean>;reviewed:Record<string,string>;completed:Record<string,boolean>;online:boolean;pending:Record<string,boolean>;loading:boolean;error:string;bulkState?:BulkReviewState;onRetry:()=>void;onDone:(id:AgentId,at:string)=>void;onAllDone:(ids:string[])=>void;onSelect:(id:AgentId,completionId?:string)=>void;onPanel:(panel:'activity'|'workflow')=>void}){
 const [filter,setFilter]=useState<'review'|'done'|'all'>('review');
 const [expanded,setExpanded]=useState<Record<string,boolean>>({});
 const {rows,toReview,attention,visible,visibleAttention}=reviewSheetState(states,events,reviewed,completed,online,filter,history,expired) as {rows:Completion[];toReview:Completion[];attention:AgentState[];visible:Completion[];visibleAttention:AgentState[]};
 const targets=bulkReviewTargets(toReview);
 const bulkBusy=!!bulkState?.busy||targets.some(id=>pending[id]);
 return <div className="review-sheet">
  <div className="review-overview" aria-label="Office overview"><span><b>{loading?'…':toReview.length}</b> To review</span><span><b>{attention.length}</b> Attention</span><span><b>{online?states.filter(a=>a.status==='working').length:0}</b> Working</span></div>
  {loading&&<p className="review-load-state" role="status">Loading saved tasks and reviews…</p>}
  {error&&<div className="review-load-state" role="status"><span>{error} Previously loaded tasks remain available.</span><button type="button" onClick={onRetry}><RefreshCw size={13}/>Retry</button></div>}
  <nav className="review-links" aria-label="Quick links">
   {services.map(name=><a key={name} href={integrationMeta[name].href} title={integrationMeta[name].label} aria-label={integrationMeta[name].label} target="_blank" rel="noopener noreferrer"><IntegrationLogo name={name} size={21} decorative/><span>{serviceLabels[name]}</span></a>)}
   <button onClick={()=>onPanel('workflow')}><GitBranch size={19}/><span>Workflows</span><ChevronRight size={13}/></button>
   <button onClick={()=>onPanel('activity')}><Activity size={19}/><span>Activity</span><ChevronRight size={13}/></button>
  </nav>
  <nav className="review-agents" aria-label="Agent shortcuts">{agents.map(a=><button key={a.id} onClick={()=>onSelect(a.id)}><i style={{background:a.color}}/>{a.name.replace(' Ryan','')}<MessageSquare size={12}/></button>)}</nav>
  <div className="review-tabs" role="group" aria-label="Filter completions">{(['review','done','all'] as const).map(value=><button key={value} aria-pressed={filter===value} onClick={()=>setFilter(value)}>{value==='review'?'To review':value==='done'?'Done':'All'}<span>{value==='review'?toReview.length:value==='done'?rows.length-toReview.length:rows.length}</span></button>)}</div>
  <div className="review-bulk"><div><span><strong>All agents</strong><small>Recent and archived outputs</small></span><button type="button" disabled={loading||bulkBusy||filter==='done'||!targets.length} onClick={()=>onAllDone([...targets])} aria-label={`Mark all ${targets.length} unreviewed outputs done across all agents`}>{bulkBusy?<RefreshCw size={14} className="spin" aria-hidden="true"/>:<Check size={14} aria-hidden="true"/>}{bulkBusy?'Saving…':`Mark all done (${targets.length})`}</button></div><p>Current attention stays open. Reviewed archives over 30 days old can expire.</p>{bulkState?.message&&<div className={`review-bulk-feedback ${bulkState.error?'is-error':''}`} role="status">{bulkState.message}</div>}</div>
  <div className="review-list">
   {visibleAttention.map(a=><article className="review-item attention-item" key={`attention-${a.id}`}><div className="review-item-heading"><strong>{agents.find(agent=>agent.id===a.id)?.name}</strong><span className="review-state attention"><TriangleAlert size={12}/>Needs attention</span></div><p className="review-summary">{preview(normalizeMessageText(currentAttentionText(a,history)))}</p><div className="review-actions"><button onClick={()=>onSelect(a.id)}>Open Ryan<ChevronRight size={14}/></button></div></article>)}
   {visible.map(row=>{const agent=agents.find(a=>a.id===row.agentId)!;const result=normalizeMessageText(row.result||'');const links=extractMessageLinks(result);
    return <article className={`review-item ${row.done?'is-done':''}`} key={row.id}>
     <div className="review-item-heading"><strong><i style={{background:agent.color}}/>{agent.name}</strong><span className="review-state">{row.done?<><Check size={12}/>{row.kind==='waiting'?'Reviewed':'Done'}</>:'To review'}</span></div>
     <time dateTime={row.completedAt}>{timestamp(row.completedAt)}</time>
     <p className="review-summary">{result?preview(result):row.title}</p>
     {row.kind==='waiting'&&<p className="review-output-note">Reviewing this output does not resolve current attention.</p>}
     {result&&<details className="review-result" onToggle={event=>{const open=event.currentTarget.open;setExpanded(current=>current[row.id]===open?current:{...current,[row.id]:open});}}><summary>Read result<ChevronRight size={13}/></summary>{expanded[row.id]&&<ResultContent text={result}/>}</details>}
     {links.length>0&&<nav className="result-quicklinks" aria-label={`${agent.name} result links`}>{links.map(link=><a key={link.href} href={link.href} target="_blank" rel="noopener noreferrer">{link.label}<ArrowUpRight size={12}/></a>)}</nav>}
     <div className="review-actions"><button onClick={()=>onSelect(row.agentId,row.id)}>Open in chat<ChevronRight size={14}/></button><a href={`codex://threads/${agent.thread}`}>Codex<ArrowUpRight size={13}/></a>{!row.done&&<button className="mark-done" disabled={pending[row.id]||loading} onClick={()=>onDone(row.agentId,row.completedAt)}>{pending[row.id]?<RefreshCw className="spin" size={14}/>:<Check size={14}/>}Mark {row.kind==='waiting'?'reviewed':'done'}</button>}</div>
    </article>;
   })}
   {!loading&&!error&&!visible.length&&!visibleAttention.length&&<div className="review-empty"><Check size={25}/><strong>{filter==='done'?'Nothing marked done yet':filter==='all'?'No completions yet':'All reviewed'}</strong></div>}
  </div>
 </div>;
}
