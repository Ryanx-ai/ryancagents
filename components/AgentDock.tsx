'use client';
import {useEffect,useId,useRef,useState,type CSSProperties,type PointerEvent as ReactPointerEvent} from 'react';
import {ArrowDown,ArrowUp,ChevronsLeft,GripVertical,Plus,RotateCcw,X} from 'lucide-react';
import {agents,emptyAgents,type AgentId,type AgentState} from '../lib/model';
import {avatarMode} from '../lib/game-state.mjs';
import {AGENT_DOCK_KEY,DOCK_QUICKLINK_COUNT,defaultAgentDock,readAgentDock,saveAgentDock,moveDockAgent,dockPointerIntent,createDockClickGuard,type AgentDockChange} from '../lib/agent-dock.mjs';
import {Ryan} from './Office';
import styles from './AgentDock.module.css';

const knownIds=agents.map(agent=>agent.id);
type Props={states:AgentState[];reviewed:Record<string,string>;online:boolean;selected:AgentId|null;pendingCounts?:Partial<Record<AgentId,number>>;onSelect:(id:AgentId)=>void;onCreate:()=>void;disabled?:boolean};
type Gesture={id:AgentId;pointerId:number;pointerType:string;button:HTMLButtonElement;started:number;x:number;y:number;lastX:number;lastY:number;scrollStart:number;scrolling:boolean;dragging:boolean;order:string[];centers:number[];target:number;timer:ReturnType<typeof setTimeout>|null};

