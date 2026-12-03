'use client';
import {useEffect,useState} from 'react';
import {BOARD_COLLAPSED_KEY,boardHeightBounds} from '../lib/quick-board-layout.mjs';

export default function useBoardDisclosure(){
 const [expanded,setExpanded]=useState(false),[error,setError]=useState(''),[narrow,setNarrow]=useState(false);
 useEffect(()=>{
  const media=matchMedia('(max-width:800px)'),resize=()=>setNarrow(media.matches);resize();media.addEventListener('change',resize);
  try{const saved=localStorage.getItem(BOARD_COLLAPSED_KEY);setExpanded(saved==='true'?false:saved==='false'?true:!boardHeightBounds(innerWidth,innerHeight).compact);}
  catch{setExpanded(!boardHeightBounds(innerWidth,innerHeight).compact);setError('Sidebar preferences cannot be saved on this device.');}
  return()=>media.removeEventListener('change',resize);
 },[]);
 function change(next:boolean){setExpanded(next);try{localStorage.setItem(BOARD_COLLAPSED_KEY,String(!next));setError('');}catch{setError('Sidebar changes apply until this page closes.');}}
 return {expanded,setExpanded:change,error,narrow};
}
