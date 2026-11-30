import {checkedReminderView} from './reminders.mjs';
import {pollRetryDelay,pollRetryAfter} from './polling.mjs';

export const emptyReminderClient=()=>({reminders:[],loaded:false,loading:false,error:'',busy:null});
/** Private in-memory controller. No credential, prompt or reminder is cached locally. */
export function createReminderClient({request,onChange,visible=()=>true,now=()=>performance.now(),setTimer=setTimeout,clearTimer=clearTimeout}){
 let state=emptyReminderClient(),stopped=false,open=false,timer=null,flight=null,mutation=null,generation=0,etag=null,lastRead=-Infinity,retryUntil=0,failures=0;
 const controllers=new Set();
 const emit=patch=>{if(stopped)return;state={...state,...patch};onChange(state);};
 const clear=()=>{if(timer!==null)clearTimer(timer);timer=null;};
 const schedule=(delay,once=false)=>{clear();if(!stopped&&visible()&&(open||once))timer=setTimer(()=>{timer=null;void refresh();},Math.max(0,delay));};
 async function response(init={}){
  const controller=new AbortController();controllers.add(controller);const deadline=setTimer(()=>controller.abort(),20000);
  try{const result=await request('/api/reminders',{...init,signal:controller.signal});const data=result.status===304?null:await result.json();return {result,data};}
  finally{clearTimer(deadline);controllers.delete(controller);}
 }
 function refresh(){
  clear();if(stopped||!visible()||mutation)return Promise.resolve();if(flight)return flight;
  const wait=Math.max(0,1000-(now()-lastRead),retryUntil-now());if(wait){schedule(wait,true);return Promise.resolve();}
  lastRead=now();const current=generation;emit({loading:true});let delay=30000;
  flight=(async()=>{
   let retryAfter=null;
   try{
    const {result,data}=await response({cache:'no-store',headers:etag?{'If-None-Match':etag}:{}});retryAfter=result.headers.get('retry-after');
    if(stopped||current!==generation)return;
    if(result.status!==304){if(!result.ok)throw new Error(data?.error||'Reminders could not be loaded.');const value=checkedReminderView(data);emit({reminders:value.reminders,loaded:true});etag=result.headers.get('etag');}
    failures=0;retryUntil=0;emit({error:''});
   }catch(error){
    if(stopped||current!==generation)return;
    delay=pollRetryDelay(++failures,retryAfter);retryUntil=now()+pollRetryAfter(retryAfter);etag=null;emit({error:error instanceof Error?error.message:'Reminders could not be loaded. Previously loaded reminders remain available.'});
   }finally{flight=null;emit({loading:false});schedule(delay);}
  })();return flight;
 }
 async function mutate(method,input){
  if(stopped)throw new Error('Unlock the office again.');if(mutation)throw new Error('Another reminder is being saved.');
  const wait=retryUntil-now();if(wait>0)throw new Error(`Reminder storage asked us to wait. Try again in ${Math.ceil(wait/1000)} seconds.`);
  generation++;etag=null;clear();emit({busy:input.id,error:''});
  mutation=(async()=>{
   try{
    const {result,data}=await response({method,headers:{'Content-Type':'application/json'},body:JSON.stringify(input)});
    if(stopped)throw new Error('Session ended.');
    if(!result.ok){
     retryUntil=Math.max(retryUntil,now()+pollRetryAfter(result.headers.get('retry-after')));
     if(data?.current){const current=checkedReminderView({version:1,reminders:[data.current]}).reminders[0];emit({reminders:merge(current)});}
     throw new Error(data?.error||'Reminder was not saved. Retry with the same request ID.');
    }
    const reminder=checkedReminderView({version:1,reminders:[data?.reminder]}).reminders[0];
    generation++;etag=null;emit({reminders:merge(reminder),error:''});return reminder;
   }catch(error){emit({error:error instanceof Error?error.message:'Reminder was not saved. Try again.'});throw error;}
   finally{mutation=null;emit({busy:null});schedule(1000,true);}
  })();return mutation;
 }
 function merge(reminder){return [...state.reminders.filter(row=>row.id!==reminder.id),reminder].sort((a,b)=>Date.parse(a.dueAt)-Date.parse(b.dueAt)||a.id.localeCompare(b.id));}
 return {
  start:refresh,refresh,
  setOpen(value){open=!!value;if(open)void refresh();else clear();},
  visibilityChanged(){if(visible())void refresh();else clear();},
  create(input){return mutate('POST',input);},
  update(reminder,action){return mutate('PATCH',{id:reminder.id,version:reminder.version,action});},
  stop(){stopped=true;generation++;clear();for(const controller of controllers)controller.abort();controllers.clear();state=emptyReminderClient();},
 };
}
