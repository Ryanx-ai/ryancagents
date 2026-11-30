'use client';

import {useEffect,useId,useRef,useState,type KeyboardEvent} from 'react';
import {ArrowUpRight,Calculator,ChevronDown,FileText,Link2,MoreHorizontal,Pencil,Pin,Plus,Trash2,Undo2,X} from 'lucide-react';
import IntegrationLogo from './IntegrationLogo';
import {MANAGER_RESOURCES,type ManagerResource} from '../lib/manager-resources';
import {MANAGER_RESOURCE_KEY,changeManagerPreferencesLocked,emptyManagerPreferences,readManagerPreferences,resolveManagerResources,type ManagerPreferences,type ManagerResourceChange,type RemovedManagerPin} from '../lib/manager-resource-preferences.mjs';
import StudioLaunchControl from './StudioLaunchControl';
import type {StudioRequest} from '../lib/studio-launch-client.mjs';
import styles from './ManagerResources.module.css';

type Editor={resource:ManagerResource|null;returnFocus:HTMLElement|null};
const message=(error:unknown)=>error instanceof Error?error.message:'Pinned links could not be saved. Please try again.';

function PinEditor({editor,onSave,onClose,fallbackFocus,saving}:{editor:Editor;onSave:(label:string,href:string)=>Promise<string|null>;onClose:()=>void;fallbackFocus:()=>void;saving:boolean}){
 const [label,setLabel]=useState(editor.resource?.label??''),[href,setHref]=useState(editor.resource?.href??''),[error,setError]=useState('');
 const dialog=useRef<HTMLDialogElement>(null),backdrop=useRef(false),id=useId();
 const studio=editor.resource?.id==='proposal-studio';
 useEffect(()=>{
  const current=dialog.current;if(!current)return;current.showModal();
  return()=>{if(current.open)current.close();requestAnimationFrame(()=>{if(editor.returnFocus?.isConnected&&editor.returnFocus.getClientRects().length&&!editor.returnFocus.matches(':disabled'))editor.returnFocus.focus({preventScroll:true});else fallbackFocus();});};
 },[editor,fallbackFocus]);
 function outside(event:{clientX:number;clientY:number}){const box=dialog.current?.getBoundingClientRect();return !!box&&(event.clientX<box.left||event.clientX>box.right||event.clientY<box.top||event.clientY>box.bottom);}
 return <dialog ref={dialog} className={styles.editor} aria-labelledby={`${id}-title`}
  onCancel={event=>{event.preventDefault();event.stopPropagation();onClose();}}
  onKeyDownCapture={event=>{if(event.key==='Escape'){event.preventDefault();event.stopPropagation();onClose();}}}
  onPointerDown={event=>{backdrop.current=event.target===event.currentTarget&&outside(event);}}
  onPointerCancel={()=>{backdrop.current=false;}}
  onClick={event=>{if(backdrop.current&&event.target===event.currentTarget&&outside(event))onClose();backdrop.current=false;}}>
  <form method="post" aria-busy={saving} onSubmit={event=>{event.preventDefault();if(!saving)void onSave(label,href).then(result=>setError(result??''));}}>
   <header className={styles.editorHeader}><div><span>Manager Ryan</span><h2 id={`${id}-title`}>{editor.resource?'Edit pinned link':'Add pinned link'}</h2></div><button type="button" className={styles.close} aria-label="Close link editor" onClick={onClose}><X size={18}/></button></header>
   <label className={styles.field} htmlFor={`${id}-name`}>Name<input autoFocus id={`${id}-name`} value={label} onChange={event=>setLabel(event.target.value)} maxLength={80} required disabled={saving} autoComplete="off" placeholder="A useful resource"/></label>
   <label className={styles.field} htmlFor={`${id}-url`}>Web address<input id={`${id}-url`} value={href} onChange={event=>setHref(event.target.value)} maxLength={2048} type="url" required readOnly={studio} disabled={saving} autoComplete="off" autoCapitalize="none" spellCheck={false} placeholder="https://…" aria-describedby={studio?`${id}-managed`:undefined}/></label>
   {studio&&<p id={`${id}-managed`} className={styles.hint}>Managed by the local Studio launcher.</p>}
   <p className={styles.hint}>Saved in this browser only.</p>
   {error&&<p className={styles.formError} role="alert">{error}</p>}
   <footer className={styles.editorActions}><button type="button" onClick={onClose}>Cancel</button><button type="submit" className={styles.save} disabled={saving}>{saving?'Saving…':editor.resource?'Save changes':'Add link'}</button></footer>
  </form>
 </dialog>;
}

