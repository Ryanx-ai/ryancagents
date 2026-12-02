export type CalendarSchedule={timeZone:'Asia/Singapore';days:'daily';times:string[];verifiedAt:string};
export function checkedCalendarSchedule(value:unknown):CalendarSchedule;
export function calendarReadOverdue(observedAt:string|null,schedule?:CalendarSchedule,now?:number):boolean;
