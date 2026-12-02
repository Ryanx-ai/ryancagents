'use client';
import {useState,useRef,useEffect} from 'react';
import {ChevronDown,Plus,Check} from 'lucide-react';
import mark from '../public/assets/tethr-mark-white.png';
import styles from './HqBrand.module.css';
export default function HqBrand({onClick}:{onClick:()=>void}){
 const [open,setOpen]=useState(false),[preview,setPreview]=useState(false);const root=useRef<HTMLDivElement>(null),trigger=useRef<HTMLButtonElement>(null);
 useEffect(()=>{if(!open)return;const outside=(e:PointerEvent)=>{if(!root.current?.contains(e.target as Node))setOpen(false);};document.addEventListener('pointerdown',outside);return()=>document.removeEventListener('pointerdown',outside);},[open]);
 return <div ref={root} className={styles.root} onKeyDown={e=>{if(e.key==='Escape'&&open){e.stopPropagation();setOpen(false);trigger.current?.focus();}}}>
  <button ref={trigger} type="button" className={styles.brand} onClick={()=>{setOpen(v=>!v);setPreview(false);}} aria-label="Ryan's HQ workspace menu" aria-expanded={open} aria-controls="hq-workspace-menu">
   <img src={mark.src} width={32} height={32} alt="" aria-hidden="true" className={styles.mark}/><span className={styles.copy}><span className={styles.separator} aria-hidden="true">|</span><span className={styles.office}>Ryan’s HQ</span></span><ChevronDown size={13} aria-hidden="true"/>
  </button>
  {open&&<div id="hq-workspace-menu" className={styles.menu} aria-label="Workspaces"><button type="button" onClick={()=>{onClick();setOpen(false);}}><Check size={15}/><span>Ryan’s HQ<small>Current workspace</small></span></button><button type="button" onClick={()=>setPreview(v=>!v)} aria-expanded={preview}><Plus size={15}/><span>New Workspace<small>Coming soon · preview</small></span></button>{preview&&<p role="status">Multiple workspaces are planned. No workspace has been created; you’re still in Ryan’s HQ.</p>}</div>}
 </div>;
}
