export type HqRefreshState={busy:boolean;result:'idle'|'success'|'error';message:string};
export function emptyHqRefresh():HqRefreshState;
export type HqRefreshController={start:(wake:Array<()=>unknown>)=>boolean;response:(url:string,response:Response)=>Promise<void>;failed:(url:string)=>void;interrupted:()=>void;stop:()=>void};
export function createHqRefresh(options:{onChange:(state:HqRefreshState)=>void;setTimer?:(callback:()=>void,delay:number)=>unknown;clearTimer?:(timer:unknown)=>void;timeoutMs?:number}):HqRefreshController;
