import type {BoardNote,BoardResponse} from './board.mjs';
export type CalendarFilter='all'|'followups'|'meetings';
export const CALENDAR_FILTERS:CalendarFilter[];
export function calendarItemMatches(note:BoardNote,filter?:CalendarFilter):boolean;
export function filterCalendarItems<T extends BoardNote>(notes:T[],filter?:CalendarFilter):T[];
export function calendarFilterRange(data:BoardResponse|null,filter:CalendarFilter,calendarCoverage:{start:string;end:string}|null):{start:string;end:string}|null;
export function calendarEmptyState(input:{filter?:CalendarFilter;selected?:boolean;calendarReady?:boolean;followupsStatus?:'waiting'|'current'|'stale';loadError?:boolean}):{title:string;description:string;refresh:boolean};
