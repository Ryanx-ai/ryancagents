'use client';
import {useEffect,useRef,useState} from 'react';
import {getOfficeTime} from '../lib/office-time.mjs';
import {CLOCK_PREFERENCE_KEY,displayClock,displayClockZone} from '../lib/display-clock.mjs';
import styles from './OfficeClock.module.css';

export default function OfficeClock({onNightChange}:{onNightChange:(night:boolean)=>void}){
 const [mode,setMode]=useState('singapore'),[ready,setReady]=useState(false),[error,setError]=useState('');
 const [clock,setClock]=useState({time:'--:--:--',zone:'Asia/Singapore',label:'Singapore · SGT'});
 const lastNight=useRef<boolean|null>(null);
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
 function choose(value:string){setMode(value);try{localStorage.setItem(CLOCK_PREFERENCE_KEY,value);setError('');}catch{setError('This choice applies until the page closes.');}}
 return <section className={styles.clock} aria-label="Office clock">
  <time className={styles.digits} aria-label={`${clock.time}, ${clock.label}`} aria-live="off">{clock.time}</time>
  <div className={styles.location}><span title={clock.zone}>{clock.label}</span><select aria-label="Clock timezone" title="Clock display only; calendar and scheduling stay in Singapore time" value={mode} onChange={e=>choose(e.target.value)}><option value="singapore">Singapore</option><option value="device">Device · Auto</option></select></div>
  {error&&<small role="status">{error}</small>}
 </section>;
}
