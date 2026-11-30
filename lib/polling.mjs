export function pollRetryAfter(retryAfter,now=Date.now()){
 const seconds=Number(retryAfter);
 const requested=retryAfter?(Number.isFinite(seconds)?seconds*1000:Date.parse(retryAfter)-now):0;
 return Number.isFinite(requested)?Math.min(3600000,Math.max(0,requested)):0;
}
export function pollRetryDelay(failures,retryAfter,now=Date.now()){
 const exponent=Math.min(Math.max(0,Number.isFinite(failures)?failures-1:0),5);
 const backoff=Math.min(300000,10000*2**exponent);
 // Bound normal exponential polling at five minutes, but respect a provider's
 // longer Retry-After (up to one hour, matching the server and Mac bridge).
 return Math.max(backoff,pollRetryAfter(retryAfter,now));
}

/** One request at a time across timer, reconnect, focus and explicit refresh. */
export function createVisiblePoller({task,visible=()=>true,now=()=>performance.now(),setTimer=setTimeout,clearTimer=clearTimeout,minGap=1000}){
 let stopped=true,timer=null,inflight=null,lastStarted=-Infinity,retryUntil=0;
 const clear=()=>{if(timer!==null)clearTimer(timer);timer=null;};
 const schedule=delay=>{clear();if(!stopped&&visible())timer=setTimer(()=>{timer=null;void run();},Math.max(0,delay));};
 function run(){
  clear();if(stopped||!visible())return Promise.resolve();if(inflight)return inflight;
  const wait=Math.max(0,minGap-(now()-lastStarted),retryUntil-now());
  if(wait>0){schedule(wait);return Promise.resolve();}
  lastStarted=now();let delay=10000;
  inflight=Promise.resolve().then(task).then(result=>{
   const value=typeof result==='number'?{delay:result}:result;
   if(Number.isFinite(value?.delay))delay=Math.max(minGap,value.delay);
   retryUntil=now()+Math.max(0,Math.min(3600000,Number.isFinite(value?.retryAfterMs)?value.retryAfterMs:0));
  }).catch(()=>{}).finally(()=>{inflight=null;schedule(Math.max(delay,retryUntil-now()));});
  return inflight;
 }
 return {
  start(){stopped=false;return run();},
  wake(){return run();},
  visibilityChanged(){if(!visible()){clear();return Promise.resolve();}return run();},
  stop(){stopped=true;clear();},
 };
}
