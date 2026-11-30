'use client';
import {useEffect,useState} from 'react';
import atlases from '../lib/jenn-atlases.json';
import {jennSpriteSheet,type JennOutfit} from '../lib/wardrobe.mjs';
import styles from './JennSprite.module.css';

type Props={outfit:JennOutfit;size?:number;still?:boolean;pose?:string};
function poseRow(pose:string){return pose==='walk-right'?1:pose==='walk-left'?2:pose==='wave'?3:pose==='celebrate'?4:pose==='working'?7:pose==='attention'||pose==='waiting'?6:pose==='error'?5:pose==='review'?8:pose==='look-up'?9:pose==='look-down'?10:0;}

export default function JennSprite({outfit,size=132,still=false,pose='rbf'}:Props){
 const row=poseRow(pose),walking=row===1||row===2;
 const atlas=walking?atlases[outfit].walk:atlases[outfit];
 const sequence=atlas.rows[walking?row-1:row];
 const sheet=walking?`/assets/jenn-${outfit}-walk.png`:jennSpriteSheet(outfit);
 const frameCount=sequence.frames.length;
 const frameDelay=(row===0?2400:row===1||row===2?850:1200)/frameCount;
 const [cursor,setCursor]=useState({outfit,row,index:0});
 useEffect(()=>{
  let timer:ReturnType<typeof setTimeout>|undefined,index=0,disposed=false;
  const reduced=window.matchMedia('(prefers-reduced-motion: reduce)');
  const allowed=()=>!disposed&&!still&&!reduced.matches&&document.visibilityState==='visible'&&frameCount>1;
  const tick=()=>{
   if(!allowed())return;
   index=(index+1)%frameCount;setCursor({outfit,row,index});timer=setTimeout(tick,frameDelay);
  };
  const sync=()=>{
   clearTimeout(timer);index=0;setCursor({outfit,row,index});
   if(allowed())timer=setTimeout(tick,frameDelay);
  };
  sync();document.addEventListener('visibilitychange',sync);window.addEventListener('pageshow',sync);reduced.addEventListener('change',sync);
  return()=>{disposed=true;clearTimeout(timer);document.removeEventListener('visibilitychange',sync);window.removeEventListener('pageshow',sync);reduced.removeEventListener('change',sync);};
 },[outfit,row,frameCount,frameDelay,still]);
 const index=!still&&cursor.outfit===outfit&&cursor.row===row?cursor.index%frameCount:0;
 const frame=sequence.frames[index];
 // Each source uses its original dimensions. Only the visible frame rectangle
 // is clipped; one uniform scale preserves its artwork's proportions.
 const referenceHeight=walking?atlases[outfit].walk.rows[row-1].referenceHeight:atlas.referenceHeight;
 const scale=(size/192*160)/referenceHeight,floor=size/192*198;
 return <span aria-hidden="true" className={`ryan-sprite ${styles.sprite} ${still?'still':''}`} data-jenn-outfit={outfit} data-jenn-row={row} data-jenn-frame={index} style={{width:size,height:size*208/192}}>
  <span className={styles.frame} style={{left:(size-frame.width*scale)/2,top:floor-(sequence.baseline-frame.y)*scale,width:frame.width*scale,height:frame.height*scale,backgroundImage:`url(${sheet})`,backgroundSize:`${atlas.width*scale}px ${atlas.height*scale}px`,backgroundPosition:`${-frame.x*scale}px ${-frame.y*scale}px`}}/>
 </span>;
}
