export const MOTION_KEY='ryan-hq-motion-v1';
export function parseMotionPreference(raw){
 if(raw===null)return {enabled:false,error:''};
 try{const value=JSON.parse(raw);if(value?.version===1&&typeof value.enabled==='boolean')return {enabled:value.enabled,error:''};}catch{}
 return {enabled:false,error:'Saved animation preference is unreadable. Motion is paused; choose a setting to save it again.'};
}
