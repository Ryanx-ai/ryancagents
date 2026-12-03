export const PIPELINE_EDIT_CAPABILITY:string;
export const PIPELINE_EDIT_STAGES:readonly ['Scheduled','Proposal','Negotiation','Quotation','Invoice','Handover'];
export function pipelineEditRequestId(value:unknown):boolean;
export function isPipelineEditCommand(value:any):boolean;
export function pipelineEditDeliveryAllowed(message:any,capability:string|null):boolean;
