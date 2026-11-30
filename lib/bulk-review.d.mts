import type {AgentId,AgentState} from './model';
import type {ChatEntry,ChatCompletion,ChatMessage,ChatOutput} from './chat-history.mjs';
export type BulkReviewRequest={action:'archive';agentId:AgentId;ids:string[]}|{action:'reviews';ids:string[]};
export type BulkReviewState={busy:boolean;message:string;error:boolean};
export type BulkReviewReceipt={acknowledged:string[];alreadyDone:string[];skipped:{id:string;reason:'recent'|'inflight'|'unavailable'}[];completed:Record<string,boolean>;reviewed:Record<string,string>};
export function bulkReviewTargets(rows:(ChatEntry|ChatCompletion)[],agentId?:AgentId):string[];
export function parseBulkReviewReceipt(value:unknown,request:BulkReviewRequest):BulkReviewReceipt;
export function bulkReviewFeedback(receipt:BulkReviewReceipt):string;
export function demoBulkReviewReceipt(request:BulkReviewRequest,data:{messages:ChatMessage[];history:ChatOutput[];completions:ChatCompletion[];states?:AgentState[];expired?:Record<string,boolean>}):unknown;
