import type {AgentId} from './model';

export type WorkflowPort='left'|'right'|'top'|'bottom';
export type WorkflowRouteKind='flow'|'review'|'hold'|'handoff'|'context'|'projection';
export type WorkflowRoute={source:string;target:string;label:string;kind:WorkflowRouteKind;sourcePort:WorkflowPort;targetPort:WorkflowPort};
export type WorkflowGraph={summary:string;positions:Record<string,{x:number;y:number}>;routes:WorkflowRoute[]};
const route=(source:string,target:string,label='',kind:WorkflowRouteKind='flow',sourcePort:WorkflowPort='right',targetPort:WorkflowPort='left'):WorkflowRoute=>({source,target,label,kind,sourcePort,targetPort});
const graph=(summary:string,positions:Record<string,[number,number]>,routes:WorkflowRoute[]):WorkflowGraph=>({summary,positions:Object.fromEntries(Object.entries(positions).map(([id,[x,y]])=>[id,{x,y}])),routes});

/** Documented routes, never an executable graph or node-level telemetry. */
export const workflowGraphs:Record<AgentId,WorkflowGraph>={
 research:graph('Check the research scope and source evidence before reporting findings. The requested Manager handoff is explanatory, not an automatic dispatch or collector.',{
  'research-trigger':[0,0],'research-scope':[260,0],'research-sources':[520,0],
  'research-verify':[780,0],'research-output':[780,230],'research-manager':[520,230],
 },[
  route('research-trigger','research-scope'),route('research-scope','research-sources','Within scope','review'),
  route('research-sources','research-verify','Evidence','review'),route('research-verify','research-sources','Check gaps','review','top','top'),
  route('research-verify','research-output','Checked findings','review','bottom','top'),
  route('research-output','research-manager','Requested report','handoff','left','right'),
 ]),
 manager:graph('Status questions return directly. Requested work routes to the appropriate existing chat; results are used when reported, not automatically awaited.',{
  'manager-trigger':[0,170],'manager-context':[260,170],'manager-plan':[520,170],'manager-delegate':[780,170],
  'manager-scheduler':[0,350],'manager-outreach':[210,350],'manager-contacts':[420,350],'manager-designer':[630,350],'manager-proposal':[840,350],'manager-jenn':[1050,350],'manager-research':[1260,350],
  'manager-reports':[520,540],'manager-review':[800,540],'manager-output':[260,0],
 },[
  route('manager-trigger','manager-context'),route('manager-context','manager-plan','Requested work'),route('manager-plan','manager-delegate','Within scope'),
  route('manager-context','manager-output','Status only','flow','top','bottom'),route('manager-delegate','manager-output','Queued handoff','context','top','right'),
  ...(['scheduler','outreach','contacts','designer','proposal','jenn','research'] as const).flatMap(id=>[
   route('manager-delegate',`manager-${id}`,'Requested assignment','handoff','bottom','top'),
   route(`manager-${id}`,'manager-reports','When reported','context','bottom','top'),
  ]),
  route('manager-reports','manager-review','Decision needed','review'),
 ]),
 scheduler:graph('Triage branches by intent. Calendar-to-Blackboard is a separate read-only projection; board acknowledgement never resolves a meeting issue.',{
  'scheduler-trigger':[0,180],'scheduler-read':[260,180],'scheduler-exclusions':[520,0],'scheduler-availability':[520,180],'scheduler-book':[780,180],
  'scheduler-attention':[520,370],'scheduler-reminders':[780,370],'scheduler-output':[1040,180],
  'scheduler-calendar':[0,420],'scheduler-board':[260,610],
 },[
  route('scheduler-trigger','scheduler-read'),route('scheduler-read','scheduler-exclusions','Opt-out','flow','top','left'),
  route('scheduler-read','scheduler-availability','Scheduling'),route('scheduler-availability','scheduler-book','Eligible slot'),
  route('scheduler-read','scheduler-attention','Meeting change','review','bottom','left'),
  route('scheduler-availability','scheduler-attention','Needs Ryan','review','bottom','top'),
  route('scheduler-exclusions','scheduler-output','Verified update','flow','right','top'),route('scheduler-book','scheduler-output','Verified outcome'),
  route('scheduler-read','scheduler-reminders','Selected meetings only','review','bottom','top'),route('scheduler-reminders','scheduler-output','Reminder or hold','flow','right','bottom'),
  route('scheduler-attention','scheduler-output','Unresolved alerts','context','top','bottom'),
  route('scheduler-trigger','scheduler-calendar','Existing cycle','projection','bottom','top'),route('scheduler-calendar','scheduler-board','Complete 14-day snapshot','projection','bottom','left'),
 ]),
 contacts:graph('Research is screened before map updates. This research batch stays in Review until released; duplicate and uncertain routes remain held.',{
  'contacts-trigger':[0,180],'contacts-research':[260,180],'contacts-deduplicate':[520,180],'contacts-enrich':[780,0],
  'contacts-map':[1040,0],'contacts-review':[1040,220],'contacts-handoff':[780,440],'contacts-held':[520,440],
 },[
  route('contacts-trigger','contacts-research'),route('contacts-research','contacts-deduplicate'),route('contacts-deduplicate','contacts-enrich','Screened','flow','top','left'),
  route('contacts-deduplicate','contacts-held','Duplicate / excluded','hold','bottom','top'),route('contacts-enrich','contacts-map','Evidenced routes'),
  route('contacts-enrich','contacts-held','Unverified','hold','bottom','right'),route('contacts-map','contacts-review','Pending review','review','bottom','top'),
  route('contacts-review','contacts-handoff','Explicit batch release','handoff','bottom','right'),route('contacts-review','contacts-held','Keep on hold','hold','left','right'),
 ]),
 outreach:graph('Standing eligible work and scoped releases share the same guard. A single due follow-up is checked afresh; uncertain sends are reconciled, never blindly replayed.',{
  'outreach-cycle':[0,0],'outreach-trigger':[0,370],'outreach-followup':[520,0],'outreach-guard':[260,200],
  'outreach-checks':[520,200],'outreach-draft':[780,0],'outreach-send':[1040,0],'outreach-verify':[1040,200],
  'outreach-held':[520,440],'outreach-output':[780,440],
 },[
  route('outreach-cycle','outreach-guard','Authorized work','flow','bottom','left'),route('outreach-guard','outreach-followup','Due follow-up','review','top','left'),
  route('outreach-followup','outreach-checks','One only · fresh checks','review','bottom','top'),route('outreach-trigger','outreach-guard','Specific authority','review','right','bottom'),
  route('outreach-guard','outreach-checks','Initial candidates'),route('outreach-guard','outreach-held','Paused / quota / uncertainty','hold','bottom','left'),
  route('outreach-checks','outreach-draft','Eligible now','flow','right','bottom'),route('outreach-checks','outreach-held','Reply / exclusion / hold','hold','bottom','top'),
  route('outreach-draft','outreach-send','Within authority'),route('outreach-send','outreach-verify','Accepted → read back','flow','bottom','top'),
  route('outreach-send','outreach-held','Rejected / uncertain','hold','right','top'),route('outreach-verify','outreach-output','Verified evidence','flow','bottom','right'),
  route('outreach-verify','outreach-held','Evidence unresolved','hold','left','right'),route('outreach-held','outreach-output','Actionable report only','context'),
 ]),
 proposal:graph('Review source-backed deal facts through negotiation, quotation signoff, invoice and payment verification, then programme handover. The tracker is read-only; Studio remains a separate proposal branch. No route automatically sends, invoices, pays or enrols.',{
  'proposal-trigger':[0,220],'pipeline-source':[260,220],'pipeline-negotiation':[520,220],'pipeline-quote':[780,220],
  'pipeline-invoice':[1040,220],'pipeline-payment':[1300,220],'pipeline-handover':[1560,220],
  'pipeline-tracker':[1040,470],'pipeline-held':[520,470],
  'proposal-template':[260,-100],'proposal-draft':[520,-100],'proposal-save':[780,-100],
  'proposal-review':[1040,-100],'proposal-output':[1300,-100],
 },[
  route('proposal-trigger','pipeline-source','Pipeline request'),
  route('pipeline-source','pipeline-negotiation','Verified context'),route('pipeline-negotiation','pipeline-quote','Ryan reviews','review'),
  route('pipeline-quote','pipeline-invoice','Invoice evidence','review'),route('pipeline-invoice','pipeline-payment','Payment evidence','review'),
  route('pipeline-payment','pipeline-handover','Ryan decides','review'),
  route('pipeline-source','pipeline-held','Missing evidence','hold','bottom','left'),route('pipeline-quote','pipeline-held','Unresolved terms','hold','bottom','top'),
  route('pipeline-source','pipeline-tracker','Verified snapshot','projection','bottom','left'),
  route('proposal-trigger','proposal-template','Proposal request','flow','top','left'),route('proposal-template','proposal-draft'),route('proposal-draft','proposal-save','Revision checked'),
  route('proposal-save','proposal-review','In review','review'),route('proposal-review','proposal-output','Export requested','review'),
  route('proposal-review','proposal-template','Refine same draft','review','top','top'),
 ]),
 designer:graph('Review and check the change, then publish through the authorized GitHub and Vercel projects. Verify the exact revision and live UI before Ryan’s review; failures return to checks and fixes.',{
  'designer-trigger':[0,0],'designer-inspect':[260,0],'designer-build':[520,0],'designer-check':[780,0],
  'designer-github':[1040,0],'designer-vercel':[1040,240],'designer-output':[780,240],'designer-review':[520,240],'designer-jenn':[260,240],
 },[
  route('designer-trigger','designer-inspect'),route('designer-inspect','designer-build'),route('designer-build','designer-check','Validate'),
  route('designer-check','designer-build','Fix observed issues','review','top','top'),route('designer-check','designer-github','Authorized publish','review'),
  route('designer-github','designer-vercel','Confirmed revision','flow','bottom','top'),
  route('designer-vercel','designer-output','Ready for verification','flow','left','right'),
  route('designer-github','designer-check','Push issue','hold','top','top'),
  route('designer-vercel','designer-check','Build or deploy issue','hold','left','bottom'),
  route('designer-output','designer-check','Verification issue','hold','top','bottom'),
  route('designer-check','designer-review','Reviewable handoff','context','bottom','right'),route('designer-output','designer-review','Verified result','review','left','right'),
  route('designer-review','designer-build','Scoped refinements','review','top','bottom'),
  route('designer-review','designer-jenn','Requested packaging','handoff','left','right'),
 ]),
 jenn:graph('Build the authorized Pangea demo, check the code and release scope, then publish through its GitHub and Vercel projects. Verify the exact revision and live UI before Ryan’s review. Wellness stays conversational.',{
  'jenn-trigger':[0,0],'jenn-scope':[260,0],'jenn-readiness':[520,0],'jenn-build':[780,0],'jenn-check':[1040,0],
  'jenn-designer':[520,-220],'jenn-manager':[780,-220],'jenn-approval':[1040,240],'jenn-github':[780,240],
  'jenn-vercel':[520,240],'jenn-output':[260,240],'jenn-review':[0,240],'jenn-wellness':[0,-220],
 },[
  route('jenn-trigger','jenn-scope'),route('jenn-scope','jenn-readiness','Authorized work','review'),
  route('jenn-readiness','jenn-build','Scoped implementation'),route('jenn-build','jenn-check','Validate'),
  route('jenn-readiness','jenn-designer','Requested packaging','handoff','top','bottom'),
  route('jenn-designer','jenn-build','When reported','context','bottom','top'),
  route('jenn-readiness','jenn-manager','Requested coordination','handoff','top','bottom'),
  route('jenn-manager','jenn-build','When reported','context','bottom','top'),
  route('jenn-check','jenn-build','Fix observed issues','review','top','top'),
  route('jenn-check','jenn-approval','Confirm release authority','review','bottom','top'),
  route('jenn-approval','jenn-github','Authorized publish','review','left','right'),
  route('jenn-github','jenn-vercel','Confirmed revision','flow','left','right'),
  route('jenn-vercel','jenn-output','Ready for verification','flow','left','right'),
  route('jenn-github','jenn-check','Push issue','hold','top','bottom'),
  route('jenn-vercel','jenn-check','Build or deploy issue','hold','top','bottom'),
  route('jenn-output','jenn-check','Verification issue','hold','top','bottom'),
  route('jenn-output','jenn-review','Verified result','review','left','right'),
  route('jenn-approval','jenn-build','Requested refinements','review','top','bottom'),
  route('jenn-review','jenn-scope','Scoped refinements','review','top','bottom'),
  route('jenn-scope','jenn-wellness','Conversational nudge','context','top','bottom'),
 ]),
};

