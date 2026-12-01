export const LOW_POWER_KEY='ryan-hq-low-power-v1';
export function parseLowPower(raw){
 if(raw===null)return {enabled:true,error:''};
 try{const value=JSON.parse(raw);if(value?.version===1&&typeof value.enabled==='boolean')return {enabled:value.enabled,error:''};}catch{}
 return {enabled:true,error:'Saved low-power preference is unreadable. Low power is on for this tab; choose a setting to save it again.'};
}
export function activityPollInterval(lowPower,chatOpen=false){return lowPower&&!chatOpen?60000:10000;}
export function historyPollInterval(lowPower,waitingForReply=false,chatOpen=false){return waitingForReply?1500:activityPollInterval(lowPower,chatOpen);}
