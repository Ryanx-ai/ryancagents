const dayFormat=new Intl.DateTimeFormat('en-SG',{timeZone:'Asia/Singapore',day:'numeric',month:'short',year:'numeric'});
const timeFormat=new Intl.DateTimeFormat('en-SG',{timeZone:'Asia/Singapore',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
const timestampFormat=new Intl.DateTimeFormat('en-SG',{timeZone:'Asia/Singapore',day:'numeric',month:'short',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
export function pipelineDate(value:string|null|undefined){if(!value)return 'Not recorded';const date=new Date(/^\d{4}-\d{2}-\d{2}$/.test(value)?value+'T00:00:00+08:00':value);return Number.isFinite(date.getTime())?dayFormat.format(date)+(/^\d{4}-\d{2}-\d{2}$/.test(value)?'':` · ${timeFormat.format(date)} SGT`):'Not recorded';}
export function pipelineChecked(value:string|null|undefined){if(!value)return 'Not checked';const date=new Date(value);return Number.isFinite(date.getTime())?timestampFormat.format(date)+' SGT':'Not checked';}
export function pipelineMoney(value:number|null|undefined,currency:string|null|undefined){
 if(value===null||value===undefined||!Number.isFinite(value))return 'Unknown';
 const number=new Intl.NumberFormat('en-SG',{minimumFractionDigits:2,maximumFractionDigits:2}).format(value);
 return currency?`${currency} ${number}`:`${number} · currency unknown`;
}
export function pipelineStatus(value:string){return ({unknown:'Unknown',draft:'Draft',review:'In review',sent:'Sent',accepted:'Accepted',declined:'Declined',superseded:'Superseded',not_issued:'Not issued',issued:'Issued',part_paid:'Part paid',paid:'Paid',cancelled:'Cancelled'} as Record<string,string>)[value]||value;}

// Group source-owned stages without inferring progress from amounts or a PDF.
export const PIPELINE_STAGES=['Scheduled','Proposal','Negotiation','Quotation','Invoice','Handover'] as const;
export type PipelineStage=typeof PIPELINE_STAGES[number];
const stageGroups:Record<string,PipelineStage>={
 scheduled:'Scheduled',discovery:'Scheduled','meeting scheduled':'Scheduled','discovery scheduled':'Scheduled',
 proposal:'Proposal','proposal review':'Proposal','proposal preparation':'Proposal','proposal follow-up':'Proposal','proposal status to confirm':'Proposal','proposal review postponed':'Proposal',
 negotiation:'Negotiation','in negotiation':'Negotiation',
 quotation:'Quotation','quotation review':'Quotation','quotation sent':'Quotation','quotation accepted':'Quotation',
 invoice:'Invoice','invoice prepared':'Invoice','invoice issued':'Invoice',invoiced:'Invoice','payment pending':'Invoice','part paid':'Invoice',paid:'Invoice',
 handover:'Handover','programme handover':'Handover','programme handover complete':'Handover',
};
export function pipelineStage(stage:string):PipelineStage|'Other'{return stageGroups[stage.trim().toLowerCase()]||'Other';}
export function pipelineStageRank(stage:string){return PIPELINE_STAGES.indexOf(pipelineStage(stage) as PipelineStage);}
export function orderPipeline<T extends {id:string;company:string;stage:string}>(records:readonly T[],requestedStages:ReadonlyMap<string,string>=new Map()):T[]{return [...records].sort((a,b)=>pipelineStageRank(requestedStages.get(b.id)||b.stage)-pipelineStageRank(requestedStages.get(a.id)||a.stage)||a.company.localeCompare(b.company,'en')||a.id.localeCompare(b.id));}
