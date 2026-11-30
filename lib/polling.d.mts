export type PollResult=number|{delay:number;retryAfterMs?:number};
export type VisiblePoller={start:()=>Promise<void>;wake:()=>Promise<void>;visibilityChanged:()=>Promise<void>;stop:()=>void};
export function pollRetryAfter(retryAfter:string|null,now?:number):number;
export function pollRetryDelay(failures:number,retryAfter:string|null,now?:number):number;
export function createVisiblePoller(options:{task:()=>Promise<PollResult>;visible?:()=>boolean;now?:()=>number;setTimer?:(callback:()=>void,delay:number)=>unknown;clearTimer?:(timer:unknown)=>void;minGap?:number}):VisiblePoller;
