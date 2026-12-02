'use client';
import {useEffect,useRef,useState} from 'react';
type Result={savedMode:'on'|'off';appliedMode:'on'|'off';checkedAt:string};
export default function RuntimePowerControl({request}:{request:(url:string,init?:RequestInit)=>Promise<Response>}){
 const [value,setValue]=useState<Result|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState('');
 const alive=useRef(true);useEffect(()=>{alive.current=true;return()=>{alive.current=false;};},[]);
 async function control(mode:'status'|'on'|'off'){
  setBusy(true);setError('');if(mode!=='status')setValue(null);
  try{
   const api=async(body:unknown)=>{const r=await request('/api/runtime',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body),signal:AbortSignal.timeout(10000)});const b=await r.json();if(!r.ok)throw Error(b.error||'Runtime verification failed.');return b;};
   const {ticket}=await api({action:'ticket',mode});
   const local=await fetch('http://127.0.0.1:4175/runtime/power',{method:'POST',headers:{Authorization:`Bearer ${ticket}`,'Content-Type':'application/json'},body:'{}',signal:AbortSignal.timeout(5000),redirect:'error'});
   if(!local.ok)throw Error('The paired Mac could not confirm this request. Check status before trying again.');
   const {receipt}=await local.json();const verified=await api({action:'verify',ticket,receipt});if(alive.current)setValue(verified);
  }catch(e){if(alive.current){setValue(null);setError(e instanceof TypeError?'Paired Mac unavailable on this device. Use HQ on the office Mac; nothing is confirmed changed.':e instanceof Error?e.message:'Runtime status unavailable.');}}
  finally{if(alive.current)setBusy(false);}
 }
 return <section style={{padding:'16px 0',borderTop:'1px solid #cdd7cd25'}} aria-label="Paired Mac runtime">
  <h3 style={{fontSize:12}}>Paired Mac runtime</h3>
  <p style={{fontSize:11,lineHeight:1.6,margin:'10px 0'}} role="status">{busy?'Checking the paired Mac…':error||(!value?'Not checked on this device.':value.savedMode!==value.appliedMode?`Pending: ${value.savedMode.toUpperCase()} saved; Mac is still ${value.appliedMode.toUpperCase()}.`:`Applied: Low Power ${value.appliedMode.toUpperCase()}`)}</p>
  {value&&<p style={{fontSize:10,marginBottom:10}}>Last checked {new Intl.DateTimeFormat('en-SG',{timeZone:'Asia/Singapore',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'}).format(new Date(value.checkedAt))} SGT</p>}
  <div className="button-group"><button className="subtle-button" disabled={busy} onClick={()=>void control('status')}>Check Mac</button><button className="subtle-button" disabled={busy||!value} onClick={()=>void control(value?.savedMode==='on'?'off':'on')}>{value?.savedMode==='on'?'Turn Off':'Turn On'}</button></div>
  <p style={{fontSize:10,lineHeight:1.6,marginTop:10}}>On: idle checks every 15 seconds in work hours, 30 seconds outside. Active requests stay fast. Off restores standard runtime checks only. App schedules and sending approvals stay separate.</p>
 </section>;
}
