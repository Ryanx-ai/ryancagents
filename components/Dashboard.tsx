'use client';
import useMotionPreference from './useMotionPreference';
import {memo,useEffect,useState,useCallback,useRef,useMemo} from 'react';
import dynamic from 'next/dynamic';
import {Activity,GitBranch,SlidersHorizontal,Sun,Moon,Pause,Play,LockKeyhole,X,Send,ArrowUpRight,BarChart3,Radio,Maximize,Minimize,Gamepad2,RefreshCw,Search,LogOut,Info,ClipboardList,Bell,ChevronDown,PanelLeftClose,PanelLeftOpen,Check,TriangleAlert,ChevronUp} from 'lucide-react';
import Office,{Ryan} from './Office';
import OfficeClock from './OfficeClock';
import OfficeBoard,{type BoardTab} from './OfficeBoard';
import useBoardDisclosure from './useBoardDisclosure';
import HqBrand from './HqBrand';
import LowUsageControl from './LowUsageControl';
import useLowPower from './useLowPower';
import {activityPollInterval,historyPollInterval} from '../lib/low-power.mjs';
import OfficeLighting,{LightingOptions,type LightingMode} from './OfficeLighting';
import CharacterCard from './CharacterCard';
import {WardrobeProvider} from './WardrobeProvider';
import {useBlackboard} from './useBlackboard';
import profileStyles from './DashboardProfiles.module.css';
import headerStyles from './AgentHeader.module.css';
import {agentHeaderKey,parseAgentHeaderPreference,readAgentHeaderPreference,saveAgentHeaderPreference} from '../lib/agent-header-preferences.mjs';
import ChatHistory from './ChatHistory';
import ManagerResources from './ManagerResources';
import AgentDock from './AgentDock';
import StudioLaunchControl from './StudioLaunchControl';
import ReviewSheet from './ReviewSheet';
import ReleaseStatus,{observeRelease} from './ReleaseStatus';
import ImageDraft from './ImageDraft';
import {useImageDraft} from './useImageDraft';
import type {ImageAttachment} from '../lib/image-attachments.mjs';
import type {PipelineEditInput,PipelineEditView} from '../lib/pipeline-edits.mjs';
import {imageAcceptance,type ImageSubmission} from '../lib/image-acceptance.mjs';
import useReminders from './useReminders';
import JennReminders from './JennReminders';
import {completionKey,completionRows} from '../lib/completions.mjs';
import {unfinishedByAgent,taskActivityRows,type ChatMessage,type ChatOutput,type ChatCompletion} from '../lib/chat-history.mjs';
import {parseBulkReviewReceipt,bulkReviewFeedback,demoBulkReviewReceipt,type BulkReviewRequest,type BulkReviewState} from '../lib/bulk-review.mjs';
import {clearSubmittedDraft,appendVoiceDraft} from '../lib/chat-drafts.mjs';
import {createHqRefresh,emptyHqRefresh,type HqRefreshController} from '../lib/hq-refresh.mjs';
import {pollRetryDelay,pollRetryAfter,createVisiblePoller,type PollResult,type VisiblePoller} from '../lib/polling.mjs';
import {agents,emptyAgents,type AgentId,type AgentState,type Snapshot} from '../lib/model';
import {avatarMode,mergeReviews} from '../lib/game-state.mjs';
const AgentCreator=dynamic(()=>import('./AgentCreator'),{ssr:false});
const Wardrobe=dynamic(()=>import('./Wardrobe'),{ssr:false});
const Blackboard=dynamic(()=>import('./Blackboard'),{ssr:false});
const PipelineTracker=dynamic(()=>import('./PipelineTracker'),{ssr:false,loading:()=> <div className="panel-loading">Loading tracker…</div>});
const DesignerVoiceInput=dynamic(()=>import('./DesignerVoiceInput'),{ssr:false});
const Workflow=dynamic(()=>import('./Workflow'),{loading:()=> <div className="panel-loading"><RefreshCw className="spin" size={22}/></div>});
type Message=ChatMessage;
const noExpired:Record<string,boolean>={};
const MemoAgentDock=memo(AgentDock);
function sameRecord(a:object|undefined,b:object){return !!a&&Object.keys(a).length===Object.keys(b).length&&Object.entries(b).every(([key,value])=>(a as Record<string,unknown>)[key]===value);}
function retainSnapshot(previous:Snapshot|null,next:Snapshot|null):Snapshot|null{
 if(!previous||!next)return next;
 const oldAgents=new Map(previous.agents.map(agent=>[agent.id,agent])),oldEvents=new Map(previous.events.map(event=>[event.id,event]));
 const agentList=next.agents.map(agent=>sameRecord(oldAgents.get(agent.id),agent)?oldAgents.get(agent.id)!:agent);
 const eventList=next.events.map(event=>sameRecord(oldEvents.get(event.id),event)?oldEvents.get(event.id)!:event);
 const agents=agentList.length===previous.agents.length&&agentList.every((agent,index)=>agent===previous.agents[index])?previous.agents:agentList;
 const events=eventList.length===previous.events.length&&eventList.every((event,index)=>event===previous.events[index])?previous.events:eventList;
 return {...next,agents,events};
}
function mergeFlags(current:Record<string,boolean>,incoming:Record<string,boolean>){return Object.entries(incoming).every(([key,value])=>current[key]===value)?current:{...current,...incoming};}
function mergeReviewState(current:Record<string,string>,incoming:Record<string,string>){const next=mergeReviews(current,incoming);return sameRecord(current,next)?current:next;}
type Panel='activity'|'workflow'|'stats'|'settings'|null;
function relative(at:string|null|undefined,now:number){if(!at)return '—';const sec=Math.max(0,Math.floor((now-Date.parse(at))/1000));return sec<60?'now':sec<3600?`${Math.floor(sec/60)}m`:sec<86400?`${Math.floor(sec/3600)}h`:`${Math.floor(sec/86400)}d`;}
function Button({label,active=false,onClick,children,badge,disabled=false}:{label:string;active?:boolean;onClick:()=>void;children:React.ReactNode;badge?:number|string;disabled?:boolean}){return <button className={`hud-button ${active?'active':''}`} title={label} aria-label={label} aria-pressed={active} disabled={disabled} onClick={onClick}>{children}{!!badge&&<span className="button-badge">{badge}</span>}</button>;}
function demoData(step:number,epoch:number):Snapshot {
 const completedAt=new Date(epoch).toISOString();
 const states:AgentState[]=[
  {id:'scheduler',status:'waiting',activity:'Waiting for input',updatedAt:completedAt,attentionAt:completedAt,result:'<heartbeat><automation_id>demo-inbox</automation_id><decision>NOTIFY</decision><message>A calendar conflict needs your review. **Confirm the proposed time** in [Calendar](https://calendar.google.com/calendar/u/0/r).</message></heartbeat>'},
  {id:'outreach',status:'idle',activity:'Work session finished',updatedAt:completedAt,completedAt,result:'Outreach is complete. **Three drafts** are ready for your review.\n\n### Next steps\n\n- Review the messages in [Gmail drafts](https://mail.google.com/mail/u/0/#drafts).\n- Confirm the contact list before sending.\n\nNothing has been sent in this demo.'},
  {id:'contacts',status:step%3===0?'working':'idle',activity:step%3===0?'Researching contacts':'Ready for the next task',updatedAt:completedAt},
  {id:'designer',progress:'Debugging…',status:step%2===0?'working':'idle',activity:step%2===0?'Running a task':'Ready for the next task',updatedAt:completedAt,result:'The studio is ready for your next design request.'},
  {id:'manager',status:'idle',activity:'Ready for the next task',updatedAt:completedAt,completedAt,result:'Your office has **two items to review**.\n\n### Inbox\n\n- A calendar conflict needs your decision. [Open calendar](https://calendar.google.com/calendar/u/0/r).\n- Review the proposed time before replying.\n\n### Outreach\n\nThree drafts are ready. [Open drafts](https://mail.google.com/mail/u/0/#drafts).\n\n### Network\n\nContact research is in progress.'},
 ];return {version:1,observedAt:new Date().toISOString(),agents:states,events:states.map((a,i)=>({id:`demo-${i}`,agentId:a.id,at:completedAt,kind:i===1?'completed':i===0?'waiting':'contacts',label:a.activity,status:a.status}))};
}
function demoHistory(epoch:number):{messages:ChatMessage[];completions:ChatOutput[]}{
 const at=(minutes:number)=>new Date(epoch-minutes*60000).toISOString();
 const promptA='demo-outreach-first',promptB='demo-outreach-second';
 const first='The first draft set is ready. **Review the audience** before sending. Nothing was sent in this demo.';
 const second='The second draft set was reviewed. This response stays in history after Mark done.';
 const background:ChatOutput[]=Array.from({length:22},(_,index)=>({id:completionKey('contacts',at(18-index*.4))!,agentId:'contacts',at:at(18-index*.4),title:`Demo research update ${index+1}`,result:`Demo research update ${index+1} is saved for comparison. This uses sample data only.`,kind:'completed'}));
 return {messages:[{id:promptA,agentId:'outreach',prompt:'Prepare a first set of outreach drafts and show the audience for review.',status:'replied',createdAt:at(35),repliedAt:at(30),completionAt:at(30),reply:first},{id:promptB,agentId:'outreach',prompt:'Prepare another set of drafts. Keep the first result available so I can compare them.\n\nPlease use the approved demo audience and report any items that still need review.',status:'replied',createdAt:at(25),repliedAt:at(20),completionAt:at(20),reply:second}],completions:[{id:completionKey('outreach',at(30))!,agentId:'outreach',at:at(30),title:'First draft set',result:first,kind:'completed',messageId:promptA},{id:completionKey('outreach',at(20))!,agentId:'outreach',at:at(20),title:'Second draft set',result:second,kind:'completed',messageId:promptB},...background]};
}
function useVisiblePolling(task:()=>Promise<PollResult>,session:string|null,urgent=false){
 const taskRef=useRef(task),poller=useRef<VisiblePoller|null>(null);taskRef.current=task;
 useEffect(()=>{
  if(!session)return;
  const controller=createVisiblePoller({task:()=>taskRef.current(),visible:()=>!document.hidden});poller.current=controller;
  const visible=()=>{void controller.visibilityChanged();},wake=()=>{void controller.wake();};
  document.addEventListener('visibilitychange',visible);window.addEventListener('focus',wake);window.addEventListener('online',wake);void controller.start();
  return()=>{controller.stop();if(poller.current===controller)poller.current=null;document.removeEventListener('visibilitychange',visible);window.removeEventListener('focus',wake);window.removeEventListener('online',wake);};
 },[session]);
 useEffect(()=>{if(urgent)void poller.current?.wake();},[urgent]);
 return useCallback(()=>poller.current?.wake()||Promise.resolve(),[]);
}
export default function Dashboard(){return <WardrobeProvider><OfficeDashboard/></WardrobeProvider>;}
function OfficeDashboard(){
 const lowPower=useLowPower();
 const sidebar=useBoardDisclosure();
 const [snapshot,setSnapshot]=useState<Snapshot|null>(null);
 const [connection,setConnection]=useState('locked');
 const [serviceError,setServiceError]=useState('');
 const [selected,setSelected]=useState<AgentId|null>(null);
 const [headerPreferences,setHeaderPreferences]=useState<Partial<Record<AgentId,boolean>>>({});
 const [headerErrors,setHeaderErrors]=useState<Partial<Record<AgentId,string>>>({});
 const headerCollapsed=!!selected&&headerPreferences[selected]===true;
 useEffect(()=>{
  for(const agent of agents){
   try{const collapsed=readAgentHeaderPreference(localStorage,agent.id);setHeaderPreferences(current=>({...current,[agent.id]:collapsed}));}
   catch{setHeaderErrors(current=>({...current,[agent.id]:'Header preferences are unavailable on this device. Changes apply to this page only.'}));}
  }
  const changed=(event:StorageEvent)=>{
   const agent=agents.find(agent=>agentHeaderKey(agent.id)===event.key);
   if(!agent)return;
   try{const collapsed=parseAgentHeaderPreference(event.newValue);setHeaderPreferences(current=>({...current,[agent.id]:collapsed}));setHeaderErrors(current=>({...current,[agent.id]:''}));}
   catch{setHeaderErrors(current=>({...current,[agent.id]:'The saved header preference could not be read. It has been preserved.'}));}
  };
  window.addEventListener('storage',changed);return()=>window.removeEventListener('storage',changed);
 },[]);
 function toggleHeader(agentId:AgentId){
  const next=headerPreferences[agentId]!==true;setHeaderPreferences(current=>({...current,[agentId]:next}));
  try{saveAgentHeaderPreference(localStorage,agentId,next);setHeaderErrors(current=>({...current,[agentId]:''}));}
  catch{setHeaderErrors(current=>({...current,[agentId]:'Header changes apply to this page only; the saved preference was preserved.'}));}
 }

 const [pipelineTab,setPipelineTab]=useState<'chat'|'tracker'>('chat');
 const [chatBoardOpen,setChatBoardOpen]=useState(false);
 useEffect(()=>setChatBoardOpen(false),[selected]);
 // Phones keep a reachable tab rail beside chat; opening it is an explicit overlay.
 const sidebarExpanded=selected&&sidebar.narrow?chatBoardOpen:sidebar.expanded;
 const setSidebarExpanded=(next:boolean)=>{sidebar.setExpanded(next);setChatBoardOpen(!!selected&&sidebar.narrow&&next);};
 const [profile,setProfile]=useState<AgentId|null>(null);
 const [wardrobe,setWardrobe]=useState<AgentId|null>(null);
 const [creatingAgent,setCreatingAgent]=useState(false);
 const [boardOpen,setBoardOpen]=useState(false);
 const [boardEntry,setBoardEntry]=useState<{tab:BoardTab;noteId?:string}>({tab:'calendar'});
 const [imageDrag,setImageDrag]=useState(false),[remindersOpen,setRemindersOpen]=useState(false);
 const [panel,setPanel]=useState<Panel>(null);
 const [autoNight,setAutoNight]=useState(true);
 const [lightingMode,setLightingMode]=useState<LightingMode>('auto');
 const night=lightingMode==='auto'?autoNight:lightingMode==='night';
 const motion=useMotionPreference();
 const paused=!motion.enabled||motion.reduced;
 const [now,setNow]=useState(0);
 const [demo,setDemo]=useState(false);
 const [demoEpoch,setDemoEpoch]=useState(0);
 const [demoStep,setDemoStep]=useState(0);
 const [reviewed,setReviewed]=useState<Record<string,string>>({});
 const [demoReviewed,setDemoReviewed]=useState<Record<string,string>>({});
 const [completed,setCompleted]=useState<Record<string,boolean>>({});
 const [demoCompleted,setDemoCompleted]=useState<Record<string,boolean>>({});
 const [reviewing,setReviewing]=useState<Record<string,boolean>>({});
 const [bulkReviews,setBulkReviews]=useState<Record<string,BulkReviewState>>({});
 const bulkLocks=useRef(new Map<string,string[]>());
 const [messages,setMessages]=useState<Message[]>([]);
 const [pipelineEdits,setPipelineEdits]=useState<PipelineEditView[]>([]);
 const [history,setHistory]=useState<ChatOutput[]>([]);
 const [expired,setExpired]=useState<Record<string,boolean>>({});
 const [historyLoaded,setHistoryLoaded]=useState(false);
 const [historyError,setHistoryError]=useState('');
 const [reviewsLoaded,setReviewsLoaded]=useState(false);
 const [chatTarget,setChatTarget]=useState<string|null>(null);
 const [hydrated,setHydrated]=useState(false);
 const [drafts,setDraftValues]=useState<Record<string,string>>({});
 const draftsRef=useRef<Record<string,string>>({});
 const setDrafts=useCallback((change:React.SetStateAction<Record<string,string>>)=>{const next=typeof change==='function'?change(draftsRef.current):change;draftsRef.current=next;setDraftValues(next);},[]);
 const insertVoice=useCallback((text:string)=>{const next=appendVoiceDraft(draftsRef.current,text);if(!next)return false;setDrafts(next);return true;},[setDrafts]);
 const [sending,setSending]=useState(false);
 const [voiceBusy,setVoiceBusy]=useState(false);
 const [error,setError]=useState('');
 const [sessionToken,setSessionToken]=useState<string|null>(null);
 const tokenRef=useRef<string|null>(null);
 const authEpoch=useRef(0);
 const [hqRefresh,setHqRefresh]=useState(emptyHqRefresh);
 const hqRefreshController=useRef<HqRefreshController|null>(null);
 if(!hqRefreshController.current)hqRefreshController.current=createHqRefresh({onChange:setHqRefresh});
 useEffect(()=>()=>hqRefreshController.current?.stop(),[]);
 useEffect(()=>{if(demo){hqRefreshController.current?.stop();setHqRefresh(emptyHqRefresh());}},[demo]);
 const etags=useRef(new Map<string,string>());
 const refreshFailures=useRef(0);const messageFailures=useRef(0);
 const messageGeneration=useRef(0);const messagePollSequence=useRef(0);const refreshSequence=useRef(0);
 const unlock=!sessionToken;
 const [personalKey,setPersonalKey]=useState('');
 const [accessKey,setAccessKey]=useState('');
 const [unlocking,setUnlocking]=useState(false);
 const [filter,setFilter]=useState('all');
 const [query,setQuery]=useState('');
 const [fullscreen,setFullscreen]=useState(false);
 const messageRequest=useRef<{id:string;agentId:AgentId;prompt:string;attachments?:ImageAttachment[]}|null>(null);
 const imageSubmission=useRef<ImageSubmission|null>(null),acceptedImageReceipt=useRef<string|null>(null);
 const chatRef=useRef<HTMLElement>(null);
 const lockOffice=useCallback(()=>{hqRefreshController.current?.stop();setHqRefresh(emptyHqRefresh());authEpoch.current++;tokenRef.current=null;etags.current.clear();refreshFailures.current=0;messageFailures.current=0;setServiceError('');setSending(false);setUnlocking(false);setSessionToken(null);setConnection('locked');setSnapshot(null);setMessages([]);setPipelineEdits([]);setHistory([]);setExpired({});setHistoryLoaded(false);setHistoryError('');setReviewsLoaded(false);setChatTarget(null);setReviewed({});setCompleted({});setDemoCompleted({});setReviewing({});setBulkReviews({});bulkLocks.current.clear();setDrafts({});setSelected(null);setProfile(null);setWardrobe(null);setCreatingAgent(false);setBoardOpen(false);setPanel(null);setDemo(false);setLightingMode('auto');setAccessKey('');setPersonalKey('');messageRequest.current=null;imageSubmission.current=null;acceptedImageReceipt.current=null;},[]);
 useEffect(()=>setHydrated(true),[]);
 useEffect(()=>{
  if(!selected||unlock||profile||wardrobe||creatingAgent||boardOpen)return;
  const dismiss=(event:PointerEvent)=>{
   if(event.button!==0||!event.isPrimary||!(event.target instanceof Element))return;
   if(chatRef.current?.contains(event.target)||document.querySelector('dialog[open]'))return;
   // Agent buttons choose explicitly on click. Let that action complete without
   // closing/reopening the current chat during its preceding pointer event.
   if(event.target.closest('.world-ryan,.avatar-shortcut,[data-agent-dock],[data-office-board],.sidebar-toggle,[data-hq-refresh]'))return;
   setSelected(null);
  };
  document.addEventListener('pointerdown',dismiss,true);
  return()=>document.removeEventListener('pointerdown',dismiss,true);
 },[selected,unlock,profile,wardrobe,creatingAgent,boardOpen]);
 const request=useCallback(async(url:string,init:RequestInit={})=>{
  const token=tokenRef.current;if(!token)throw new Error('Unlock the office first.');
  const isRead=!init.method||init.method==='GET';const cached=isRead?etags.current.get(url):null;
  if(!isRead)hqRefreshController.current?.interrupted();
  try{
   const r=await fetch(url,{...init,signal:init.signal??AbortSignal.timeout(20000),headers:{...init.headers,Authorization:`Bearer ${token}`,...(cached?{'If-None-Match':cached}:{})}});
   if(tokenRef.current!==token)throw new Error('Session ended.');
   if(r.status===401){lockOffice();throw new Error('Unlock the office again.');}
   if(r.ok||r.status===304)observeRelease(r.headers);
   if(isRead)await hqRefreshController.current?.response(url,r);
   if(tokenRef.current!==token)throw new Error('Session ended.');
   return r;
  }catch(cause){if(isRead&&tokenRef.current===token)hqRefreshController.current?.failed(url);throw cause;}
 },[lockOffice]);
 const imageDraft=useImageDraft(sessionToken,request);
 const reminders=useReminders(demo?null:sessionToken,request,selected==='jenn'&&remindersOpen);
 const boardDay=now?new Date(now+8*60*60*1000).toISOString().slice(0,10):'';
 const studioRequest=useCallback(async(url:string,init:RequestInit={})=>{
  const epoch=authEpoch.current;const response=await request(url,init);const body=await response.text();
  if(authEpoch.current!==epoch||!tokenRef.current)throw new Error('Session ended.');
  return new Response(body,{status:response.status,statusText:response.statusText,headers:response.headers});
 },[request]);
 const studioEpoch=authEpoch.current;
 const studioAuthorized=()=>!!tokenRef.current&&tokenRef.current===sessionToken&&authEpoch.current===studioEpoch&&!demo;
 const board=useBlackboard(demo?null:sessionToken,boardDay,request,boardOpen||selected==='proposal'&&pipelineTab==='tracker');
 const priorPipelineStates=useRef<{epoch:number;states:Map<string,PipelineEditView['status']>}>({epoch:-1,states:new Map()});
 useEffect(()=>{
  const prior=priorPipelineStates.current;
  if(!sessionToken||demo){priorPipelineStates.current={epoch:authEpoch.current,states:new Map()};return;}
  const sameSession=prior.epoch===authEpoch.current;
  const newlyApplied=sameSession&&pipelineEdits.some(edit=>edit.status==='applied'&&prior.states.has(edit.requestId)&&prior.states.get(edit.requestId)!=='applied');
  priorPipelineStates.current={epoch:authEpoch.current,states:new Map(pipelineEdits.map(edit=>[edit.requestId,edit.status]))};
  // One wake per received batch; the existing single-flight poller handles it.
  if(newlyApplied)void board.refresh();
 },[pipelineEdits,sessionToken,demo,board.refresh]);
 const openBoardAt=useCallback((tab:BoardTab='calendar',noteId?:string)=>{setSelected(null);setPanel(null);setBoardEntry({tab,noteId});setBoardOpen(true);void board.refresh();},[board.refresh]);
 const openBoard=useCallback(()=>openBoardAt('calendar'),[openBoardAt]);
 const readPolicy=useRef({lowPower:lowPower.enabled,chatOpen:!!selected});
 readPolicy.current={lowPower:lowPower.enabled,chatOpen:!!selected};
 const idleDelay=()=>activityPollInterval(readPolicy.current.lowPower,readPolicy.current.chatOpen);
 const refresh=useCallback(async():Promise<PollResult>=>{
  const token=tokenRef.current;if(!token)return idleDelay();const sequence=++refreshSequence.current;
  let retryAfter:string|null=null;
  try{
   const response=await request('/api/activity',{cache:'no-store'});retryAfter=response.headers.get('retry-after');
   const activity=response.status===304?null:await response.json();
   if(tokenRef.current!==token||sequence!==refreshSequence.current)return idleDelay();
   if(response.status!==304){
    if(!response.ok)throw new Error(activity?.error||'Office storage is unavailable. Retrying shortly.');
    if(!activity||typeof activity.connection!=='string'||activity.snapshot!==null&&(!activity.snapshot||!Array.isArray(activity.snapshot.agents)||!Array.isArray(activity.snapshot.events)))throw new Error('Activity could not be loaded completely. Retrying shortly.');
    setConnection(activity.connection);setSnapshot(previous=>retainSnapshot(previous,activity.snapshot));
    if(response.headers.get('etag'))etags.current.set('/api/activity',response.headers.get('etag')!);
   }else setConnection('connected');
   refreshFailures.current=0;setServiceError('');return idleDelay();
  }catch(e){
   if(tokenRef.current!==token||sequence!==refreshSequence.current)return idleDelay();
   setConnection('error');setServiceError(e instanceof Error?e.message:'Office storage is unavailable. Retrying shortly.');
   etags.current.delete('/api/activity');
   return {delay:pollRetryDelay(++refreshFailures.current,retryAfter),retryAfterMs:pollRetryAfter(retryAfter)};
  }
 },[request]);
 const wakeActivity=useVisiblePolling(refresh,demo?null:sessionToken);
 const waitingForReply=messages.some(m=>['pending','planning','queued','delivered'].includes(m.status))||pipelineEdits.some(edit=>edit.status==='processing');
 const pollMessages=useCallback(async():Promise<PollResult>=>{
  if(!sessionToken)return idleDelay();let retryAfter:string|null=null;
  const generation=messageGeneration.current;const sequence=++messagePollSequence.current;
  try{const r=await request('/api/messages',{cache:'no-store'});retryAfter=r.headers.get('retry-after');
   const data=r.status===304?null:await r.json();
   if(tokenRef.current!==sessionToken||sequence!==messagePollSequence.current)return idleDelay();
   if(generation!==messageGeneration.current){etags.current.delete('/api/messages');return 1500;}
   if(r.status!==304){
    if(!r.ok)throw new Error(data?.error||'History is unavailable. Retrying shortly.');
    if(!Array.isArray(data?.messages)||!Array.isArray(data?.completions)||!data.completed||typeof data.completed!=='object'||Array.isArray(data.completed)||Object.values(data.completed).some(flag=>flag!==true)||!data.reviewed||typeof data.reviewed!=='object'||Array.isArray(data.reviewed)||Object.values(data.reviewed).some(at=>typeof at!=='string'||!Number.isFinite(Date.parse(at))))throw new Error('History could not be loaded completely. Retrying shortly.');
    setMessages(data.messages);setPipelineEdits(Array.isArray(data.pipelineEdits)?data.pipelineEdits:[]);setHistory(data.completions);setExpired(current=>mergeFlags(current,data.expired&&typeof data.expired==='object'&&!Array.isArray(data.expired)?data.expired:{}));
    setReviewed(current=>mergeReviewState(current,data.reviewed));setCompleted(current=>mergeFlags(current,data.completed));setHistoryLoaded(true);setReviewsLoaded(true);
    if(r.headers.get('etag'))etags.current.set('/api/messages',r.headers.get('etag')!);
   }
   messageFailures.current=0;setHistoryError('');return historyPollInterval(readPolicy.current.lowPower,waitingForReply,readPolicy.current.chatOpen);
  }catch(e){if(tokenRef.current!==sessionToken||sequence!==messagePollSequence.current)return idleDelay();setHistoryError(e instanceof Error?e.message:'History is unavailable.');etags.current.delete('/api/messages');return {delay:pollRetryDelay(++messageFailures.current,retryAfter),retryAfterMs:pollRetryAfter(retryAfter)};}
 },[sessionToken,waitingForReply,request]);
 const wakeMessages=useVisiblePolling(pollMessages,demo?null:sessionToken,waitingForReply);
 useEffect(()=>{void wakeActivity();void wakeMessages();},[lowPower.enabled,selected,wakeActivity,wakeMessages]);
 const imageDraftId=imageDraft.messageId();
 useEffect(()=>{
  // A POST receipt can be lost after a successful enqueue. The authenticated
  // history read is also an acceptance receipt; don't leave sent images stuck
  // in the composer or invite a duplicate send on the next day.
  if(!imageDraftId)return;
  const message=messages.find(message=>message.id===imageDraftId),receipt=imageAcceptance({message,draftId:imageDraftId,attachments:imageDraft.attachments(),submission:imageSubmission.current,draft:draftsRef.current.designer||''});if(!receipt)return;
  acceptedImageReceipt.current=receipt.id;
  const submitted=imageSubmission.current;
  if(receipt.clearDraft&&submitted)setDrafts(current=>clearSubmittedDraft(current,'designer',submitted.draft));
  imageDraft.clear();if(imageSubmission.current?.id===receipt.id)imageSubmission.current=null;if(messageRequest.current?.id===receipt.id)messageRequest.current=null;
 },[messages,imageDraftId,setDrafts]);

 async function queuePipelineChange(input:PipelineEditInput){
  const epoch=authEpoch.current;
  const response=await request('/api/board/pipeline/edits',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(input)});
  const result=await response.json();
  if(authEpoch.current!==epoch)throw new Error('HQ was locked. Unlock and check Changes before retrying.');
  if(!response.ok)throw Object.assign(new Error(result.error||'Could not queue this change.'),{status:response.status});
  if(!result.ok||result.edit?.requestId!==input.requestId)throw new Error('The request receipt was incomplete. Retry the same request.');
  messageGeneration.current++;etags.current.delete('/api/messages');
  setPipelineEdits(current=>[result.edit,...current.filter(edit=>edit.requestId!==result.edit.requestId)]);
  void wakeMessages();
 }
 const retryHistory=useCallback(()=>Promise.all([wakeMessages(),wakeActivity()]),[wakeMessages,wakeActivity]);
 const refreshBlocked=unlock||demo||sending||!!reminders.busy||Object.values(reviewing).some(Boolean)||bulkLocks.current.size>0||board.busyIds.size>0;
 function refreshHq(){
  if(refreshBlocked||!tokenRef.current)return;
  hqRefreshController.current?.start([wakeActivity,wakeMessages,board.refresh,reminders.refresh]);
 }
 const refreshLabel=hqRefresh.busy?'Refreshing HQ live data…':hqRefresh.message||'Refresh HQ live data';
 useEffect(()=>{const restored=(e:PageTransitionEvent)=>{if(e.persisted)lockOffice();};window.addEventListener('pageshow',restored);return()=>window.removeEventListener('pageshow',restored);},[lockOffice]);
 useEffect(()=>{let timer:ReturnType<typeof setTimeout>;const tick=(advance=false)=>{clearTimeout(timer);if(document.hidden)return;setNow(Date.now());if(demo&&advance)setDemoStep(x=>x+1);timer=setTimeout(()=>tick(true),6000);};const wake=()=>tick();wake();document.addEventListener('visibilitychange',wake);window.addEventListener('focus',wake);window.addEventListener('pageshow',wake);return()=>{clearTimeout(timer);document.removeEventListener('visibilitychange',wake);window.removeEventListener('focus',wake);window.removeEventListener('pageshow',wake);};},[demo]);
 useEffect(()=>{const changed=()=>setFullscreen(!!document.fullscreenElement);document.addEventListener('fullscreenchange',changed);const escape=(e:KeyboardEvent)=>{if(e.key==='Escape'){setSelected(null);setPanel(null);}};window.addEventListener('keydown',escape);return()=>{document.removeEventListener('fullscreenchange',changed);window.removeEventListener('keydown',escape);};},[]);
 const visible=useMemo(()=>demo?demoData(demoStep,demoEpoch):snapshot,[demo,demoStep,demoEpoch,snapshot]);
 const demoArchive=useMemo(()=>demoHistory(demoEpoch),[demoEpoch]);
 const visibleHistory=demo?demoArchive.completions:history;
 const visibleExpired=demo?noExpired:expired;
 const visibleMessages=demo?demoArchive.messages:messages;
 const online=demo||connection==='connected'&&!!snapshot&&now-Date.parse(snapshot.observedAt)<150000;
 const states=useMemo(()=>agents.map(a=>visible?.agents.find(s=>s.id===a.id)||emptyAgents.find(s=>s.id===a.id)!),[visible?.agents]);
 const reviews=demo?demoReviewed:reviewed;
 const completions=demo?demoCompleted:completed;
 const bulkPrefix=demo?`demo-${demoEpoch}`:'live';
 const chosen=agents.find(a=>a.id===selected);
 const profileAgent=agents.find(a=>a.id===profile);
 const wardrobeAgent=agents.find(a=>a.id===wardrobe);
 const state=states.find(a=>a.id===selected);
 const mode=state?avatarMode(state,reviews,online):'idle';
 const attention=states.filter(a=>avatarMode(a,reviews,online)==='attention').length;
 const eventList=useMemo(()=>visible?.events||[],[visible?.events]);
 const reviewRows=useMemo(()=>completionRows(states,eventList,reviews,completions,visibleHistory,visibleExpired) as ChatCompletion[],[states,eventList,reviews,completions,visibleHistory,visibleExpired]);
 const pendingCounts=useMemo(()=>unfinishedByAgent(reviewRows),[reviewRows]);
 const taskRows=useMemo(()=>taskActivityRows(reviewRows,states,online),[reviewRows,states,online]);
 const activityCount=taskRows.filter(row=>row.kind==='attention'||!row.done).length;
 const filteredTasks=taskRows.filter(row=>(filter==='all'||row.agentId===filter)&&`${row.title} ${agents.find(agent=>agent.id===row.agentId)?.name||''}`.toLowerCase().includes(query.trim().toLowerCase()));
 const toReview=reviewRows.filter(r=>!r.done).length;
 const choose=useCallback((id:AgentId,target?:string)=>{setPipelineTab('chat');setSelected(id);setChatTarget(target||null);setPanel(null);setError('');},[]);
 function openWardrobe(id:AgentId){setProfile(null);setCreatingAgent(false);setWardrobe(id);}
 const openPanel=useCallback((next:Panel)=>{setPanel(p=>p===next?null:next);setSelected(null);setError('');},[]);
 const openCreator=useCallback(()=>setCreatingAgent(true),[]);
 async function login(e:React.FormEvent){e.preventDefault();if(unlocking||!hydrated)return;const epoch=authEpoch.current;setUnlocking(true);setError('');try{const r=await fetch('/api/session',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({key:accessKey,personalKey})});const d=await r.json();if(authEpoch.current!==epoch)return;if(!r.ok||!d.token)throw new Error(d.error||'Could not unlock.');tokenRef.current=d.token;setSessionToken(d.token);setAccessKey('');setPersonalKey('');setDemo(false);}catch(e){if(authEpoch.current===epoch)setError(e instanceof Error?e.message:'Could not unlock.');}finally{if(authEpoch.current===epoch)setUnlocking(false);}}
 const review=useCallback(async(agentId:AgentId,completedAt:string)=>{
  if(!agentId||!completedAt)return;const id=completionKey(agentId,completedAt);if(!id||reviewing[id])return;
  if(demo){setDemoReviewed(v=>mergeReviews(v,{[agentId]:completedAt}));setDemoCompleted(v=>({...v,[id]:true}));return;}
  const epoch=authEpoch.current;setError('');setReviewing(v=>({...v,[id]:true}));
  try{const r=await request('/api/review',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({agentId,completedAt})});if(!r.ok)throw new Error((await r.json()).error||'Could not save review.');if(authEpoch.current===epoch){setReviewed(v=>mergeReviewState(v,{[agentId]:completedAt}));setCompleted(v=>mergeFlags(v,{[id]:true}));messageGeneration.current++;etags.current.delete('/api/messages');void wakeMessages();}}
  catch(e){if(authEpoch.current===epoch)setError(e instanceof Error?e.message:'Review failed.');}
  finally{if(authEpoch.current===epoch)setReviewing(v=>({...v,[id]:false}));}
 },[demo,request,reviewing,wakeMessages]);
 const reviewMany=useCallback(async(selection:BulkReviewRequest)=>{
  const ids=[...new Set(selection.ids)],scope=`${bulkPrefix}:${selection.action}:${selection.action==='archive'?selection.agentId:'all'}`;
  if(!ids.length||ids.length>10000||bulkLocks.current.has(scope)||[...bulkLocks.current.values()].some(active=>active.some(id=>ids.includes(id))))return;
  const captured={...selection,ids} as BulkReviewRequest,epoch=authEpoch.current;
  if(!demo&&(!tokenRef.current||!historyLoaded||!reviewsLoaded))return;
  bulkLocks.current.set(scope,ids);setBulkReviews(current=>({...current,[scope]:{busy:true,message:'',error:false}}));
  setReviewing(current=>({...current,...Object.fromEntries(ids.map(id=>[id,true]))}));
  try{
   let receipt;
   if(demo)receipt=parseBulkReviewReceipt(demoBulkReviewReceipt(captured,{messages:visibleMessages,history:visibleHistory,completions:reviewRows,states,expired:visibleExpired}),captured);
   else{
    const response=await request('/api/review',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(captured)});
    const body=await response.json();if(authEpoch.current!==epoch||!tokenRef.current)return;
    if(!response.ok)throw new Error(body?.error||'Could not save these reviews. Your history is unchanged.');
    receipt=parseBulkReviewReceipt(body,captured);
   }
   if(authEpoch.current!==epoch)return;
   if(demo){setDemoReviewed(current=>mergeReviews(current,receipt.reviewed));setDemoCompleted(current=>({...current,...receipt.completed}));}
   else{
    setReviewed(current=>mergeReviews(current,receipt.reviewed));setCompleted(current=>({...current,...receipt.completed}));
    // Invalidate reads started before the atomic acknowledgement so an old
    // history response cannot resurrect records removed by retention.
    messageGeneration.current++;etags.current.delete('/api/messages');etags.current.delete('/api/review?details=1');
    await retryHistory();
   }
   if(authEpoch.current===epoch)setBulkReviews(current=>({...current,[scope]:{busy:false,message:bulkReviewFeedback(receipt),error:false}}));
  }catch(caught){
   if(authEpoch.current===epoch)setBulkReviews(current=>({...current,[scope]:{busy:false,message:caught instanceof Error?caught.message:'Could not confirm the reviews. Refresh history before retrying.',error:true}}));
  }finally{
   if(authEpoch.current===epoch){bulkLocks.current.delete(scope);setReviewing(current=>({...current,...Object.fromEntries(ids.map(id=>[id,false]))}));}
  }
 },[bulkPrefix,demo,historyLoaded,reviewsLoaded,request,retryHistory,visibleMessages,visibleHistory,reviewRows,states,visibleExpired]);
 const reviewArchive=useCallback((id:AgentId,ids:string[])=>{void reviewMany({action:'archive',agentId:id,ids});},[reviewMany]);
 const reviewAll=useCallback((ids:string[])=>{void reviewMany({action:'reviews',ids});},[reviewMany]);
 async function send(e:React.FormEvent){
  e.preventDefault();if(!selected||!drafts[selected]?.trim()||sending||selected==='designer'&&(voiceBusy||imageDraft.items.length>0&&!imageDraft.ready))return;
  if(demo){setError('Switch to live to send.');return;}if(!sessionToken)return;
  const epoch=authEpoch.current;setSending(true);setError('');
  const agentId=selected,submittedDraft=drafts[agentId],prompt=submittedDraft.trim(),attachments=agentId==='designer'?imageDraft.attachments():[];
  if(attachments.length&&imageDraft.messageId()?.slice(0,8)!==new Date().toISOString().slice(0,10).replaceAll('-','')&&!messageRequest.current){setSending(false);setError('This image draft is from a previous day. Remove and reattach its images; your text stays here.');return;}
  if(!messageRequest.current||messageRequest.current.prompt!==prompt||messageRequest.current.agentId!==selected||JSON.stringify(messageRequest.current.attachments||[])!==JSON.stringify(attachments))messageRequest.current={id:attachments.length?imageDraft.messageId()!:new Date().toISOString().slice(0,10).replaceAll('-','')+'-'+crypto.randomUUID(),agentId:selected,prompt,...(attachments.length?{attachments}:{})};
  const attempt=messageRequest.current,attemptId=attempt.id;if(attachments.length)imageSubmission.current={id:attemptId,draft:submittedDraft,prompt,attachments};
  try{const r=await request('/api/messages',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(attempt)});const message=await r.json();if(authEpoch.current!==epoch)return;if(!r.ok)throw new Error(message.error||'Message not sent.');messageGeneration.current++;etags.current.delete('/api/messages');setMessages(v=>[...v.filter(m=>m.id!==message.id),message]);setDrafts(v=>clearSubmittedDraft(v,agentId,submittedDraft));if(attachments.length&&imageAcceptance({message,draftId:imageDraft.messageId(),attachments:imageDraft.attachments(),submission:imageSubmission.current,draft:draftsRef.current.designer||''})){acceptedImageReceipt.current=attemptId;imageDraft.clear();if(imageSubmission.current?.id===attemptId)imageSubmission.current=null;}if(messageRequest.current===attempt)messageRequest.current=null;}
  catch(e){if(authEpoch.current===epoch&&acceptedImageReceipt.current!==attemptId)setError(e instanceof Error?e.message:'Message not sent.');}
  finally{if(authEpoch.current===epoch)setSending(false);}
 }

 async function toggleFullscreen(){try{if(document.fullscreenElement)await document.exitFullscreen();else await document.documentElement.requestFullscreen();}catch{setError('Fullscreen is unavailable in this browser.');}}
 function toggleDemo(){const epoch=Date.now();setDemo(value=>!value);setDemoEpoch(epoch);setDemoReviewed({});setDemoCompleted({...Object.fromEntries(demoHistory(epoch).completions.filter(item=>item.agentId==='contacts').map(item=>[item.id,true])),[completionKey('outreach',new Date(epoch-20*60000).toISOString())!]:true});}
 return <div className={`game-shell ${unlock?'office-locked':''}`}><div className="office-stage" inert={unlock} aria-hidden={unlock?true:undefined}>
  <Office states={states} selected={selected} onSelect={choose} onProfile={setProfile} night={night} paused={paused||unlock||!!profile||!!wardrobe||creatingAgent||boardOpen} reviewed={reviews} pendingCounts={pendingCounts} online={online}/>
  <OfficeClock onNightChange={setAutoNight}/>
  <OfficeBoard data={demo?null:board.data} error={board.error} busyIds={board.busyIds} onOpen={openBoardAt} onUpdate={board.update} expanded={sidebarExpanded} onExpandedChange={setSidebarExpanded} overChat={!!selected&&sidebar.narrow&&sidebarExpanded} preferenceError={sidebar.error} hidden={!!panel||boardOpen||!!profile||!!wardrobe||creatingAgent}/>
  <div className="hud-top-left"><HqBrand onClick={()=>{setSelected(null);setPanel(null);}}/><button type="button" className="sidebar-toggle" aria-label={sidebarExpanded?"Collapse sidebar":"Expand sidebar"} aria-expanded={sidebarExpanded} aria-controls="office-quick-board" title={sidebarExpanded?"Collapse sidebar":"Expand sidebar"} onClick={()=>setSidebarExpanded(!sidebarExpanded)}>{sidebarExpanded?<PanelLeftClose size={18}/>:<PanelLeftOpen size={18}/>}</button>{demo&&<button className="demo-badge" onClick={()=>setDemo(false)}>Demo <X size={12}/></button>}</div>
  <div className="hud-top-right"><LowUsageControl request={demo?undefined:request} calendar={board.data?.calendar} key={unlock?'usage-locked':'usage-unlocked'} lowPower={lowPower.enabled} onChange={lowPower.setEnabled} usage={demo?null:board.data?.usage??null} loading={board.loading} error={demo?'Source schedule is unavailable in Demo.':board.error} preferenceError={lowPower.error}/><button className={`signal-badge ${online?'connected':''}`} title={connection==='locked'?'Unlock office':online?'Bridge connected':serviceError||'Bridge offline'} onClick={()=>openPanel('settings')}><i/>{connection==='locked'&&!demo?<LockKeyhole size={13}/>:<Radio size={14}/>}</button><OfficeLighting key={unlock?'locked':'unlocked'} mode={lightingMode} night={night} onChange={setLightingMode}/><Button label={fullscreen?'Exit fullscreen':'Fullscreen'} onClick={()=>void toggleFullscreen()}>{fullscreen?<Minimize size={17}/>:<Maximize size={17}/>}</Button></div>
  <div className={`hud-bottom ${profileStyles.loadout}`}><MemoAgentDock states={states} reviewed={reviews} online={online} selected={selected} pendingCounts={pendingCounts} onSelect={choose} onCreate={openCreator} disabled={unlock}/><div className="hud-dock"><Button label="Activity" active={panel==='activity'} badge={activityCount} onClick={()=>openPanel('activity')}><Activity size={19}/></Button><Button label="Workflows" active={panel==='workflow'} onClick={()=>openPanel('workflow')}><GitBranch size={19}/></Button><Button label="Stats" badge={toReview} active={panel==='stats'} onClick={()=>openPanel('stats')}><BarChart3 size={19}/></Button><Button label="Blackboard" badge={board.error||board.data&&['stale','error','waiting'].includes(board.data.calendar.status)?'!':undefined} active={boardOpen} onClick={openBoard}><ClipboardList size={19}/></Button><span className="dock-divider"/><Button label={motion.enabled?'Pause animations':'Resume animations'} active={!motion.enabled} onClick={()=>motion.setEnabled(!motion.enabled)}>{!motion.enabled?<Play size={17}/>:<Pause size={17}/>}</Button><button type="button" data-hq-refresh className="hud-button" aria-label="Refresh HQ" title={demo?"Switch off Demo to refresh HQ.":refreshLabel} aria-busy={hqRefresh.busy} disabled={refreshBlocked||hqRefresh.busy} onClick={refreshHq}>{hqRefresh.busy?<RefreshCw className="spin" size={17}/>:hqRefresh.result==='success'?<Check size={17}/>:hqRefresh.result==='error'?<TriangleAlert size={17}/>:<RefreshCw size={17}/>}</button><Button label="Settings" active={panel==='settings'} onClick={()=>openPanel('settings')}><SlidersHorizontal size={19}/></Button></div></div>
  {!unlock&&!demo&&reminders.due.length>0&&!selected&&!panel&&!boardOpen&&!profile&&!wardrobe&&!creatingAgent&&<button type="button" className="jenn-due-notice" onClick={()=>{choose('jenn');setRemindersOpen(true);}}><Bell size={15}/><span>Jenn · {reminders.due.length} {reminders.due.length===1?'reminder':'reminders'} due<small>{reminders.due[0].prompt}</small></span></button>}
  {chosen&&state&&<section ref={chatRef} className={`floating-panel chat-panel ${chosen.id==='proposal'&&pipelineTab==='tracker'?'pipeline-chat-panel':''}`} role="dialog" aria-label={`Chat with ${chosen.name}`}>
   <header className={`panel-header ${headerStyles.header} ${headerCollapsed?headerStyles.compact:''}`}>
    {!headerCollapsed&&<div className="chat-avatar" style={{'--agent-color':chosen.color} as React.CSSProperties}><Ryan size={54} still agentId={chosen.id}/></div>}
    <div className={headerStyles.title}><div className={profileStyles.nameRow}><h2>{chosen.name}</h2>{!headerCollapsed&&<button type="button" className={profileStyles.infoButton} onClick={()=>setProfile(chosen.id)} aria-label={`View ${chosen.name} profile`} title="Character profile" aria-haspopup="dialog"><Info size={15} aria-hidden="true"/></button>}</div>{!headerCollapsed&&<span className={`compact-status ${mode}`}>{!online||mode==='offline'?'Offline':(mode==='review'||mode==='idle'&&!!pendingCounts[chosen.id])?'Ready for review':mode==='attention'?'Needs attention':mode==='working'?'Working':'Idle'}</span>}</div>
    {!headerCollapsed&&chosen.thread&&<a className="hud-button" href={`codex://threads/${chosen.thread}`} aria-label="Open original Codex chat" title="Open in Codex"><ArrowUpRight size={17}/></a>}
    <button type="button" className="hud-button" onClick={()=>toggleHeader(chosen.id)} aria-label={`${headerCollapsed?'Expand':'Collapse'} ${chosen.name} header`} aria-expanded={!headerCollapsed} aria-controls={`agent-header-extras-${chosen.id}`} title={headerCollapsed?'Expand header':'Collapse header'}>{headerCollapsed?<ChevronDown size={17}/>:<ChevronUp size={17}/>}</button>
    <button type="button" className="hud-button" onClick={()=>setSelected(null)} aria-label="Close chat"><X size={18}/></button>
   </header>
   {headerErrors[chosen.id]&&<p className={headerStyles.preferenceError} role="status">{headerErrors[chosen.id]}</p>}
   {chosen.id==='proposal'&&<div className="pipeline-tabs" role="tablist" aria-label="Pipeline Ryan views" onKeyDown={event=>{if(!['ArrowLeft','ArrowRight','Home','End'].includes(event.key))return;event.preventDefault();const next=event.key==='Home'?'chat':event.key==='End'?'tracker':pipelineTab==='chat'?'tracker':'chat';setPipelineTab(next);event.currentTarget.querySelector<HTMLButtonElement>(`[data-pipeline-tab="${next}"]`)?.focus();}}><button type="button" id="pipeline-chat-tab" role="tab" data-pipeline-tab="chat" tabIndex={pipelineTab==='chat'?0:-1} aria-selected={pipelineTab==='chat'} aria-controls="pipeline-chat-panel" onClick={()=>setPipelineTab('chat')}>Chat</button><button type="button" id="pipeline-tracker-tab" role="tab" data-pipeline-tab="tracker" tabIndex={pipelineTab==='tracker'?0:-1} aria-selected={pipelineTab==='tracker'} aria-controls="pipeline-tracker-panel" onClick={()=>setPipelineTab('tracker')}>Pipeline tracker</button></div>}
   <div id={chosen.id==='proposal'?'pipeline-chat-panel':undefined} role={chosen.id==='proposal'?'tabpanel':undefined} aria-labelledby={chosen.id==='proposal'?'pipeline-chat-tab':undefined} style={{display:chosen.id==='proposal'&&pipelineTab==='tracker'?'none':'contents'}}>
   <div id={`agent-header-extras-${chosen.id}`} hidden={headerCollapsed} style={{display:headerCollapsed?'none':'contents'}}>
   {chosen.id==='manager'&&<ManagerResources request={studioRequest} disabled={demo||unlock} isAuthorized={studioAuthorized}/>}
   {chosen.id==='proposal'&&<StudioLaunchControl request={studioRequest} disabled={demo||unlock} isAuthorized={studioAuthorized}/>}
   {chosen.id==='jenn'&&<div className="jenn-reminder-drawer"><button type="button" className="jenn-reminder-toggle" aria-expanded={remindersOpen} onClick={()=>setRemindersOpen(value=>!value)}><Bell size={15}/><span>Reminders{reminders.due.length?` · ${reminders.due.length} due`:''}</span><ChevronDown size={14}/></button>{remindersOpen&&<div className="jenn-reminder-content"><JennReminders reminders={reminders}/></div>}</div>}
   </div>
   <ChatHistory visible={chosen.id!=='proposal'||pipelineTab==='chat'} request={request} key={`${demo?'demo':'live'}-${chosen.id}`} agent={chosen} state={state} states={states} messages={visibleMessages} history={visibleHistory} completions={reviewRows} expired={visibleExpired} pending={reviewing} loading={!demo&&!historyLoaded} error={demo?'':historyError||(!reviewsLoaded?serviceError:'')} reviewReady={demo||reviewsLoaded} online={online} focusId={chatTarget} bulkState={bulkReviews[`${bulkPrefix}:archive:${chosen.id}`]} onDone={review} onArchiveDone={reviewArchive} onRetry={retryHistory}/>
   {error&&<p className="inline-error" role="alert">{error}</p>}
   <form className={`prompt-composer ${imageDrag?'image-drag':''}`} method="post" onSubmit={send} onDragOver={event=>{if(chosen.id==='designer'&&event.dataTransfer.types.includes('Files')){event.preventDefault();event.dataTransfer.dropEffect=sending||demo?'none':'copy';setImageDrag(!sending&&!demo);}}} onDragLeave={event=>{if(!event.currentTarget.contains(event.relatedTarget as Node))setImageDrag(false);}} onDrop={event=>{if(chosen.id==='designer'&&event.dataTransfer.files.length){event.preventDefault();setImageDrag(false);if(!sending&&!demo)void imageDraft.add(Array.from(event.dataTransfer.files));}}} onPaste={event=>{if(chosen.id==='designer'&&event.clipboardData.files.length){event.preventDefault();if(!sending&&!demo)void imageDraft.add(Array.from(event.clipboardData.files));}}}><textarea aria-label={`Message ${chosen.name}`} placeholder={chosen.id==='manager'?'Summarize, plan, or delegate…':`Message ${chosen.name}…`} value={drafts[chosen.id]||''} maxLength={4000} onChange={e=>setDrafts(v=>({...v,[chosen.id]:e.target.value}))} onKeyDown={e=>{if(e.key==='Enter'&&!e.shiftKey&&!e.nativeEvent.isComposing&&e.nativeEvent.keyCode!==229){e.preventDefault();if(!e.repeat)e.currentTarget.form?.requestSubmit();}}}/>{chosen.id==='designer'&&<ImageDraft draft={imageDraft} disabled={sending||demo||unlock}/>} {chosen.id==='designer'&&!unlock&&!profile&&!wardrobe&&!creatingAgent&&!boardOpen&&<DesignerVoiceInput disabled={sending} onBusyChange={setVoiceBusy} remainingChars={Math.max(0,4000-(drafts.designer?.length||0)-(drafts.designer?1:0))} onInsert={insertVoice}/>}<div className="composer-bottom">{chosen.thread?<a href={`codex://threads/${chosen.thread}`}><span className="codex-symbol">✳</span>Codex<ArrowUpRight size={11}/></a>:<span><span className="codex-symbol">✳</span>Manager · Codex</span>}<button className="send-button" type="submit" disabled={!hydrated||sending||chosen.id==='designer'&&(voiceBusy||imageDraft.items.length>0&&!imageDraft.ready)||!drafts[chosen.id]?.trim()} aria-label="Send to Codex">{sending?<RefreshCw className="spin" size={16}/>:<Send size={17}/>}</button></div></form>
   </div>
   {chosen.id==='proposal'&&pipelineTab==='tracker'&&<PipelineTracker headerCollapsed={headerCollapsed} data={demo?null:board.data?.pipeline??null} loading={board.loading} error={board.error} onRefresh={board.refresh} onVisibility={board.pipelineVisibility} onEdit={queuePipelineChange} edits={demo?[]:pipelineEdits} online={online} busyIds={board.busyIds} demo={demo}/>}
  </section>}
  {panel&&<section className={`floating-panel utility-panel ${panel==='workflow'?`wide-panel ${profileStyles.workflowWindow}`:panel==='stats'?'review-panel':''}`} role="dialog" aria-label={panel}><header className="panel-header"><h2>{panel==='activity'?'Activity':panel==='workflow'?'Workflows':panel==='stats'?'Reviews & shortcuts':'Settings'}</h2><button className="hud-button" aria-label="Close panel" onClick={()=>setPanel(null)}><X size={18}/></button></header>
   {panel==='workflow'&&<Workflow states={states} events={eventList} messages={visibleMessages} online={online} demo={demo} paused={paused||unlock||!!profile||!!wardrobe||creatingAgent||boardOpen} onSelect={choose} onCreate={openCreator}/>}
   {panel==='activity'&&<><div className="activity-filters"><label><Search size={15}/><input aria-label="Search activity" placeholder="Search tasks or agents" value={query} onChange={e=>setQuery(e.target.value)}/></label><select aria-label="Filter agent" value={filter} onChange={e=>setFilter(e.target.value)}><option value="all">All</option>{agents.map(a=><option key={a.id} value={a.id}>{a.name}</option>)}</select></div><div className="scroll-panel">{!demo&&!historyLoaded&&<p className="review-load-state" role="status">Loading saved tasks…</p>}{!demo&&historyError&&<div className="review-load-state" role="status"><span>{historyError}</span><button type="button" onClick={()=>void retryHistory()}>Retry</button></div>}{filteredTasks.map(row=><button className="event-row" key={row.id} onClick={()=>choose(row.agentId,row.completionId)}><i style={{background:agents.find(a=>a.id===row.agentId)?.color}}/><div><strong>{row.title}</strong><span>{agents.find(a=>a.id===row.agentId)?.name} · {row.kind==='attention'?'Needs attention':row.done?'Done':'Task complete · To review'}</span></div><time>{relative(row.at,now)}</time></button>)}{!filteredTasks.length&&(demo||historyLoaded)&&!historyError&&<div className="empty-state">{taskRows.length?'No matching tasks':'No completed tasks or current attention'}{(query||filter!=='all')&&<button type="button" className="settings-action" onClick={()=>{setQuery('');setFilter('all');}}>Clear filters</button>}</div>}</div></>}
   {panel==='stats'&&<ReviewSheet states={states} events={eventList} history={visibleHistory} expired={visibleExpired} reviewed={reviews} completed={completions} online={online} pending={reviewing} loading={!demo&&(!historyLoaded||!reviewsLoaded)} error={demo?'':historyError||serviceError} onRetry={retryHistory} bulkState={bulkReviews[`${bulkPrefix}:reviews:all`]} onDone={review} onAllDone={reviewAll} onSelect={choose} onPanel={openPanel}/>}
   {panel==='settings'&&<div className="settings-panel"><ReleaseStatus busy={sending||voiceBusy||imageDraft.items.length>0||!!reminders.busy||!!reminders.draft.prompt||!!reminders.draft.time||Object.values(drafts).some(Boolean)||Object.values(reviewing).some(Boolean)||bulkLocks.current.size>0||board.busyIds.size>0||!!profile||!!wardrobe||creatingAgent||boardOpen}/>{serviceError&&<p className="inline-error" role="status">{serviceError}</p>}<a className="setting-row" href="https://vercel.com/pangea6/~/settings/billing" target="_blank" rel="noopener noreferrer"><span>Usage alert</span><b>US$10 <ArrowUpRight size={12}/></b></a><div className="setting-row"><span><Radio size={16}/>Bridge</span><b className={online?'online-text':''}>{connection==='locked'?'Locked':online?'Online':'Offline'}</b></div><div className="setting-row"><span><Gamepad2 size={16}/>Demo</span><button role="switch" aria-checked={demo} aria-label="Demo mode" className={`toggle ${demo?'on':''}`} onClick={toggleDemo}><i/></button></div><div className="setting-row lighting-setting"><span>{night?<Moon size={16}/>:<Sun size={16}/>}Lighting</span><LightingOptions mode={lightingMode} onChange={setLightingMode}/></div><div className="setting-row"><span><Pause size={16}/>Animations</span><button role="switch" aria-checked={motion.enabled} aria-label="Animations" className={`toggle ${motion.enabled?'on':''}`} onClick={()=>motion.setEnabled(!motion.enabled)}><i/></button></div><p className="release-hint">{motion.reduced?'System Reduce Motion is active; your saved preference will apply when it is off.':'Animations are independent of Low Power. Motion uses this device’s graphics; network checks stay unchanged.'}</p>{motion.error&&<p className="inline-error" role="status">{motion.error}</p>}<button type="button" data-hq-refresh className="settings-action" disabled={refreshBlocked||hqRefresh.busy} aria-busy={hqRefresh.busy} onClick={refreshHq}><RefreshCw size={16} className={hqRefresh.busy?"spin":undefined}/>{hqRefresh.busy?"Refreshing HQ…":"Refresh HQ (live data)"}</button><p className="release-hint">Updates saved activity, chats, reviews, calendar, pipeline and reminders. Keeps this sign-in and your drafts. Site updates still load separately.</p>{hqRefresh.message&&<p className={hqRefresh.result==='error'?"inline-error":"release-hint"}>{hqRefresh.message}</p>}<button className="settings-action" onClick={lockOffice}><LogOut size={16}/>Lock</button><a className="settings-action" href="https://github.com/Ryanx-ai/ryancagents" target="_blank" rel="noreferrer"><GitBranch size={16}/>Source<ArrowUpRight size={13}/></a></div>}
  </section>}
  <span role="status" aria-live="polite" style={{position:"absolute",width:1,height:1,padding:0,margin:-1,overflow:"hidden",clipPath:"inset(50%)",whiteSpace:"nowrap",border:0}}>{hqRefresh.message}</span>
  {error&&!selected&&!unlock&&<button className="toast" onClick={()=>setError('')}>{error}<X size={14}/></button>}
  </div>
  {!unlock&&boardOpen&&<Blackboard initialTab={boardEntry.tab} initialNoteId={boardEntry.noteId} data={board.data} loading={board.loading} error={demo?"Switch off Demo to use your live blackboard.":board.error} busyIds={board.busyIds} onRefresh={()=>board.refresh()} onCreate={board.create} onUpdate={board.update} onTag={board.tag} onOpportunityEdit={board.editOpportunity} onClose={()=>setBoardOpen(false)}/>}
  {!unlock&&creatingAgent&&<AgentCreator onClose={()=>setCreatingAgent(false)}/>}
  {!unlock&&profileAgent&&<CharacterCard agent={profileAgent} onClose={()=>setProfile(null)} onWardrobe={()=>openWardrobe(profileAgent.id)}/>}
  {!unlock&&wardrobeAgent&&<Wardrobe key={wardrobeAgent.id} agent={wardrobeAgent} onClose={()=>setWardrobe(null)}/>}
  {unlock&&<div className="modal-scrim"><form className="unlock-dialog" method="post" role="dialog" aria-modal="true" aria-label="Unlock office" autoComplete="off" onSubmit={login}><header><LockKeyhole size={22}/><h2>Unlock office</h2></header><label>Office access key<input type="password" autoComplete="new-password" name="office-access" value={accessKey} onChange={e=>setAccessKey(e.target.value)} autoFocus required/></label><label>Personal access key<input type="password" autoComplete="new-password" name="personal-access" value={personalKey} onChange={e=>setPersonalKey(e.target.value)} required/></label><p className="unlock-protection"><LockKeyhole size={12}/>Bot-protected access</p>{error&&<p className="inline-error" role="alert">{error}</p>}<button className="primary-button" disabled={!hydrated||unlocking}>{unlocking?'Checking…':'Unlock'}<ArrowUpRight size={16}/></button></form></div>}

 </div>;
}
