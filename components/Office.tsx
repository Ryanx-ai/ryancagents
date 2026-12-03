"use client";
import {memo,useEffect,useRef,useState} from 'react';
import {agents,emptyAgents,type AgentState,type AgentId,type Status} from '../lib/model';
import {avatarMode,needsReview,nextCompletionCue,ambientStep,activityBubble} from '../lib/game-state.mjs';
import styles from './Office.module.css';
import {useWardrobe,useJennOutfit} from './WardrobeProvider';
import {useRyanSheet} from './useRyanSheet';
import {RESEARCH_PALETTE,type Palette,type JennOutfit} from '../lib/wardrobe.mjs';
import JennSprite from './JennSprite';
import dayPlate from '../public/office/ryan-hq-day.webp';
import nightPlate from '../public/office/ryan-hq-night.webp';

import {officeLayout,officePlaces as places} from '../lib/office-layout.mjs';
type RyanProps={status?:Status;size?:number;still?:boolean;pose?:string;manager?:boolean;agentId?:AgentId;palette?:Palette|null;jennOutfit?:JennOutfit};
export const Ryan=memo(function Ryan(props:RyanProps){return props.agentId==='jenn'?<JennAvatar {...props}/>:<RyanSprite {...props}/>;});
function JennAvatar({status='idle',size=132,still=false,pose,jennOutfit}:RyanProps){
 const saved=useJennOutfit();
 return <JennSprite outfit={jennOutfit||saved} size={size} still={still} pose={pose||status}/>;
}
function RyanSprite({status='idle',size=132,still=false,pose,manager=false,agentId,palette}:RyanProps) {
 const savedPalette=useWardrobe(agentId);
 const kind=agentId==='designer'?'designer':agentId==='manager'||manager?'manager':'standard';
 const state=pose||status;
 const row=state==='walk-right'?1:state==='walk-left'?2:state==='wave'?3:state==='celebrate'?4:state==='working'?7:state==='attention'||state==='waiting'?6:state==='error'?5:state==='review'?8:state==='look-up'?9:state==='look-down'?10:0;
 const selectedPalette=palette===undefined?savedPalette:palette;
 const sheet=useRyanSheet(kind,selectedPalette??(agentId==='research'?RESEARCH_PALETTE:undefined),still,row);
 const frames=row===3?4:row===4?5:[1,2,5,9,10].includes(row)?8:6;
 return <span aria-hidden="true" className={`ryan-sprite ${still?'still':''}`} style={{width:size,height:size*208/192,backgroundImage:`url(${sheet.url})`,backgroundSize:sheet.cropped?`${size}px ${size*208/192}px`:`${size*8}px ${size*208/192*11}px`,backgroundPositionY:sheet.cropped?0:-row*size*208/192,'--frame-end':`${-size*frames}px`,'--frames':frames} as React.CSSProperties}/>;
}
// Screen interiors stay registered to the Blender desk anchors. Furniture lives
// in the plate; only these small status displays update with agent activity.
function Monitor({x,y,agentId,color,active=false}:{x:number;y:number;agentId:string|null;color:string;active?:boolean}) {
 const m=officeLayout.monitor;
 return <g transform={`translate(${x} ${y})`} data-desk={agentId==='manager'?'manager':'worker'} data-desk-state={agentId?'occupied':'vacant'} data-agent={agentId||undefined}>
  <rect x={m.x} y={m.y} width={m.width} height={m.height} fill={active?'#233c42':'#233735'}/>
  {agentId&&<path transform={`translate(${m.x} ${m.y})`} d="M6 7H28M6 15H44M6 23H35" stroke={color} strokeWidth="2" opacity={active?.9:.25}/>}
 </g>;
}