export function workflowOutgoing(graph:WorkflowGraph,id:string){return graph.routes.filter(route=>route.source===id);}
export function workflowRouteMoves(kind:WorkflowRouteKind,online:boolean,status:string,paused:boolean){return online&&status==='working'&&!paused&&!['handoff','context','projection'].includes(kind);}

// Compact diagram captions fit between cards. Full conditions remain in the
// shared route labels used by mobile and the inspector.
const diagramLabels:Record<string,string>={
 'Requested work':'Requested','Within scope':'In scope','Decision needed':'Review',
 'Scheduling':'Schedule','Eligible slot':'Eligible','Verified outcome':'Verified','Verified update':'Verified',
 'Meeting change':'Changes','Selected meetings only':'Selected','Reminder or hold':'Outcome','Existing cycle':'Cycle','Complete 14-day snapshot':'14 days',
 'Duplicate / excluded':'Held','Evidenced routes':'Verified','Keep on hold':'Hold','Pending review':'Review',
 'Due follow-up':'Due','One only · fresh checks':'One due','Specific authority':'Scoped','Initial candidates':'Initial',
 'Paused / quota / uncertainty':'Gated','Reply / exclusion / hold':'Held','Within authority':'Scoped','Accepted → read back':'Read back',
 'Rejected / uncertain':'Reconcile','Verified evidence':'Verified','Actionable report only':'Report',
 'Revision checked':'Checked','Export requested':'Requested','Refine same draft':'Refine',
 'Fix observed issues':'Fix','Authorized publish':'Allowed','Reviewable handoff':'Handoff','Review result':'Review','Scoped refinements':'Refine',
 'Requested packaging':'Packaging','Requested coordination':'Coordinate','Authorized preparation':'Scoped','Review available evidence':'Evidence',
 'Explicit decision':'Decision','Requested refinements':'Refine','Conversational nudge':'In chat','Ryan decides':'Approval',
 'Confirmed revision':'Commit','Ready for verification':'Ready?','Build or deploy issue':'Issue','Verification issue':'Issue',
 'Verified result':'Verified','Confirm release authority':'Authority','Scoped implementation':'Build',
};
export function workflowDiagramLabel(route:WorkflowRoute){return diagramLabels[route.label]??route.label;}
