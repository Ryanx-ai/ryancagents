import type {AgentId} from './model';
export const officeLayout:{size:number[];feet:Record<string,number>;desks:{x:number;y:number;floor:'upstairs'|'downstairs';agent:string|null}[];standing:Record<string,{x:number;floor:string}>;jenn:{x:number;floor:string};clock:number[];sign:number[];board:{x:number;y:number;width:number;height:number};monitor:{x:number;y:number;width:number;height:number}};
export const officePlaces:Record<AgentId,{home:number;floor:'upstairs'|'downstairs'}>;
