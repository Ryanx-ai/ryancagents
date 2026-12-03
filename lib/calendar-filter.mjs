export const CALENDAR_FILTERS=['all','followups','meetings'];

// Source identity is authoritative. A review task with a meeting-like title is
// still an email task; manual notes never become Calendar events by wording.
export function calendarItemMatches(note,filter='all'){
 const meeting=note?.source==='calendar'&&!!note.calendar;
 const followup=note?.source==='email'&&!!note.email;
 return filter==='meetings'?meeting:filter==='followups'?followup:meeting||followup;
}
export function filterCalendarItems(notes,filter='all'){return notes.filter(note=>calendarItemMatches(note,filter));}
const validDay=value=>typeof value==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(value)&&Number.isFinite(Date.parse(value))&&new Date(value).toISOString().slice(0,10)===value;

// Follow-up dates are navigation bounds, not a claim of complete Calendar
// coverage. Calendar's actual synced interval stays separate in the UI.
export function calendarFilterRange(data,filter,calendarCoverage){
 if(!data)return null;
 if(filter==='meetings')return calendarCoverage;
 const dates=data.notes.filter(note=>calendarItemMatches(note,'followups')&&validDay(note.date)).map(note=>note.date);
 if(validDay(data.day))dates.push(data.day);
 if(filter==='all'&&calendarCoverage)dates.push(calendarCoverage.start,calendarCoverage.end);
 if(!dates.length)return calendarCoverage;
 dates.sort();return {start:dates[0],end:dates.at(-1)};
}

export function calendarEmptyState({filter='all',selected=false,calendarReady=false,followupsStatus,loadError=false}){
 const where=selected?'on this date':'in the published view';
 if(filter==='meetings')return {
  title:calendarReady&&!loadError?'No meetings':'No synced meetings to show',
  description:calendarReady?`No Google Calendar meetings ${where}.`:'The Calendar source is unavailable or needs an update. Existing email follow-ups are in the other views.',
  refresh:loadError||!calendarReady
 };
 if(filter==='followups')return {
  title:followupsStatus==='current'&&!loadError?'No follow-up items':followupsStatus?'No synced follow-ups to show':'No follow-ups published yet',
  description:followupsStatus==='current'?`No email follow-up or review items ${where}.`:followupsStatus==='stale'?`No follow-up items ${where}; the last source check is overdue.`:'Email follow-ups and review tasks will appear after the existing Outreach cycle publishes them.',
  refresh:loadError||followupsStatus!=='current'
 };
 return {
  title:calendarReady&&!loadError&&(followupsStatus===undefined||followupsStatus==='current')?'No scheduled items':'No published items to show',
  description:`No published meetings or email follow-up items ${where}. Source status is shown above.`,
  refresh:loadError||!calendarReady||followupsStatus==='stale'||followupsStatus==='waiting'
 };
}
