'use client';
import {memo,useEffect,useId,useLayoutEffect,useMemo,useRef,useState} from 'react';
import {ArrowDown,Check,ChevronDown,ChevronUp,Eye,EyeOff,RefreshCw,TriangleAlert} from 'lucide-react';
import type {AgentId,AgentState} from '../lib/model';
import {ARCHIVE_RENDER_BATCH,archiveRenderWindow,chatHistoryViews,readPromptVisibility,savePromptVisibility,PROMPT_VISIBILITY_KEY,type ChatMessage,type ChatOutput,type ChatCompletion,type ChatEntry,type PromptVisibility} from '../lib/chat-history.mjs';
import {normalizeMessageText} from '../lib/message-content.mjs';
import {bulkReviewTargets,type BulkReviewState} from '../lib/bulk-review.mjs';
import MessageContent from './MessageContent';
import MessageImages from './MessageImages';
import styles from './ChatHistory.module.css';

const statuses:Record<string,string>={planning:'Planning',pending:'Queued for Mac',queued:'Queued in Codex',delivered:'Delivered',replied:'Replied',uncertain:'Check Codex before retrying',failed:'Failed',expired:'Expired'};
const dateFormat=new Intl.DateTimeFormat('en-SG',{timeZone:'Asia/Singapore',day:'numeric',month:'short',year:'numeric'});
const timeFormat=new Intl.DateTimeFormat('en-SG',{timeZone:'Asia/Singapore',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
function validDate(at:string){return Number.isFinite(Date.parse(at));}
function day(at:string){return validDate(at)?dateFormat.format(new Date(at)):'Time unavailable';}
function clock(at:string){return validDate(at)?timeFormat.format(new Date(at))+' SGT':'Time unavailable';}
const Body=memo(function Body({text}:{text:string}){return <MessageContent text={normalizeMessageText(text)}/>;});

const OutputCard=memo(function OutputCard({entry,name,pending,reviewReady,onDone}:{entry:ChatEntry;name:string;pending:boolean;reviewReady:boolean;onDone:(id:AgentId,at:string)=>void}){
 const doneRef=useRef<HTMLSpanElement>(null),restoreFocus=useRef(false);
 useEffect(()=>{if(entry.done&&restoreFocus.current){doneRef.current?.focus({preventScroll:true});restoreFocus.current=false;}},[entry.done]);
 return <article className={`${styles.output} ${entry.completionId&&!entry.done?styles.unfinished:''}`} data-completion={entry.completionId} tabIndex={-1} aria-label={`${name}, ${day(entry.at)}, ${clock(entry.at)}${entry.completionId?entry.done?', done':', unfinished':''}`}>
  <header><strong>{name}</strong><time dateTime={entry.at}>{clock(entry.at)}</time></header>
  <Body text={entry.text||'This task finished without a saved text summary. Review it in the original Codex chat.'}/>
  {entry.completionId&&<footer>{entry.done?<span ref={doneRef} tabIndex={-1} className={styles.done}><Check size={14} aria-hidden="true"/>{entry.outputKind==='waiting'?'Reviewed':'Done'}</span>:<><span className={styles.unfinishedLabel}>{entry.outputKind==='waiting'?'Output needs review':'Unfinished'}</span><button type="button" disabled={pending||!reviewReady} onClick={()=>{restoreFocus.current=true;onDone(entry.agentId,entry.completedAt!);}}>{pending?<RefreshCw size={14} className="spin" aria-hidden="true"/>:<Check size={14} aria-hidden="true"/>}{pending?'Saving…':entry.outputKind==='waiting'?'Mark reviewed':'Mark done'}</button></>}</footer>}
  {entry.outputKind==='waiting'&&entry.completionId&&<small className={styles.outputNotice}>Reviewing this output does not resolve the agent’s current attention request.</small>}
 </article>;
});

type Props={request?:(url:string,init?:RequestInit)=>Promise<Response>;agent:{id:AgentId;name:string};state:AgentState;states:AgentState[];messages:ChatMessage[];history:ChatOutput[];completions:ChatCompletion[];expired:Record<string,boolean>;pending:Record<string,boolean>;loading:boolean;error:string;reviewReady:boolean;online:boolean;visible?:boolean;focusId?:string|null;bulkState?:BulkReviewState;onDone:(id:AgentId,at:string)=>void;onArchiveDone:(id:AgentId,ids:string[])=>void;onRetry:()=>unknown};
export default memo(function ChatHistory({agent,state,states,messages,history,completions,expired,pending,loading,error,reviewReady,online,visible=true,focusId,bulkState,onDone,onArchiveDone,onRetry,request}:Props){
 const views=useMemo(()=>chatHistoryViews(agent.id,messages,history,completions,states,expired),[agent.id,messages,history,completions,states,expired]);
 const [view,setView]=useState<'recent'|'archive'>('recent');
 const [archiveCount,setArchiveCount]=useState<number>(ARCHIVE_RENDER_BATCH);
 const [archiveStart,setArchiveStart]=useState<string|null>(null);
 const archiveWindow=useMemo(()=>archiveRenderWindow(views.archive,archiveCount,null,archiveStart),[views.archive,archiveCount,archiveStart]);
 const entries=view==='archive'?archiveWindow.entries:views.recent;
 const archiveTargets=useMemo(()=>bulkReviewTargets(views.archive,agent.id),[views.archive,agent.id]);
 const archiveBusy=!!bulkState?.busy||archiveTargets.some(id=>pending[id]);
 const unfinished=completions.filter(row=>row.agentId===agent.id&&!row.done);
 const [preferences,setPreferences]=useState<Record<string,PromptVisibility>>({}),[preferenceError,setPreferenceError]=useState('');
 const [away,setAway]=useState(false),[newOutput,setNewOutput]=useState(false);
 const [revealTarget,setRevealTarget]=useState<string|null>(null);
 const scroller=useRef<HTMLDivElement>(null),pinned=useRef(true),initialized=useRef(false),lastEntry=useRef(''),focusApplied=useRef<string|null>(null);
 const scrollAnchor=useRef<{id:string;top:number}|null>(null),historyId=useId();
 const wasHidden=useRef(false),readerPosition=useRef<{top:number;id?:string;offset?:number}|null>(null);
 useEffect(()=>{
  const read=()=>{try{const result=readPromptVisibility(window.localStorage);if(result.prompts)setPreferences(result.prompts);setPreferenceError(result.error||'');}catch{setPreferenceError('Prompt preferences are unavailable in this browser.');}};
  read();const sync=(event:StorageEvent)=>{if(event.key===PROMPT_VISIBILITY_KEY||event.key===null)read();};window.addEventListener('storage',sync);return()=>window.removeEventListener('storage',sync);
 },[]);
 function changePrompt(id:string,mode:PromptVisibility){
  setPreferences(current=>({...current,[id]:mode}));
  try{const result=savePromptVisibility(window.localStorage,id,mode);if(result.prompts)setPreferences(result.prompts);setPreferenceError(result.error||'');}catch{setPreferenceError('This view changed for this visit. Prompt preferences could not be saved.');}
 }
 function jump(id?:string){
  const container=scroller.current;if(!visible||!container)return;
  if(id){const element=[...container.querySelectorAll<HTMLElement>('[data-completion]')].find(item=>item.dataset.completion===id);if(element){element.scrollIntoView({block:'center'});element.focus({preventScroll:true});}return;}
  container.scrollTop=container.scrollHeight;pinned.current=true;setAway(false);setNewOutput(false);
 }
 function rememberPosition(){
  const container=scroller.current;if(!visible||!container||!container.clientHeight)return;
  const position:{top:number;id?:string;offset?:number}={top:container.scrollTop};
  if(!pinned.current){
   const top=container.getBoundingClientRect().top;
   for(const node of container.querySelectorAll<HTMLElement>('[data-chat-entry]')){
    const rect=node.getBoundingClientRect();
    if(rect.bottom>top){position.id=node.dataset.chatEntry;position.offset=rect.top-top;break;}
   }
  }
  readerPosition.current=position;
 }
 function changeView(next:'recent'|'archive'){scrollAnchor.current=null;if(next==='recent')setArchiveStart(null);initialized.current=false;lastEntry.current='';pinned.current=true;setAway(false);setNewOutput(false);setView(next);}
 function reveal(id:string){const destination=views.archive.some(entry=>entry.completionId===id)?'archive':'recent';if(destination==='archive')setArchiveCount(current=>archiveRenderWindow(views.archive,current,id).count);if(destination!==view)changeView(destination);setRevealTarget(id);if(destination===view)jump(id);}
 function loadOlder(){
  if(!archiveWindow.hidden)return;
  const anchor=scroller.current?.querySelector<HTMLElement>('[data-chat-entry]');
  if(anchor)scrollAnchor.current={id:anchor.dataset.chatEntry!,top:anchor.getBoundingClientRect().top};
  pinned.current=false;setArchiveCount(archiveWindow.count+ARCHIVE_RENDER_BATCH);
 }
 useLayoutEffect(()=>{
  // Hidden panels have zero geometry. Keep the last visible reading position
  // and process new replies only after the chat tab becomes visible again.
  if(!visible){wasHidden.current=true;return;}
  if(wasHidden.current){
   wasHidden.current=false;
   if(pinned.current)jump();
   else if(scroller.current&&readerPosition.current){
    const container=scroller.current,position=readerPosition.current;
    const node=position.id?[...container.querySelectorAll<HTMLElement>('[data-chat-entry]')].find(item=>item.dataset.chatEntry===position.id):null;
    if(node&&position.offset!==undefined)container.scrollTop+=node.getBoundingClientRect().top-container.getBoundingClientRect().top-position.offset;
    else container.scrollTop=position.top;
   }
  }
  const anchor=scrollAnchor.current;
  if(anchor&&scroller.current){
   const node=[...scroller.current.querySelectorAll<HTMLElement>('[data-chat-entry]')].find(item=>item.dataset.chatEntry===anchor.id);
   if(node)scroller.current.scrollTop+=node.getBoundingClientRect().top-anchor.top;
   scrollAnchor.current=null;
  }
  const last=entries.at(-1)?.id||'';
  if(!initialized.current&&!loading){initialized.current=true;if(pinned.current)jump();}
  else if(last&&last!==lastEntry.current){if(pinned.current)jump();else if(lastEntry.current)setNewOutput(true);}
  lastEntry.current=last;
  rememberPosition();
 },[entries,loading,visible]);
 useLayoutEffect(()=>{if(visible&&view==='archive'){const first=entries[0]?.id||null;if(first!==archiveStart)setArchiveStart(first);}},[view,entries,archiveStart,visible]);
 useLayoutEffect(()=>{if(visible&&focusId&&focusApplied.current!==focusId&&views.all.some(entry=>entry.completionId===focusId)){reveal(focusId);focusApplied.current=focusId;}},[focusId,views,visible]);
 useLayoutEffect(()=>{if(visible&&revealTarget&&entries.some(entry=>entry.completionId===revealTarget)){jump(revealTarget);setRevealTarget(null);}},[revealTarget,entries,visible]);
 const attention=online&&(state.status==='waiting'||state.status==='error');
 return <div className={styles.timeline}>
  <div className={styles.toolbar}><nav className={styles.views} aria-label="Chat history range"><button type="button" aria-pressed={view==='recent'} onClick={()=>changeView('recent')}>Recent<span>{views.recent.length}</span></button><button type="button" aria-pressed={view==='archive'} onClick={()=>changeView('archive')}>Archive<span>{views.archive.length}</span></button></nav>{reviewReady&&unfinished.length>0&&<button type="button" onClick={()=>reveal(unfinished.at(-1)!.id)}><span className={styles.count}>{unfinished.length}</span>unfinished<ChevronDown size={13} aria-hidden="true"/></button>}</div>
  {view==='archive'&&<div className={styles.bulkBar} aria-label={`${agent.name} archive review`}><div className={styles.bulkRow}><span><strong>{agent.name}</strong><small>Archive only</small></span><button type="button" disabled={loading||!reviewReady||archiveBusy||!archiveTargets.length} onClick={()=>onArchiveDone(agent.id,[...archiveTargets])} aria-label={`Mark all ${archiveTargets.length} archived outputs done for ${agent.name}`}>{archiveBusy?<RefreshCw size={14} className="spin" aria-hidden="true"/>:<Check size={14} aria-hidden="true"/>}{archiveBusy?'Saving…':`Mark all done (${archiveTargets.length})`}</button></div><p>Recent stays unchanged. Reviewed archives over 30 days old can expire.</p>{bulkState?.message&&<div className={`${styles.bulkFeedback} ${bulkState.error?styles.bulkError:''}`} role="status">{bulkState.message}</div>}</div>}
  <div ref={scroller} id={historyId} className={`chat-history ${styles.scroll}`} aria-label={`${agent.name} conversation history`} aria-busy={loading} onScroll={event=>{if(!visible)return;const element=event.currentTarget;const isPinned=element.scrollHeight-element.scrollTop-element.clientHeight<70;pinned.current=isPinned;setAway(!isPinned);if(isPinned)setNewOutput(false);rememberPosition();}}>
   {error&&<div className={styles.notice} role="status"><span>{error} {entries.length?'Previously loaded history remains below.':''}</span><button type="button" onClick={()=>void onRetry()}><RefreshCw size={14} aria-hidden="true"/>Retry</button></div>}
   {preferenceError&&<p className={styles.preferenceError} role="status">{preferenceError}</p>}
   <p className={styles.scope}>{loading?'Loading saved history…':view==='recent'?'Latest 20 entries across the office.':'Older entries. Unfinished tasks stay until you mark them done; reviewed archives expire after 30 days.'}</p>
   {!reviewReady&&!loading&&<p className={styles.preferenceError}>Loading saved task reviews…</p>}
   {attention&&<div className={styles.attention} role="status"><TriangleAlert size={15} aria-hidden="true"/><span>{state.status==='error'?state.activity:'Needs your attention in the original chat.'}</span></div>}
   {!entries.length&&!loading&&!error&&<div className={styles.empty}><p>{view==='recent'?'No recent entries for this agent.':'No archived entries for this agent.'}</p>{view==='recent'&&views.archive.length>0&&<button type="button" onClick={()=>changeView('archive')}>Open archive</button>}</div>}
   {view==='archive'&&views.archive.length>ARCHIVE_RENDER_BATCH&&<div className={styles.loadOlder}><button type="button" aria-controls={historyId} aria-disabled={!archiveWindow.hidden} onClick={loadOlder}><ChevronUp size={14} aria-hidden="true"/>{archiveWindow.hidden?`Load ${Math.min(ARCHIVE_RENDER_BATCH,archiveWindow.hidden)} older entries`:'All archived entries loaded'}</button><span role="status">Showing {archiveWindow.count} of {views.archive.length}</span></div>}
   {entries.map((entry,index)=>{
    const mode=preferences[entry.messageId||'']||'expanded';
    return <div key={entry.id} data-chat-entry={entry.id}>
     {(index===0||day(entries[index-1].at)!==day(entry.at))&&<div className={styles.date}>{day(entry.at)}</div>}
     {entry.kind==='prompt'?<article className={`${styles.prompt} ${mode==='hidden'?styles.hidden:''}`} aria-label={`Your prompt, ${clock(entry.at)}`}>
      <header><strong>You</strong><time dateTime={entry.at}>{clock(entry.at)}</time></header>
      {mode!=='hidden'&&<p className={mode==='collapsed'?styles.preview:undefined}>{entry.text}</p>}{mode!=='hidden'&&entry.attachments?.length&&request?<MessageImages images={entry.attachments} request={request}/>:null}
      <footer><span>{statuses[entry.status||'']||'Status unavailable'}</span><div>{mode==='hidden'?<button type="button" onClick={()=>changePrompt(entry.messageId!,'expanded')} aria-expanded={false}><Eye size={13} aria-hidden="true"/>Show prompt</button>:<><button type="button" onClick={()=>changePrompt(entry.messageId!,mode==='collapsed'?'expanded':'collapsed')} aria-expanded={mode==='expanded'}>{mode==='collapsed'?<ChevronDown size={13} aria-hidden="true"/>:<ChevronUp size={13} aria-hidden="true"/>}{mode==='collapsed'?'Expand':'Collapse'}</button><button type="button" onClick={()=>changePrompt(entry.messageId!,'hidden')}><EyeOff size={13} aria-hidden="true"/>Hide</button></>}</div></footer>
     </article>:<OutputCard entry={entry} name={agent.name} pending={!!pending[entry.completionId||'']} reviewReady={reviewReady} onDone={onDone}/>}
    </div>;
   })}
   {online&&state.status==='working'&&<div className="typing-indicator" aria-label="Agent working"><i/><i/><i/></div>}
  </div>
  {away&&<button className={styles.latest} type="button" onClick={()=>jump()}><ArrowDown size={14} aria-hidden="true"/>{newOutput?'New activity':'Latest'}</button>}
 </div>;
});