export default function AgentDock({states,reviewed,online,selected,pendingCounts={},onSelect,onCreate,disabled=false}:Props){
 const [preferences,setPreferences]=useState(()=>defaultAgentDock(knownIds));
 const [loaded,setLoaded]=useState(false),[saving,setSaving]=useState(false),[error,setError]=useState('');
 const [arranging,setArranging]=useState(false),[announcement,setAnnouncement]=useState('');
 const [preview,setPreview]=useState<string[]|null>(null),[ghost,setGhost]=useState<{id:AgentId;x:number;y:number}|null>(null);
 const root=useRef<HTMLElement>(null),strip=useRef<HTMLDivElement>(null),arrangeButton=useRef<HTMLButtonElement>(null);
 const gesture=useRef<Gesture|null>(null),frame=useRef<number|null>(null),savingRef=useRef(false),mounted=useRef(false),disabledRef=useRef(disabled);
 const [clickGuard]=useState(createDockClickGuard);
 disabledRef.current=disabled;
 const panelId=useId(),helpId=useId();
 const canEdit=loaded&&!saving&&!error&&!disabled;
 const order=preview||preferences.order;
 const visible=preferences.collapsed?order.slice(0,DOCK_QUICKLINK_COUNT):order;
 const hiddenCount=Math.max(0,order.length-DOCK_QUICKLINK_COUNT);

 function stopGesture(cancelled=false){
  const current=gesture.current;gesture.current=null;
  if(current?.timer)clearTimeout(current.timer);
  if(frame.current!==null)cancelAnimationFrame(frame.current);frame.current=null;
  if(current?.dragging||current?.scrolling)clickGuard.suppress();
  if(current?.button.hasPointerCapture(current.pointerId))current.button.releasePointerCapture(current.pointerId);
  setPreview(null);setGhost(null);
  if(cancelled&&current?.dragging)setAnnouncement('Reorder cancelled.');
  return current;
 }
 const cancelRef=useRef(()=>{});cancelRef.current=()=>{stopGesture(true);};
 const moveRef=useRef<(event:PointerEvent)=>void>(()=>{}),upRef=useRef<(event:PointerEvent)=>void>(()=>{});
 function refresh(){
  const result=readAgentDock(knownIds);setPreferences(result.preferences);setError(result.error||'');setLoaded(true);
 }
 const refreshRef=useRef(refresh);refreshRef.current=refresh;
 useEffect(()=>{
  mounted.current=true;refreshRef.current();
  const changed=(event:StorageEvent)=>{if(event.key===AGENT_DOCK_KEY||event.key===null){cancelRef.current();refreshRef.current();}};
  const restored=()=>{cancelRef.current();refreshRef.current();};
  const visibility=()=>{if(document.hidden)cancelRef.current();else refreshRef.current();};
  const escape=(event:KeyboardEvent)=>{if(event.key==='Escape'&&gesture.current){event.preventDefault();event.stopPropagation();cancelRef.current();}};
  const moving=(event:PointerEvent)=>moveRef.current(event),released=(event:PointerEvent)=>upRef.current(event),cancelled=(event:PointerEvent)=>{if(gesture.current?.pointerId===event.pointerId)cancelRef.current();};
  window.addEventListener('storage',changed);window.addEventListener('pageshow',restored);window.addEventListener('blur',cancelRef.current);
  window.addEventListener('pointermove',moving,{passive:false});window.addEventListener('pointerup',released);window.addEventListener('pointercancel',cancelled);
  document.addEventListener('visibilitychange',visibility);document.addEventListener('keydown',escape,true);
  const cancel=cancelRef.current;
  return()=>{mounted.current=false;cancel();window.removeEventListener('storage',changed);window.removeEventListener('pageshow',restored);window.removeEventListener('blur',cancel);window.removeEventListener('pointermove',moving);window.removeEventListener('pointerup',released);window.removeEventListener('pointercancel',cancelled);document.removeEventListener('visibilitychange',visibility);document.removeEventListener('keydown',escape,true);};
 },[]);
 useEffect(()=>{if(disabled){cancelRef.current();setArranging(false);}},[disabled]);
 useEffect(()=>{
  if(!arranging)return;
  const outside=(event:PointerEvent)=>{if(event.target instanceof Node&&!root.current?.contains(event.target))setArranging(false);};
  document.addEventListener('pointerdown',outside);return()=>document.removeEventListener('pointerdown',outside);
 },[arranging]);

 async function save(change:AgentDockChange,message:string,focus?:()=>void){
  if(!canEdit||savingRef.current)return;
  savingRef.current=true;setSaving(true);
  try{
   const write=()=>{if(!mounted.current||disabledRef.current)throw new Error('Shortcut change cancelled.');return saveAgentDock(change,knownIds);};
   const next=navigator.locks?await navigator.locks.request(AGENT_DOCK_KEY,write):write();
   if(mounted.current){setPreferences(next);setError('');setAnnouncement(message);if(!disabledRef.current&&focus)requestAnimationFrame(focus);}
  }catch(caught){if(mounted.current)setError(caught instanceof Error?caught.message:'Shortcuts could not be saved. Previous preferences were kept.');}
  finally{savingRef.current=false;if(mounted.current)setSaving(false);}
 }
 function updateDrag(current:Gesture){
  if(!strip.current||!root.current)return;
  const shifted=strip.current.scrollLeft-current.scrollStart;
  let target=0;
  for(let i=1;i<current.centers.length;i++)if(Math.abs(current.lastX-(current.centers[i]-shifted))<Math.abs(current.lastX-(current.centers[target]-shifted)))target=i;
  if(target!==current.target){
   current.target=target;const rest=current.order.filter(id=>id!==current.id);
   setPreview(moveDockAgent(current.order,current.id,rest[target]??null));
  }
  const bounds=root.current.getBoundingClientRect();setGhost({id:current.id,x:current.lastX-bounds.left-23,y:current.lastY-bounds.top-24});
 }
 function dragFrame(){
  const current=gesture.current;
  if(!current?.dragging||!strip.current){frame.current=null;return;}
  const bounds=strip.current.getBoundingClientRect();
  const direction=current.lastX<bounds.left+22?-1:current.lastX>bounds.right-22?1:0;
  if(direction)strip.current.scrollLeft+=direction*5;
  updateDrag(current);frame.current=requestAnimationFrame(dragFrame);
 }
 function beginDrag(current:Gesture){
  if(gesture.current!==current||current.scrolling||disabledRef.current)return;
  if(current.timer)clearTimeout(current.timer);current.timer=null;current.dragging=true;clickGuard.suppress();
  setArranging(false);setPreview([...current.order]);
  setAnnouncement(`Moving ${agents.find(agent=>agent.id===current.id)!.name}. Drop to save or press Escape to cancel.`);
  updateDrag(current);frame.current=requestAnimationFrame(dragFrame);
 }
 function pointerDown(event:ReactPointerEvent<HTMLButtonElement>,id:AgentId){
  clickGuard.pointerDown();
  if(!canEdit||gesture.current||event.button!==0||!event.isPrimary||!strip.current)return;
  const button=event.currentTarget;
  const current:Gesture={id,pointerId:event.pointerId,pointerType:event.pointerType,button,started:performance.now(),x:event.clientX,y:event.clientY,lastX:event.clientX,lastY:event.clientY,scrollStart:strip.current.scrollLeft,scrolling:false,dragging:false,order:[...preferences.order],centers:[...strip.current.querySelectorAll<HTMLButtonElement>('[data-agent-id]')].map(node=>{const box=node.getBoundingClientRect();return box.left+box.width/2;}),target:preferences.order.indexOf(id),timer:null};
  gesture.current=current;button.setPointerCapture(event.pointerId);
  if(event.pointerType==='touch')current.timer=setTimeout(()=>{if(gesture.current===current&&!current.scrolling)beginDrag(current);},280);
 }
 function pointerMove(event:PointerEvent){
  const current=gesture.current;if(!current||current.pointerId!==event.pointerId)return;
  current.lastX=event.clientX;current.lastY=event.clientY;
  if(current.scrolling){if(strip.current)strip.current.scrollLeft=current.scrollStart-(event.clientX-current.x);return;}
  if(!current.dragging){
   const intent=dockPointerIntent({pointerType:current.pointerType,elapsed:performance.now()-current.started,distance:Math.hypot(event.clientX-current.x,event.clientY-current.y)});
   if(intent==='scroll'){current.scrolling=true;if(current.timer)clearTimeout(current.timer);if(strip.current)strip.current.scrollLeft=current.scrollStart-(event.clientX-current.x);return;}
   if(intent==='drag')beginDrag(current);
  }
  if(current.dragging){event.preventDefault();updateDrag(current);}
 }
 function pointerUp(event:PointerEvent){
  if(gesture.current?.pointerId!==event.pointerId)return;
  const current=stopGesture();if(!current?.dragging)return;
  const remaining=current.order.filter(id=>id!==current.id),beforeId=remaining[current.target]??null;
  const next=moveDockAgent(current.order,current.id,beforeId);
  if(next.every((id,index)=>id===current.order[index])){setAnnouncement('Shortcut order unchanged.');return;}
  const name=agents.find(agent=>agent.id===current.id)!.name;
  void save({type:'move',id:current.id,beforeId},`${name} moved to position ${current.target+1}.`,()=>strip.current?.querySelector<HTMLButtonElement>(`[data-agent-id="${current.id}"]`)?.focus({preventScroll:true}));
 }
 moveRef.current=pointerMove;upRef.current=pointerUp;
 function move(id:string,direction:-1|1){
  const index=preferences.order.indexOf(id),target=index+direction;if(!canEdit||target<0||target>=preferences.order.length)return;
  const remaining=preferences.order.filter(value=>value!==id),name=agents.find(agent=>agent.id===id)!.name;
  void save({type:'move',id,beforeId:remaining[target]??null},`${name} moved to position ${target+1}.`,()=>root.current?.querySelector<HTMLButtonElement>(`[data-dock-move="${id}:${direction}"]`)?.focus({preventScroll:true}));
 }
 function closeArrange(){setArranging(false);arrangeButton.current?.focus({preventScroll:true});}

 return <section ref={root} className={styles.root} data-agent-dock aria-label="Agent quicklinks" onKeyDown={event=>{if(event.key==='Escape'&&arranging){event.preventDefault();event.stopPropagation();closeArrange();}}}>
  <span id={helpId} className={styles.srOnly}>Click to open chat. Drag to reorder; on touch, hold first. Use Arrange agents for keyboard controls.</span>
  <div ref={strip} className={`agent-switcher ${styles.strip}`} aria-label={preferences.collapsed?'Top three agents':'All agent shortcuts'}>
   {visible.map(id=>{
    const agent=agents.find(agent=>agent.id===id)!;const state=states.find(state=>state.id===id)||emptyAgents.find(state=>state.id===id)!;
    const mode=avatarMode(state,reviewed,online),count=pendingCounts[agent.id]||0;
    return <button key={id} type="button" data-agent-id={id} title={`${agent.name}${count?` · ${count} unfinished`:''}`} aria-label={`Select ${agent.name}${count?`, ${count} unfinished task${count===1?'':'s'}`:''}${mode==='attention'?', needs attention':''}`} aria-describedby={helpId} aria-pressed={selected===id} disabled={disabled} className={`avatar-shortcut ${styles.avatar} ${selected===id?'active':''} ${ghost?.id===id?styles.moving:''}`} style={{'--agent-color':agent.color} as CSSProperties} onPointerDown={event=>pointerDown(event,agent.id)} onContextMenu={event=>{if(gesture.current)event.preventDefault();}} onClick={event=>{if(!clickGuard.shouldOpen(event.detail)){event.preventDefault();event.stopPropagation();return;}onSelect(agent.id);}}>
     <Ryan size={54} still agentId={agent.id}/><span className="shortcut-status" aria-hidden="true">{mode==='attention'?'!':count?'★':mode==='working'?'•':''}</span>{count>0&&<span className={styles.unfinishedCount} aria-hidden="true">{count}</span>}
    </button>;
   })}
  </div>
  <div className={styles.controls}>
   {hiddenCount>0&&<button type="button" className={styles.control} disabled={!canEdit} title={preferences.collapsed?'Show all agents':'Show top three agents'} aria-label={preferences.collapsed?`Show ${hiddenCount} more agents`:'Collapse to top three agents'} aria-expanded={!preferences.collapsed} onClick={()=>void save({type:'collapse',collapsed:!preferences.collapsed},preferences.collapsed?'All agent shortcuts shown.':'Top three agent shortcuts shown.')}>
    {preferences.collapsed?<span className={styles.more}>+{hiddenCount}</span>:<ChevronsLeft size={17} aria-hidden="true"/>}
   </button>}
   <button ref={arrangeButton} type="button" className={`${styles.control} ${arranging?styles.activeControl:''}`} disabled={!canEdit} aria-label="Arrange agents" title="Arrange agents" aria-expanded={arranging} aria-controls={panelId} onClick={()=>setArranging(value=>!value)}><GripVertical size={18} aria-hidden="true"/></button>
   <button type="button" className={`${styles.control} ${styles.add}`} disabled={disabled} aria-label="Create agent" title="Create agent" onClick={()=>{setArranging(false);onCreate();}}><Plus size={21} strokeWidth={1.5} aria-hidden="true"/></button>
  </div>
  {arranging&&<section id={panelId} className={styles.arrange} aria-label="Arrange agent shortcuts">
   <header><div><strong>Quicklinks</strong><p>Your first three appear when collapsed.</p></div><button type="button" className={styles.close} aria-label="Close arrange agents" onClick={closeArrange}><X size={17}/></button></header>
   <ol>{preferences.order.map((id,index)=>{const agent=agents.find(agent=>agent.id===id)!;return <li key={id}><span className={`${styles.position} ${index<DOCK_QUICKLINK_COUNT?styles.topThree:''}`}>{index+1}</span><span className={styles.agentName}>{agent.name}</span><button type="button" data-dock-move={`${id}:-1`} aria-label={`Move ${agent.name} earlier`} aria-disabled={!canEdit||index===0} onClick={()=>move(id,-1)}><ArrowUp size={16} aria-hidden="true"/></button><button type="button" data-dock-move={`${id}:1`} aria-label={`Move ${agent.name} later`} aria-disabled={!canEdit||index===preferences.order.length-1} onClick={()=>move(id,1)}><ArrowDown size={16} aria-hidden="true"/></button></li>;})}</ol>
   <p className={styles.arrangeHint}>{saving?'Saving…':'Drag shortcuts or use the arrows. Saved in this browser.'}</p>
  </section>}
  {error&&<div className={styles.error} role="status"><span>{error}</span><button type="button" aria-label="Retry loading agent shortcuts" onClick={()=>refreshRef.current()}><RotateCcw size={15}/></button></div>}
  {ghost&&<div className={styles.ghost} aria-hidden="true" style={{left:ghost.x,top:ghost.y}}><Ryan size={54} still agentId={ghost.id}/></div>}
  <span className={styles.srOnly} role="status" aria-live="polite">{announcement}</span>
 </section>;
}
