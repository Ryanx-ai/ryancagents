'use client';
import {useEffect,useId,useMemo,useRef,useState} from 'react';
import {ChevronDown} from 'lucide-react';
import {getOfficeTime} from '../lib/office-time.mjs';
import {CLOCK_PREFERENCE_KEY,displayClock,displayClockZone} from '../lib/display-clock.mjs';
import styles from './OfficeClock.module.css';

export default function OfficeClock({onNightChange}:{onNightChange:(night:boolean)=>void}){
 const [mode,setMode]=useState('singapore'),[ready,setReady]=useState(false),[error,setError]=useState('');
 const [clock,setClock]=useState({time:'--:--:--',zone:'Asia/Singapore',label:'Singapore · SGT'});
 const lastNight=useRef<boolean|null>(null);
 const [open,setOpen]=useState(false);
 const container=useRef<HTMLElement>(null),trigger=useRef<HTMLButtonElement>(null),selector=useRef<HTMLSelectElement>(null);
 const pinned=useRef(false),dismissed=useRef(false),returningFocus=useRef(false);
 const panelId=useId();
 const zoneFormatter=useMemo(()=>new Intl.DateTimeFormat('en',{timeZone:clock.zone,timeZoneName:'short'}),[clock.zone]);
 const shortZone=clock.zone==='Asia/Singapore'?'SGT':zoneFormatter.formatToParts(Date.now()).find(part=>part.type==='timeZoneName')?.value||clock.zone.split('/').at(-1);
 function close(returnFocus=false){pinned.current=false;dismissed.current=true;setOpen(false);if(returnFocus){returningFocus.current=true;trigger.current?.focus({preventScroll:true});returningFocus.current=false;}}
 useEffect(()=>{if(!open)return;const outside=(event:PointerEvent)=>{if(event.target instanceof Node&&!container.current?.contains(event.target)){close();dismissed.current=false;}};document.addEventListener('pointerdown',outside);return()=>document.removeEventListener('pointerdown',outside);},[open]);
 useEffect(()=>{try{setMode(localStorage.getItem(CLOCK_PREFERENCE_KEY)==='device'?'device':'singapore');}catch{setError('Clock preference cannot be saved on this device.');}setReady(true);},[]);
 useEffect(()=>{
  if(!ready)return;
  let timer:ReturnType<typeof setTimeout>;
  const tick=()=>{clearTimeout(timer);const now=Date.now();setClock(displayClock(now,displayClockZone(mode,Intl.DateTimeFormat().resolvedOptions().timeZone)));
   // Display location never changes the office's Singapore day/night schedule.
   const {night}=getOfficeTime(now);if(night!==lastNight.current){lastNight.current=night;onNightChange(night);}
   if(!document.hidden)timer=setTimeout(tick,1000-now%1000);
  };
  const visible=()=>{if(document.hidden)clearTimeout(timer);else tick();};tick();
  document.addEventListener('visibilitychange',visible);window.addEventListener('focus',tick);window.addEventListener('pageshow',tick);
  return()=>{clearTimeout(timer);document.removeEventListener('visibilitychange',visible);window.removeEventListener('focus',tick);window.removeEventListener('pageshow',tick);};
 },[mode,ready,onNightChange]);
 function choose(value:string){setMode(value);try{localStorage.setItem(CLOCK_PREFERENCE_KEY,value);setError('');}catch{setError('This choice applies until the page closes.');}close(true);}
 return <section ref={container} className={styles.clock} aria-label="Office clock"
  onPointerEnter={event=>{if(event.pointerType==='mouse'){if(!dismissed.current)setOpen(true);}}}
  onPointerLeave={event=>{if(event.pointerType==='mouse'){dismissed.current=false;if(!pinned.current&&document.activeElement!==selector.current)setOpen(false);}}}
  onBlurCapture={event=>{if(!event.currentTarget.contains(event.relatedTarget as Node|null)){pinned.current=false;setOpen(false);}}}
  onKeyDown={event=>{if(event.key==='Escape'&&open){event.preventDefault();event.stopPropagation();close(true);}else if(event.key==='ArrowDown'&&event.target===trigger.current){event.preventDefault();pinned.current=true;dismissed.current=false;setOpen(true);requestAnimationFrame(()=>selector.current?.focus());}}}>
  <button ref={trigger} type="button" className={styles.readout} aria-label="Clock timezone settings" aria-expanded={open} aria-controls={panelId}
   onFocus={event=>{if(!returningFocus.current&&event.currentTarget.matches(':focus-visible')){dismissed.current=false;setOpen(true);}}}
   onClick={()=>{if(pinned.current){close();}else{pinned.current=true;dismissed.current=false;setOpen(true);}}}>
   <time className={styles.digits} aria-label={`${clock.time}, ${clock.label}`} aria-live="off">{clock.time}</time>
   <span className={styles.zone} title={clock.label}>{shortZone}</span><ChevronDown size={13} className={open?styles.up:undefined} aria-hidden="true"/>
  </button>
  {open&&<div id={panelId} className={styles.options}>
   <label htmlFor={`${panelId}-zone`}>Clock timezone</label>
   <select ref={selector} id={`${panelId}-zone`} aria-label="Clock timezone" value={mode} onChange={event=>choose(event.target.value)}><option value="singapore">Singapore · SGT</option><option value="device">Device · Auto</option></select>
   <span>{clock.label}</span><small>Calendar and scheduling stay in Singapore time.</small>
  </div>}
  {error&&<small className={styles.error} role="status">{error}</small>}
 </section>;
}
