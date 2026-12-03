export const CLOCK_PREFERENCE_KEY='ryan-hq-clock-zone-v1';
export function displayClockZone(mode,deviceZone){
 if(mode==='device'&&typeof deviceZone==='string')try{new Intl.DateTimeFormat('en',{timeZone:deviceZone});return deviceZone;}catch{}
 return 'Asia/Singapore';
}
export function displayClock(at,zone='Asia/Singapore'){
 const timeZone=displayClockZone('device',zone);
 return {time:new Intl.DateTimeFormat('en-GB',{timeZone,hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23',numberingSystem:'latn'}).format(at),zone:timeZone,label:timeZone==='Asia/Singapore'?'Singapore · SGT':timeZone.replaceAll('_',' ')};
}
