'use client';
import {useCallback,useEffect,useState} from 'react';
import {LOW_POWER_KEY,parseLowPower} from '../lib/low-power.mjs';
export default function useLowPower(){
 const [enabled,setValue]=useState(true),[error,setError]=useState('');
 useEffect(()=>{
  const read=()=>{try{const value=parseLowPower(localStorage.getItem(LOW_POWER_KEY));setValue(value.enabled);setError(value.error);}catch{setError('Low power is on for this tab. Browser storage is unavailable.');}};
  const changed=(event:StorageEvent)=>{if(event.key===LOW_POWER_KEY||event.key===null)read();};
  read();window.addEventListener('storage',changed);return()=>window.removeEventListener('storage',changed);
 },[]);
 const setEnabled=useCallback((value:boolean)=>{
  setValue(value);try{localStorage.setItem(LOW_POWER_KEY,JSON.stringify({version:1,enabled:value}));setError('');}
  catch{setError('Applied to this tab. The preference could not be saved for your next visit.');}
 },[]);
 return {enabled,setEnabled,error};
}
