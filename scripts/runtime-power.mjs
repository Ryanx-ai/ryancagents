import {readFile} from 'node:fs/promises';
export const STANDARD=Object.freeze({queueMs:2000,sampleMs:1000,publishMinMs:3000,heartbeatMs:60000});
export function validatePower(v){
 if(!v||v.version!==1||!['on','off'].includes(v.mode)||v.timeZone!=='Asia/Singapore'||!Array.isArray(v.weekdays)||!v.weekdays.length||new Set(v.weekdays).size!==v.weekdays.length||v.weekdays.some(d=>!Number.isInteger(d)||d<1||d>7)||!Number.isInteger(v.startHour)||!Number.isInteger(v.endHour)||v.startHour<0||v.endHour>24||v.startHour>=v.endHour)throw Error('Invalid runtime power policy; last valid policy retained.');
 if(!v.baseline||Object.keys(STANDARD).some(k=>v.baseline[k]!==STANDARD[k]))throw Error('Runtime baseline does not match this bridge version.');
 return v;
}
export function workingHours(v,now=Date.now()){
 const p=new Intl.DateTimeFormat('en-GB',{timeZone:v.timeZone,weekday:'short',hour:'2-digit',hourCycle:'h23'}).formatToParts(new Date(now));
 const day=['Mon','Tue','Wed','Thu','Fri','Sat','Sun'].indexOf(p.find(x=>x.type==='weekday').value)+1,hour=Number(p.find(x=>x.type==='hour').value);
 return v.weekdays.includes(day)&&hour>=v.startHour&&hour<v.endHour;
}
export function runtimeCadence(v,active=false,now=Date.now()){
 const b=v?.baseline||STANDARD;if(!v||v.mode==='off')return {...b};
 return {queueMs:active?b.queueMs:workingHours(v,now)?15000:30000,sampleMs:active?b.sampleMs:5000,publishMinMs:active?b.publishMinMs:5000,heartbeatMs:120000};
}
export function runtimeActive(agents,entries,now=Date.now()){
 return agents.some(a=>a.status==='working'&&now-Date.parse(a.updatedAt)<120000)||Object.values(entries).some(e=>['dispatching','planning','queued','delivered'].includes(e.status)&&now-Date.parse(e.createdAt)<600000);
}
export function powerReader(file){
 let value=null,lastRead=-Infinity,warned=false;
 return async(now=Date.now())=>{if(now-lastRead<5000)return value;lastRead=now;try{value=validatePower(JSON.parse(await readFile(file,'utf8')));warned=false;}catch(e){if(e.code!=='ENOENT'&&!warned){warned=true;console.error('Runtime low-power configuration unreadable; retaining last valid policy.');}}return value;};
}
