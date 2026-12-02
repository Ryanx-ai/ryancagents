export function issueRuntimeTicket(key:string,origin:string,installationId:string,mode:string,now?:number):string;
export function verifyRuntimeTicket(ticket:unknown,key:string,origin:string,installationId:string,now?:number):any;
export function runtimeReceipt(ticket:string,key:string,result:{savedMode:string;appliedMode:string},now?:number):string;
export function verifyRuntimeReceipt(ticket:unknown,receipt:unknown,key:string,origin:string,installationId:string,now?:number):{savedMode:'on'|'off';appliedMode:'on'|'off';checkedAt:string}|null;