export default function ManagerResources({request,disabled=false,isAuthorized}:{request:StudioRequest;disabled?:boolean;isAuthorized?:()=>boolean}){
 const [preferences,setPreferences]=useState<ManagerPreferences>(emptyManagerPreferences),[loaded,setLoaded]=useState(false),[storageError,setStorageError]=useState('');
 const [notice,setNotice]=useState(''),[undo,setUndo]=useState<RemovedManagerPin|null>(null),[menu,setMenu]=useState<string|null>(null),[editor,setEditor]=useState<Editor|null>(null);
 const [saving,setSaving]=useState(false),pending=useRef<AbortController|null>(null),epoch=useRef(0),mounted=useRef(false),authorized=useRef(isAuthorized);authorized.current=isAuthorized;
 const heading=useRef<HTMLButtonElement>(null),cards=useRef(new Map<string,HTMLDivElement>()),triggers=useRef(new Map<string,HTMLButtonElement>()),id=useId();
 // Stable callback keeps the native dialog mounted while storage events refresh the list.
 const fallbackFocus=useRef(()=>heading.current?.focus({preventScroll:true})).current;
 const resources=resolveManagerResources(preferences,MANAGER_RESOURCES);
 function reload(){try{setPreferences(readManagerPreferences(window.localStorage,MANAGER_RESOURCES));setStorageError('');}catch(error){setStorageError(message(error));}finally{setLoaded(true);}}
 useEffect(()=>{
  mounted.current=true;epoch.current++;
  reload();
  function sync(event:StorageEvent){if(event.key===MANAGER_RESOURCE_KEY||event.key===null)reload();}
  window.addEventListener('storage',sync);return()=>{mounted.current=false;epoch.current++;pending.current?.abort();window.removeEventListener('storage',sync);};
 },[]);
 useEffect(()=>{
  if(!menu)return;
  const card=cards.current.get(menu);if(!card){setMenu(null);return;}
  card.querySelector<HTMLButtonElement>('[role="menuitem"]')?.focus({preventScroll:true});
  card.scrollIntoView({block:'nearest'});
  function closeOutside(event:PointerEvent){if(event.target instanceof Node&&!card?.contains(event.target))setMenu(null);}
  document.addEventListener('pointerdown',closeOutside);return()=>document.removeEventListener('pointerdown',closeOutside);
 },[menu,resources.length]);
 async function commit(change:ManagerResourceChange){
  if(pending.current)throw new Error('A pin change is already saving.');
  const current=new AbortController(),generation=epoch.current;pending.current=current;setSaving(true);
  const active=()=>mounted.current&&epoch.current===generation&&!current.signal.aborted&&(authorized.current?.()??true);
  const timeout=setTimeout(()=>current.abort(new Error('Pinned links are busy in another tab. Try again.')),8000);
  try{const result=await changeManagerPreferencesLocked(window.localStorage,MANAGER_RESOURCES,change,{locks:navigator.locks,signal:current.signal,canWrite:active});if(active()){setPreferences(result.preferences);setStorageError('');}else throw new DOMException('Pin change cancelled.','AbortError');return result;}
  catch(error){if(mounted.current&&epoch.current===generation&&!(error instanceof DOMException&&error.name==='AbortError'))setStorageError(message(error));throw error;}
  finally{clearTimeout(timeout);if(pending.current===current){pending.current=null;if(mounted.current&&epoch.current===generation)setSaving(false);}}
 }
 async function toggle(){
  const collapsed=!preferences.collapsed;setMenu(null);
  try{await commit({type:'collapse',collapsed});}catch(error){if(mounted.current&&!(error instanceof DOMException&&error.name==='AbortError'))setPreferences(current=>({...current,collapsed}));}
 }
 function openEditor(resource:ManagerResource|null,returnFocus:HTMLElement|null){setMenu(null);setEditor({resource:resource?{...resource}:null,returnFocus});}
 async function save(label:string,href:string){
  if(!editor)return 'The editor is no longer open.';
  try{
   const resource=editor.resource;
   await commit(resource?{type:'edit',id:resource.id,label,href,expected:{label:resource.label,href:resource.href}}:{type:'add',resource:{id:`custom-${crypto.randomUUID()}`,label,href}});
   setNotice(resource?'Pinned link updated.':'Pinned link added.');setUndo(null);setEditor(null);return null;
  }catch(error){return message(error);}
 }
 async function remove(resource:ManagerResource){
  try{const result=await commit({type:'remove',id:resource.id,expected:{label:resource.label,href:resource.href}});setUndo(result.undo??null);setNotice(`${resource.label} removed.`);setMenu(null);fallbackFocus();}catch{}
 }
 async function restore(){if(!undo)return;try{await commit({type:'restore',removed:undo});setNotice(`${undo.resource.label} restored.`);setUndo(null);fallbackFocus();}catch{}}
 function closeEditor(){pending.current?.abort();setEditor(null);}
 function menuKeys(event:KeyboardEvent<HTMLDivElement>,resourceId:string){
  if(event.key==='Escape'){event.preventDefault();event.stopPropagation();setMenu(null);triggers.current.get(resourceId)?.focus();return;}
  if(!['ArrowDown','ArrowUp','Home','End'].includes(event.key))return;
  event.preventDefault();const items=[...event.currentTarget.querySelectorAll<HTMLButtonElement>('[role="menuitem"]')],at=items.indexOf(document.activeElement as HTMLButtonElement);
  const next=event.key==='Home'?0:event.key==='End'?items.length-1:(at+(event.key==='ArrowDown'?1:-1)+items.length)%items.length;items[next]?.focus();
 }
 return <section className={styles.resources} aria-label="Manager pinned resources">
  <div className={styles.header}><button ref={heading} type="button" className={styles.heading} disabled={!loaded||saving} aria-expanded={!preferences.collapsed} aria-controls={`${id}-pins`} onClick={toggle}><Pin size={13} aria-hidden="true"/><span>Pinned resources</span><small>{resources.length}</small><ChevronDown size={15} className={`${styles.chevron} ${!preferences.collapsed?styles.expanded:''}`} aria-hidden="true"/></button><button type="button" className={styles.addIcon} disabled={!loaded||saving} aria-label="Add pinned link" title="Add pinned link" aria-haspopup="dialog" onClick={event=>openEditor(null,event.currentTarget)}><Plus size={16}/></button></div>
  {storageError&&<div className={styles.storageError} role="alert"><span>{storageError}</span><button type="button" onClick={reload}>Retry</button></div>}
  {notice&&<div className={styles.notice}><span role="status">{notice}</span>{undo&&<button type="button" disabled={saving} onClick={()=>void restore()}><Undo2 size={12} aria-hidden="true"/>Undo</button>}<button type="button" className={styles.dismissNotice} aria-label="Dismiss pinned link notice" onClick={()=>{setNotice('');setUndo(null);}}><X size={13}/></button></div>}
  <div id={`${id}-pins`} hidden={preferences.collapsed}>
   <div className={styles.scroll}><nav className={styles.links} aria-label="Manager Ryan pinned links">{resources.map(resource=><div key={resource.id} ref={node=>{if(node)cards.current.set(resource.id,node);else cards.current.delete(resource.id);}} className={`${styles.card} ${resource.id==='proposal-studio'?styles.studioCard:''} ${menu===resource.id?styles.menuOpen:''}`} onContextMenu={event=>{event.preventDefault();setMenu(resource.id);}} onBlur={event=>{if(!event.currentTarget.contains(event.relatedTarget))setMenu(current=>current===resource.id?null:current);}}>
    {resource.id==='proposal-studio'?<StudioLaunchControl request={request} disabled={disabled} isAuthorized={isAuthorized} compact label={resource.label}/>:<a href={resource.href} target="_blank" rel="noopener noreferrer" className={styles.resource} aria-label={`${resource.label}${resource.local?' · Local Mac':''} (opens in a new tab)`}>
     <span className={styles.icon}>{resource.icon==='link'?<Link2 size={18} aria-hidden="true"/>:resource.icon==='calculator'?<Calculator size={19} aria-hidden="true"/>:resource.icon==='quotations'?<FileText size={19} aria-hidden="true"/>:<IntegrationLogo name={resource.icon} size={20} decorative/>}</span><span className={styles.label}>{resource.label}{resource.local&&<small>Local Mac</small>}</span><ArrowUpRight size={11} className={styles.external} aria-hidden="true"/>
    </a>}
    <button type="button" ref={node=>{if(node)triggers.current.set(resource.id,node);else triggers.current.delete(resource.id);}} className={styles.more} disabled={saving} aria-label={`Options for ${resource.label}`} title={`Options for ${resource.label}`} aria-haspopup="menu" aria-expanded={menu===resource.id} aria-controls={menu===resource.id?`${id}-${resource.id}-menu`:undefined} onClick={()=>setMenu(current=>current===resource.id?null:resource.id)}><MoreHorizontal size={17} aria-hidden="true"/></button>
    {menu===resource.id&&<div id={`${id}-${resource.id}-menu`} className={styles.menu} role="menu" aria-label={`${resource.label} options`} onKeyDown={event=>menuKeys(event,resource.id)}><button type="button" role="menuitem" disabled={saving} onClick={()=>openEditor(resource,triggers.current.get(resource.id)??null)}><Pencil size={13} aria-hidden="true"/>Edit</button><button type="button" role="menuitem" tabIndex={-1} disabled={saving} onClick={()=>void remove(resource)}><Trash2 size={13} aria-hidden="true"/>Remove</button></div>}
   </div>)}</nav>
    {resources.length===0&&<p className={styles.empty}>No pinned links.</p>}
    <footer className={styles.footer}><button type="button" disabled={saving} aria-haspopup="dialog" onClick={event=>openEditor(null,event.currentTarget)}><Plus size={13} aria-hidden="true"/>Add pinned link</button><span>Saved in this browser only.</span></footer>
   </div>
  </div>
  {editor&&<PinEditor editor={editor} onSave={save} onClose={closeEditor} fallbackFocus={fallbackFocus} saving={saving}/>}
 </section>;
}
