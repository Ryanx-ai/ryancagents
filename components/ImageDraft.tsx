'use client';
import {useRef} from 'react';
import {ImagePlus,LoaderCircle,RotateCw,X} from 'lucide-react';
import type {useImageDraft} from './useImageDraft';
import styles from './ImageDraft.module.css';
export default function ImageDraft({draft,disabled=false}:{draft:ReturnType<typeof useImageDraft>;disabled?:boolean}){
 const picker=useRef<HTMLInputElement>(null);
 return <div className={styles.wrap}>
  {!!draft.items.length&&<div className={styles.images}>{draft.items.map(item=><div className={styles.image} key={item.id} aria-label={`Attachment: ${item.name}`}>
   {item.url?<img src={item.url} alt={item.name}/>:<ImagePlus size={22}/>}
   <span title={item.name}>{item.name}</span>
   {(item.status==='uploading'||item.status==='removing')?<LoaderCircle className="spin" size={15}/>:<button type="button" disabled={disabled} onClick={()=>void draft.remove(item.id)} aria-label={`Remove ${item.name}`}><X size={14}/></button>}
   {item.status==='error'&&<div className={styles.failure}><small>{item.error}</small><button type="button" disabled={disabled} onClick={()=>void draft.retry(item)}><RotateCw size={12}/>Retry</button></div>}
  </div>)}</div>}
  <input ref={picker} type="file" accept="image/png,image/jpeg,image/webp" multiple hidden onChange={event=>{const files=Array.from(event.target.files||[]);event.target.value='';void draft.add(files);}}/>
  <button type="button" className={styles.add} disabled={disabled||draft.items.length>=4} onClick={()=>picker.current?.click()}><ImagePlus size={15}/>Attach images</button><span className={styles.hint}>Drop or paste · 4 images · 3 MiB each</span>
  {draft.error&&<p className={styles.error} role="alert">{draft.error}</p>}
 </div>;
}
