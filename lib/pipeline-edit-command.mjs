// Shared with the installed Mac relay. Only the authenticated structured route
// may create this reserved command; ordinary chat input drops these fields.
export const PIPELINE_EDIT_CAPABILITY='contact-map-v1';
export const PIPELINE_EDIT_STAGES=Object.freeze(['Scheduled','Proposal','Negotiation','Quotation','Invoice','Handover']);
export const pipelineEditRequestId=value=>typeof value==='string'&&/^\d{8}-[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/.test(value);
export function isPipelineEditCommand(value){
 const edit=value?.pipelineEdit;
 return value?.source==='pipeline-edit'&&value.agentId==='contacts'&&pipelineEditRequestId(value.id)&&edit?.schemaVersion===1&&edit.requestId===value.id&&edit.sourceTarget==='contact-map'&&['stage','add_company'].includes(edit.kind)&&PIPELINE_EDIT_STAGES.includes(edit.stage);
}
export function pipelineEditDeliveryAllowed(message,capability){return message.source!=='pipeline-edit'||capability===PIPELINE_EDIT_CAPABILITY&&isPipelineEditCommand(message);}
