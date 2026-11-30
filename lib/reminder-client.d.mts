import type {Reminder,ReminderCreate} from './reminders.mjs';
export type ReminderClientState={reminders:Reminder[];loaded:boolean;loading:boolean;error:string;busy:string|null};
export type ReminderClient={start:()=>Promise<void>;refresh:()=>Promise<void>;setOpen:(open:boolean)=>void;visibilityChanged:()=>void;create:(input:ReminderCreate)=>Promise<Reminder>;update:(reminder:Reminder,action:'cancel'|'acknowledge')=>Promise<Reminder>;stop:()=>void};
export function emptyReminderClient():ReminderClientState;
export function createReminderClient(options:{request:(url:string,init?:RequestInit)=>Promise<Response>;onChange:(state:ReminderClientState)=>void;visible?:()=>boolean;now?:()=>number;setTimer?:(callback:()=>void,delay:number)=>unknown;clearTimer?:(timer:unknown)=>void}):ReminderClient;
