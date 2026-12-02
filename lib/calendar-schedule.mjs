const TIMES=['00:00','08:00','12:00','15:00','18:00'];
export function checkedCalendarSchedule(s){
 if(!s||s.timeZone!=='Asia/Singapore'||s.days!=='daily'||JSON.stringify(s.times)!==JSON.stringify(TIMES)||!Number.isFinite(Date.parse(s.verifiedAt)))throw Error('Invalid verified Calendar schedule');
 return {timeZone:s.timeZone,days:s.days,times:[...s.times],verifiedAt:new Date(s.verifiedAt).toISOString()};
}
export function calendarReadOverdue(observedAt,schedule,now=Date.now()){
 if(!schedule)return !observedAt||now-Date.parse(observedAt)>25*60000;
 const safe=checkedCalendarSchedule(schedule),cutoff=now-10*60000;
 const day=new Date(cutoff+8*3600000).toISOString().slice(0,10);
 const today=safe.times.map(t=>Date.parse(day+'T'+t+':00+08:00'));
 const due=Math.max(...today.filter(t=>t<=cutoff));
 return !observedAt||Date.parse(observedAt)<due;
}