const Actor=memo(function Actor({agent,index,state,mode,pendingCount,online,selected,onSelect,onProfile,paused,hidden}:{agent:typeof agents[number];index:number;state:AgentState;mode:string;pendingCount:number;online:boolean;selected:boolean;onSelect:(id:AgentId)=>void;onProfile:(id:AgentId)=>void;paused:boolean;hidden:boolean}) {
 const {home,floor}=places[agent.id];
 const [x,setX]=useState(home);const [ambient,setAmbient]=useState('idle');
 const [walkDuration,setWalkDuration]=useState(4200);
 const position=useRef(home);const sequence=useRef(0);const actor=useRef<HTMLDivElement>(null);
 const [cue,setCue]=useState<{seen:string|null;until:number}>();
 useEffect(()=>{if(online)setCue(previous=>nextCompletionCue(previous,state.completedAt,Date.now()));},[state.completedAt,online]);
 useEffect(()=>{if(!cue?.until)return;const timer=setTimeout(()=>setCue(previous=>previous?{...previous,until:0}:previous),Math.max(0,cue.until-Date.now()));return()=>clearTimeout(timer);},[cue?.until]);
 const celebrating=mode==='review'&&!!cue?.until&&cue.seen===state.completedAt;
 const visualMode=celebrating?'celebrate':mode;
 useEffect(()=>{
  let timer:ReturnType<typeof setTimeout>;
  const reduced=window.matchMedia('(prefers-reduced-motion: reduce)');
  const stop=()=>{clearTimeout(timer);setAmbient('idle');};
  if(agent.id==='jenn'||agent.id==='research'){setX(home);position.current=home;stop();return;}
  const freeze=()=>{const el=actor.current;if(el?.parentElement){const frozen=parseFloat(getComputedStyle(el).left)/el.parentElement.clientWidth*100;if(Number.isFinite(frozen)){setX(frozen);position.current=frozen;}}stop();};
  if(paused||hidden){freeze();return;}
  if(!['idle','offline','review'].includes(visualMode)){setX(home);position.current=home;setAmbient('idle');return;}
  if(selected){freeze();return;}
  const act=()=>{const next=ambientStep(index,sequence.current++,position.current,home);const roam=agent.id==='manager'?1.5:agent.id==='designer'?.5:1;const target=Math.max(home-roam,Math.min(home+roam,next.x));setWalkDuration(next.duration);setAmbient(next.pose.startsWith('walk')?(Math.abs(target-position.current)<.05?'idle':target>position.current?'walk-right':'walk-left'):next.pose);setX(target);position.current=target;timer=setTimeout(act,next.duration);};
  const motionChanged=()=>{freeze();if(!reduced.matches)act();};
  if(reduced.matches)freeze();else timer=setTimeout(act,200+index*450);
  reduced.addEventListener('change',motionChanged);
  return()=>{clearTimeout(timer);reduced.removeEventListener('change',motionChanged);};
 },[visualMode,home,index,paused,hidden,selected,agent.id]);
 const pose=agent.id==='research'||agent.id==='jenn'?'idle':celebrating?'celebrate':mode==='attention'?'attention':mode==='working'?'working':ambient;
 const bubble=activityBubble(state,online);
 return <div ref={actor} className={`world-ryan ${styles.actor} ${agent.id==='research'?styles.researchSpot:''} ${floor} ${agent.id} ${visualMode} ${mode==='review'&&!celebrating?'settled-review':''} ${selected?'selected':''}`} style={{left:`${x}%`,top:`${officeLayout.feet[floor]/officeLayout.size[1]*100}%`,'--agent-color':agent.color,'--walk-duration':`${walkDuration}ms`,'--sprite-duration':['idle','seated'].includes(pose)?'2.4s':pose.startsWith('walk')?'.85s':'1.2s'} as React.CSSProperties} role="group" aria-label={agent.name} data-pose={pose} data-floor={floor}>
  <button type="button" className={styles.chatHit} onClick={()=>onSelect(agent.id)} aria-label={`Talk to ${agent.name}${mode==='attention'?', needs attention':''}${pendingCount?`, ${pendingCount} unfinished task${pendingCount===1?'':'s'}`:''}`}/>
  {mode==='attention'&&<span className="attention-marker" aria-label="Needs attention">!</span>}
  {celebrating&&<><span className="yay-marker">yay!</span><span className="confetti" aria-hidden="true">{Array.from({length:8},(_,i)=><i key={i} style={{'--i':i} as React.CSSProperties}/>)}</span></>}
  {pendingCount>0&&!celebrating&&mode!=='attention'&&mode!=='working'&&<span className="review-marker" aria-label={`${pendingCount} unfinished task${pendingCount===1?'':'s'}`}>★</span>}
  {bubble&&<span className="thought-bubble" role="status"><span className="bubble-text">{bubble}</span></span>}
  <span className="sprite-shadow"/><Ryan status={state.status} size={112} pose={pose} still={paused} agentId={agent.id}/>
  <span className={`actor-name ${styles.nameplate}`}><i aria-hidden="true"/><span>{agent.name}</span>{pendingCount>0&&<span className={styles.unfinishedCount} aria-label={`${pendingCount} unfinished task${pendingCount===1?'':'s'}`}>{pendingCount}</span>}<button type="button" className={styles.profileButton} onClick={()=>onProfile(agent.id)} aria-label={`View ${agent.name} profile`} aria-haspopup="dialog" title={`View ${agent.name} profile`}><span aria-hidden="true">i</span></button></span>
 </div>;
});
function Office({states,selected,onSelect,onProfile,night,paused,reviewed,pendingCounts,online=true}:{states:AgentState[];selected:AgentId|null;onSelect:(id:AgentId)=>void;onProfile:(id:AgentId)=>void;night:boolean;paused:boolean;reviewed:Record<string,string>;pendingCounts?:Partial<Record<AgentId,number>>;online?:boolean}) {
 const camera=useRef<HTMLDivElement>(null);
 const [hidden,setHidden]=useState(false);
 useEffect(()=>{const sync=()=>setHidden(document.hidden);sync();document.addEventListener('visibilitychange',sync);return()=>document.removeEventListener('visibilitychange',sync);},[]);

 useEffect(()=>{if(selected&&camera.current){const el=camera.current;el.scrollTo({left:el.scrollWidth*places[selected].home/100-el.clientWidth/2,behavior:window.matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth'});}},[selected]);
 const working=(id:AgentId)=>states.find(s=>s.id===id)?.status==='working';
 return <div ref={camera} className={`office-camera ${night?'night':'day'} ${paused||hidden?'motion-paused':''}`}><div className={`office-world office-world--duplex ${styles.world}`}>
  <svg className={`world-art ${styles.scene}`} viewBox="0 0 1100 800" preserveAspectRatio="none" role="img" aria-label="A cosy two-storey office with four desks downstairs and two upstairs. Manager's glass suite is on the left, with Jenn by the couch and fireplace. Designer has the right upstairs desk, with Research beside him.">
   <image href={night?nightPlate.src:dayPlate.src} width="1100" height="800" preserveAspectRatio="none"/>
   {officeLayout.desks.map(d=><Monitor key={`${d.floor}-${d.x}`} x={d.x} y={d.y} agentId={d.agent} color={agents.find(a=>a.id===d.agent)?.color||'#68746c'} active={d.agent?working(d.agent as AgentId):false}/>)}
  </svg>
  {agents.map((agent,index)=>{const state=states.find(a=>a.id===agent.id)||emptyAgents.find(a=>a.id===agent.id)!;return <Actor key={agent.id} agent={agent} index={index} state={state} mode={avatarMode(state,reviewed,online)} pendingCount={pendingCounts?(pendingCounts[agent.id]||0):(needsReview(state,reviewed)?1:0)} online={online} selected={selected===agent.id} onSelect={onSelect} onProfile={onProfile} paused={paused} hidden={hidden}/>;})}
  <div className="world-vignette"/>
 </div></div>;
}
export default memo(Office);
