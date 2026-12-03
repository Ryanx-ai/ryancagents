import {checkedReminderView} from './reminders.mjs';

const resources=new Map([
 ['/api/activity','Agent activity'],
 ['/api/messages','Chat history and reviews'],
 ['/api/board','Calendar, tasks and pipeline'],
 ['/api/reminders','Reminders'],
]);
export const emptyHqRefresh=()=>({busy:false,result:'idle',message:''});
const object=value=>!!value&&typeof value==='object'&&!Array.isArray(value);
function readable(path,url,body){
 if(path==='/api/activity')return typeof body?.connection==='string'&&(body.snapshot===null||Array.isArray(body.snapshot?.agents)&&Array.isArray(body.snapshot?.events));
 if(path==='/api/messages')return Array.isArray(body?.messages)&&Array.isArray(body.completions)&&object(body.completed)&&Object.values(body.completed).every(value=>value===true)&&object(body.reviewed)&&Object.values(body.reviewed).every(value=>typeof value==='string'&&Number.isFinite(Date.parse(value)));
 if(path==='/api/board')return body?.version===1&&body.day===url.searchParams.get('day')&&Array.isArray(body.notes);
 if(path==='/api/reminders'){checkedReminderView(body);return true;}
 return false;
}

/** Observe the existing pollers, without another network loop or cached private data.
 * Their wake promises may resolve before a throttled read starts, so completion
 * requires actual responses, not just resolved wake promises. */
export function createHqRefresh({onChange,setTimer=setTimeout,clearTimer=clearTimeout,timeoutMs=30000}){
 let active=null;
 function finish(run,result,message){
  if(active!==run)return;
  clearTimer(run.timer);active=null;onChange({busy:false,result,message});
 }
 function settle(run,path,ok){
  if(active!==run||!run.pending.has(path))return;
  run.pending.delete(path);if(!ok)run.failed.add(path);
  if(run.pending.size)return;
  const failed=[...run.failed].map(path=>resources.get(path));
  finish(run,failed.length?'error':'success',failed.length?`Could not refresh: ${failed.join('; ')}. Previously loaded data is kept.`:'HQ live data refreshed. Source check times remain unchanged.');
 }
 return {
  start(wake){
   if(active)return false;
   const run={pending:new Set(resources.keys()),failed:new Set(),timer:null};active=run;
   onChange({busy:true,result:'idle',message:'Refreshing HQ live data…'});
   run.timer=setTimer(()=>finish(run,'error',`Still waiting for: ${[...new Set([...run.failed,...run.pending])].map(path=>resources.get(path)).join('; ')}. Checks may be delayed or unavailable; previously loaded data is kept.`),timeoutMs);
   for(const fn of wake)try{Promise.resolve(fn()).catch(()=>{});}catch{}
   return true;
  },
  async response(url,response){
   const run=active,parsed=new URL(url,'https://hq.invalid'),path=parsed.pathname;
   if(!run||!run.pending.has(path))return;
   let ok=false;
   try{ok=response.status===304||response.ok&&readable(path,parsed,await response.clone().json());}catch{}
   settle(run,path,ok);
  },
  failed(url){const run=active,path=new URL(url,'https://hq.invalid').pathname;if(run)settle(run,path,false);},
  interrupted(){if(active)finish(active,'error','A change is being saved. Refresh again when it finishes; your drafts stay in place.');},
  stop(){if(active)clearTimer(active.timer);active=null;},
 };
}
