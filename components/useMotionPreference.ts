'use client';
import {useCallback,useEffect,useState} from 'react';
import {MOTION_KEY,parseMotionPreference} from '../lib/motion-preference.mjs';
export default function useMotionPreference(){
 const [enabled,setValue]=useState(false),[error,setError]=useState(''),[reduced,setReduced]=useState(false);
 useEffect(()=>{
  const read=()=>{try{const value=parseMotionPreference(localStorage.getItem(MOTION_KEY));setValue(value.enabled);setError(value.error);}catch{setValue(false);setError('Motion is paused. Browser storage is unavailable.');}};
  const changed=(event:StorageEvent)=>{if(event.key===MOTION_KEY||event.key===null)read();};
  const media=window.matchMedia('(prefers-reduced-motion: reduce)'),motionChanged=()=>setReduced(media.matches);
  read();motionChanged();window.addEventListener('storage',changed);media.addEventListener('change',motionChanged);
  return()=>{window.removeEventListener('storage',changed);media.removeEventListener('change',motionChanged);};
 },[]);
 const setEnabled=useCallback((value:boolean)=>{
  setValue(value);try{localStorage.setItem(MOTION_KEY,JSON.stringify({version:1,enabled:value}));setError('');}
  catch{setError('Applied to this tab. The animation preference could not be saved for your next visit.');}
 },[]);
 return {enabled,setEnabled,error,reduced};
}
