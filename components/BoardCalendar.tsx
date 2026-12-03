'use client';
import {useEffect,useId,useMemo,useRef,useState,type KeyboardEvent} from 'react';
import {ArrowUpRight,CalendarDays,Check,ChevronLeft,ChevronRight,LoaderCircle,Mail} from 'lucide-react';
import {boardCalendarCoverage,boardAgendaNotes,boardUndatedFollowups,boardCalendarOverlaps,boardDateLabel,boardMonthDays,boardMonthLabel,boardNoteTime,boardSourceLabel,boardFollowupStateLabel,boardFollowupSyncLabel,boardShiftDay,boardShiftMonth,type BoardData,type BoardNote} from '../lib/board-view';
import {calendarItemMatches,filterCalendarItems,calendarFilterRange,calendarEmptyState,type CalendarFilter} from '../lib/calendar-filter.mjs';
import styles from './BoardCalendar.module.css';

type Props={data:BoardData|null;loading:boolean;error?:string|null;activeId?:string;disabled?:boolean;onOpen:(note:BoardNote)=>void;onRefresh:()=>void;registerButton:(id:string,button:HTMLButtonElement|null)=>void};
const weekdays=['Mon','Tue','Wed','Thu','Fri','Sat','Sun'];

export default function BoardCalendar({data,loading,error,activeId,disabled,onOpen,onRefresh,registerButton}:Props){
 const [selected,setSelected]=useState<string|null>(null),[month,setMonth]=useState<string|null>(null),[focused,setFocused]=useState<string|null>(null);
 const [filter,setFilter]=useState<CalendarFilter>('all');
 const dayRefs=useRef(new Map<string,HTMLButtonElement>()),focusAfterRender=useRef(false),agendaScroll=useRef<HTMLDivElement>(null);
 const id=useId(),today=data?.day||'',coverage=data?boardCalendarCoverage(data):null,range=calendarFilterRange(data,filter,coverage);
 const currentMonth=month||today,days=useMemo(()=>boardMonthDays(currentMonth),[currentMonth]);
 const events=useMemo(()=>data?filterCalendarItems(boardAgendaNotes(data,selected),filter):[],[data,selected,filter]);
 const undated=useMemo(()=>data?filterCalendarItems(boardUndatedFollowups(data),filter):[],[data,filter]);
 const calendarNotes=useMemo(()=>data?.notes.filter(note=>calendarItemMatches(note,'meetings'))||[],[data]);
 const emailNotes=useMemo(()=>data?.notes.filter(note=>calendarItemMatches(note,'followups'))||[],[data]);
 const covered=(day:string)=>!!coverage&&day>=coverage.start&&day<=coverage.end;
 const selectable=(day:string)=>!!range&&day>=range.start&&day<=range.end;
 const activeDay=focused&&days.includes(focused)&&selectable(focused)?focused:selected&&days.includes(selected)&&selectable(selected)?selected:days.includes(today)&&selectable(today)?today:days.find(selectable);
 const previousMonth=boardShiftMonth(currentMonth,-1),nextMonth=boardShiftMonth(currentMonth,1);
 const canPrevious=!!range&&previousMonth.slice(0,7)>=range.start.slice(0,7),canNext=!!range&&nextMonth<=range.end;
 const groups=useMemo(()=>{
  const result:{day:string;notes:BoardNote[]}[]=[];
  for(const note of events){const date=selected||(note.calendar&&note.date&&note.date<today?today:note.date);if(!date)continue;let group=result.find(item=>item.day===date);if(!group){group={day:date,notes:[]};result.push(group);}group.notes.push(note);}
  return result;
 },[events,selected,today]);
 useEffect(()=>{if(focusAfterRender.current){focusAfterRender.current=false;if(focused)dayRefs.current.get(focused)?.focus();}},[focused,currentMonth]);
 useEffect(()=>{if(agendaScroll.current)agendaScroll.current.scrollTop=0;},[selected,filter]);
 // Coverage can advance at Singapore midnight or after a fresh source snapshot.
 useEffect(()=>{if(selected&&range&&(selected<range.start||selected>range.end))setSelected(null);},[selected,range?.start,range?.end]);
 useEffect(()=>{if(month&&range&&(month.slice(0,7)<range.start.slice(0,7)||month.slice(0,7)>range.end.slice(0,7)))setMonth(null);},[month,range?.start,range?.end]);
 function chooseDay(day:string){setSelected(day);setFocused(day);setMonth(day.slice(0,7)+'-01');}
 function moveFocus(event:KeyboardEvent<HTMLButtonElement>,day:string){
  const index=days.indexOf(day);let target='';
  if(event.key==='ArrowLeft')target=boardShiftDay(day,-1);
  else if(event.key==='ArrowRight')target=boardShiftDay(day,1);
  else if(event.key==='ArrowUp')target=boardShiftDay(day,-7);
  else if(event.key==='ArrowDown')target=boardShiftDay(day,7);
  else if(event.key==='Home')target=boardShiftDay(day,-index%7);
  else if(event.key==='End')target=boardShiftDay(day,6-index%7);
  else return;
  event.preventDefault();if(!selectable(target))return;
  focusAfterRender.current=true;setFocused(target);setMonth(target.slice(0,7)+'-01');
 }
 function showUpcoming(){setSelected(null);setMonth(null);setFocused(null);}
 const reliable=data?.calendar.status==='current'&&!error;
 const empty=calendarEmptyState({filter,selected:!!selected,calendarReady:!!reliable&&!!coverage&&(!selected||covered(selected)),followupsStatus:data?.followups?.status,loadError:!!error});
 const sourceLabel=filter==='meetings'?'Google Calendar meetings':filter==='followups'?'Outreach follow-ups & reviews':data?.followups?'Google Calendar + Outreach schedule':'Google Calendar';
 const scopeLabel=coverage?coverage.start===coverage.end?boardDateLabel(coverage.start):`${boardDateLabel(coverage.start)}–${boardDateLabel(coverage.end)}`:null;
 const emailDates=emailNotes.flatMap(note=>note.date?[note.date]:[]).sort(),emailScope=emailDates.length?emailDates[0]===emailDates.at(-1)?boardDateLabel(emailDates[0]):`${boardDateLabel(emailDates[0])}–${boardDateLabel(emailDates.at(-1)!)}`:null;
 function agendaItem(note:BoardNote,groupDay?:string){return <li key={note.id}><button type="button" ref={button=>registerButton(note.id,button)} disabled={disabled} className={`${styles.meeting} ${note.email?styles.emailMeeting:''} ${activeId===note.id?styles.active:''}`} onClick={()=>onOpen(note)} aria-label={`Open ${note.email?boardSourceLabel(note):'meeting'}: ${note.title}${note.done?', done on board':''}`}><span className={styles.meetingTime}>{note.email&&!note.email.dueAt?'Undated':note.calendar?.allDay?'All day':boardNoteTime(note).replace(' SGT','')}<i aria-hidden="true"/></span><span className={styles.meetingText}>{note.email&&<small className={styles.mailType}><Mail size={12}/>{boardSourceLabel(note)}</small>}<strong>{note.title}</strong>{note.email&&<small>{boardFollowupStateLabel(note)}</small>}{note.calendar&&note.date&&groupDay&&note.date<groupDay&&<small>From {boardDateLabel(note.date)}</small>}{note.done&&<small className={styles.done}><Check size={11}/>Done on board</small>}</span><ArrowUpRight size={15}/></button></li>;}

 if(!data)return <div className={styles.unavailable} aria-busy={loading}>{loading?<LoaderCircle size={25} className={styles.spin}/>:<CalendarDays size={28}/>}<p>{loading?'Loading the calendar…':'Calendar unavailable.'}</p>{!loading&&<button type="button" onClick={onRefresh}>Try again</button>}</div>;
 return <div className={styles.layout} aria-busy={loading}>
  <aside className={styles.monthCard} aria-label="Choose a calendar date">
   <div className={styles.monthHeader}><h3 id={`${id}-month`}>{boardMonthLabel(currentMonth)}</h3><div><button type="button" disabled={!canPrevious||disabled} aria-label="Previous month" onClick={()=>{setMonth(previousMonth);setFocused(null);}}><ChevronLeft size={16}/></button><button type="button" disabled={!canNext||disabled} aria-label="Next month" onClick={()=>{setMonth(nextMonth);setFocused(null);}}><ChevronRight size={16}/></button></div></div>
   <table className={styles.month} aria-labelledby={`${id}-month`}><thead><tr>{weekdays.map(day=><th key={day} scope="col"><abbr title={day==='Thu'?'Thursday':day==='Tue'?'Tuesday':day==='Wed'?'Wednesday':day==='Sat'?'Saturday':day==='Mon'?'Monday':day==='Fri'?'Friday':'Sunday'}>{day.slice(0,1)}</abbr></th>)}</tr></thead><tbody>{Array.from({length:6},(_,row)=><tr key={row}>{days.slice(row*7,row*7+7).map(day=>{
    const count=filter==='followups'?0:calendarNotes.filter(note=>boardCalendarOverlaps(note,day)).length,emails=filter==='meetings'?0:emailNotes.filter(note=>note.date===day).length;
    const counts=filter==='meetings'?`${count} ${count===1?'meeting':'meetings'}`:filter==='followups'?`${emails} follow-up ${emails===1?'item':'items'}`:`${count} ${count===1?'meeting':'meetings'}, ${emails} follow-up ${emails===1?'item':'items'}`;
    return <td key={day}><button type="button" ref={button=>{if(button)dayRefs.current.set(day,button);else dayRefs.current.delete(day);}} className={`${day.slice(0,7)!==currentMonth.slice(0,7)?styles.adjacent:''} ${day===today?styles.today:''}`} aria-label={`${boardDateLabel(day)}${day===today?', today':''}${selectable(day)?`, ${counts}${filter!=='followups'&&!covered(day)?', Calendar outside synced dates':''}`:', outside published dates'}`} aria-current={day===today?'date':undefined} aria-pressed={selected===day} tabIndex={day===activeDay?0:-1} disabled={!selectable(day)||disabled} onKeyDown={event=>moveFocus(event,day)} onClick={()=>chooseDay(day)}><span>{Number(day.slice(-2))}</span><i aria-hidden="true" className={emails?`${styles.hasEmails} ${count?styles.hasBoth:''}`:count?styles.hasMeetings:undefined}/></button></td>;
   })}</tr>)}</tbody></table>
   <button type="button" className={styles.upcomingButton} aria-pressed={selected===null} disabled={disabled} onClick={showUpcoming}>Today & upcoming</button>
   <p className={styles.scope}>{filter==='followups'?emailScope?<>Published follow-up dates<br/><span>{emailScope}</span></>:'No dated follow-ups in the published feed.':scopeLabel?<>Calendar synced dates<br/><span>{scopeLabel}</span></>:'No calendar dates synced yet.'}<small>Singapore time{filter!=='meetings'&&' · Email tasks are not Calendar events'}</small></p>
  </aside>
  <section className={styles.agenda} aria-labelledby={`${id}-agenda`}>
   <div className={styles.agendaHeader}><div><h3 id={`${id}-agenda`}>{selected?boardDateLabel(selected):'Today & upcoming'}</h3><p>{sourceLabel}</p></div><div className={styles.agendaControls}><label className={styles.filter}><span>Show</span><select aria-label="Calendar filter" value={filter} disabled={disabled} onChange={event=>setFilter(event.target.value as CalendarFilter)}><option value="all">All</option><option value="followups">Follow-ups</option><option value="meetings">Meetings</option></select></label><span aria-live="polite">{events.length} {events.length===1?'item':'items'}{!selected&&undated.length>0&&` · ${undated.length} undated`}</span></div></div>
   <div ref={agendaScroll} className={styles.agendaScroll} role="region" aria-label={filter==='meetings'?'Meeting list':filter==='followups'?'Follow-up and review list':'Meeting and follow-up list'} tabIndex={0}>
   {error&&<p className={styles.syncWarning} role="status">The latest HQ view could not be loaded. Showing the last published items.</p>}
   {filter!=='followups'&&(data.calendar.status!=='current'||!coverage)&&<p className={styles.syncWarning} role="status">{data.calendar.status==='unconfigured'?'Calendar sync is not configured.':data.calendar.status==='error'?'The latest Calendar check failed. Showing the last synced meetings.':data.calendar.status==='stale'?'This calendar needs an update. Showing the last synced meetings.':data.calendar.status==='waiting'?'Waiting for the calendar to sync.':'Calendar coverage is unavailable.'}</p>}
   {filter!=='meetings'&&(data.followups?<p className={`${styles.emailSync} ${data.followups.status==='stale'?styles.staleEmail:''}`}>{boardFollowupSyncLabel(data)}</p>:filter==='followups'?<p className={styles.emailSync}>No Outreach follow-up feed has been published.</p>:null)}
   {!events.length&&(selected||!undated.length)?<div className={styles.empty}><CalendarDays size={28}/><h4>{empty.title}</h4><p>{empty.description}</p>{empty.refresh&&<button type="button" disabled={loading} onClick={onRefresh}>Reload published view</button>}</div>:<div className={styles.groups}>{groups.map(group=><section key={group.day} aria-label={boardDateLabel(group.day)}>{!selected&&<h4 className={styles.dayHeading}><time dateTime={group.day}>{group.day===today?'Today':boardDateLabel(group.day)}</time>{filter!=='followups'&&!covered(group.day)&&group.notes.every(note=>note.email)&&<small>Outreach schedule only · Calendar outside synced dates</small>}</h4>}<ol>{group.notes.map(note=>agendaItem(note,group.day))}</ol></section>)}</div>}
   {!selected&&undated.length>0&&<section className={styles.undated} aria-label="Undated follow-ups"><h4 className={styles.dayHeading}><Mail size={13}/>Undated / on hold</h4><p>No due date was supplied. These are not scheduled Calendar events.</p><ol>{undated.map(note=>agendaItem(note))}</ol></section>}

   </div>
  </section>
 </div>;
}
