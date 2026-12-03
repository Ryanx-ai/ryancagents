import {createHash} from 'node:crypto';
import {validateOpportunitySnapshot,projectManagerOpportunities} from './board-opportunities.mjs';

export const CONTACT_SHEET='18EkrmHEdCp-XMJt1r2Xp1POWAYsJYluzNaJY9brhWnM';
const hash=v=>createHash('sha256').update(JSON.stringify(v)).digest('hex');
const normalize=v=>String(v||'').toLowerCase().replace(/[^a-z0-9]/g,'');
const clean=(v,n=2000)=>String(v??'').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g,'').trim().slice(0,n);
export function currentText(value){return clean(String(value??'').split(/\n\s*(?:Earlier\b|Superseded history\b|Previous (?:history|context)\b)/i)[0],16000);}
function cells(headers,values){return Object.fromEntries(headers.map((h,i)=>[String(h||'').trim(),String(values[i]??'').trim()]));}
function required(headers,names){for(const name of names)if(!headers.map(h=>String(h||'').trim()).includes(name))throw Error('Contact source headers changed: '+name);}
const unique=values=>[...new Set(values.filter(Boolean))];
const emailSet=v=>unique((String(v||'').toLowerCase().match(/[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}/g)||[]));
function sheetLink(gid,row,label){return {label,url:`https://docs.google.com/spreadsheets/d/${CONTACT_SHEET}/edit?gid=${gid}#gid=${gid}&range=A${row}`};}
function evidenceLinks(text){return unique(String(text).match(/https:\/\/(?:mail|calendar|www)\.google\.com\/[^\s<>]+/g)||[]).filter(u=>!u.startsWith('https://www.')||u.startsWith('https://www.google.com/calendar/')).map(u=>({label:u.includes('/calendar/')?'Calendar evidence':'Email evidence',url:u.replace('https://www.google.com/calendar/','https://calendar.google.com/calendar/').replace(/[),.;]+$/,'')}));}
// Parse only dates in explicitly actionable fields; never mine a historical block
// or a leave-end date to invent an executable follow-up.
export function explicitDate(value,year){
 const text=currentText(value),iso=text.match(/\b(20\d{2}-\d{2}-\d{2})(?:[ T](\d{2}:\d{2})(?::\d{2})?(?:\s*SGT|\+08:00))?/);
 if(iso){if(!Number.isFinite(Date.parse(iso[1]))||new Date(iso[1]).toISOString().slice(0,10)!==iso[1])return null;return iso[2]?`${iso[1]}T${iso[2]}:00+08:00`:iso[1];}
 const words=text.match(/\b(\d{1,2})\s+(Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:tember)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)(?:\s+(20\d{2}))?(?:,?\s+(\d{1,2}):([0-5]\d))?/i);
 if(!words)return null;
 const month=['jan','feb','mar','apr','may','jun','jul','aug','sep','oct','nov','dec'].indexOf(words[2].slice(0,3).toLowerCase())+1;
 const date=`${words[3]||year}-${String(month).padStart(2,'0')}-${words[1].padStart(2,'0')}`;
 if(!Number.isFinite(Date.parse(date))||new Date(date).toISOString().slice(0,10)!==date)return null;
 return words[4]?`${date}T${words[4].padStart(2,'0')}:${words[5]}:00+08:00`:date;
}
function nextFrom(text){return currentText(text).match(/(?:^|\n)(?:Next(?: action)?|INTERNAL REVIEW)\s*:\s*([\s\S]+)/i)?.[1]?.trim()||'';}
const negative=t=>/^(?:Declined|DNC|Review\s*[—–-]?\s*DNC)\b/i.test(t)||/\b(?:do not contact|opted out|opt[ -]?out requested|not interested|declined training|please unsubscribe|unsubscribe me|no longer wish)\b/i.test(String(t).replace(/\b(?:not|no)\s+(?:a |an |human |company |permanent )*(?:decline|rejection|opt[ -]?out)(?:\s+or\s+(?:opt[ -]?out|rejection|decline))?/gi,''));
const deferred=t=>/\b(?:DEFERRED|DEFERRED NURTURE|not (?:considering|pursuing).*training until|internal review.*(?:2027|next year))\b/i.test(t);
const held=t=>/\b(?:UNDATED HOLD|MANUAL HOLD|POSTPONED|ROUTING HOLD|REVIEW HOLD|ALREADY HANDLED|OUTCOME TO VERIFY|PAST MEETING|OUTCOME CHECK)\b/i.test(t);
const automatic=t=>/\b(?:out.of.office|automatic (?:response|reply|acknowledgement|case)|auto.ack|auto.reply|Auto-Submitted|maternity leave|on leave|away with limited|service.case notification|delivery fail|mailbox.*not.*monitored|does not establish human authorship)\b/i.test(t);
const explicitReferral=t=>/\b(?:forwarded (?:internally|your|the|this|it)|human forwarding confirmed|suppl(?:ied|ies) .{0,100}(?:HR|route|@)|gives HR route|referred (?:you|Ryan|us|to)|redirected (?:you|Ryan|us)|(?:please|kindly) (?:address|contact|email)|(?:L&D|HR) referral|routes? (?:partnerships|enquiries)|provided .{0,80}(?:email|contact|route))\b/i.test(t);
const substantive=t=>!/\b(?:no (?:human |substantive )?(?:reply|response)|not (?:a |proven )?(?:human interest|buying interest))\b/i.test(t)&&/\b(?:replied positively|replied substantively|requested (?:course|training|a meeting)|reviewing (?:available )?courses|human reply received|meeting (?:held|accepted)|call (?:held|completed)|completed (?:phone )?call|direct conversation|invitation received|invited (?:Ryan|us)|accepted (?:the |a )?(?:meeting|invitation))\b/i.test(t);

export function classifyOpportunity({stage='',info='',response='',mapStatus='',baselineCategory='',apolloStatus=''}={}){
 const headline=[stage,currentText(info).slice(0,900),currentText(mapStatus).slice(0,900),apolloStatus].join('\n');
 const evidence=[currentText(response),currentText(info),currentText(mapStatus)].join('\n');
 const isNegative=negative(stage)||negative(currentText(response))||negative(currentText(mapStatus))||negative(currentText(info));
 const isDeferred=deferred(headline),isHeld=held(headline),auto=automatic(response);
 const priorDirect=['active_direct','active_joint','warm_outcome_check'].includes(baselineCategory);
 const route=t=>explicitReferral(t)&&(/\b(?:human forwarding confirmed|forwarded internally|forwarded (?:your|the|this).{0,60}(?:HR|training|team))\b/i.test(t)||emailSet(t).length>0&&/\b(?:HR|L&D|training|Co-CEO|manager|partnerships|referred|redirected|chief|business)\b/i.test(t));
 const direct=(!auto&&(substantive(response)||substantive(currentText(mapStatus))||substantive(currentText(info))))||substantive(apolloStatus);
 let tier=direct||priorDirect?'tier1':route(response)||route(currentText(info))||baselineCategory==='referral_pipeline'?'tier2':'none';
 // A reference to warm history never converts an absence/receipt notification
 // into a new human reply. Retained prior relationships are labelled as such.
 if(auto&&!priorDirect&&!route(response)&&!route(currentText(info))&&baselineCategory!=='referral_pipeline')tier='none';
 let category=isNegative?'closed_or_excluded':isDeferred?'deferred_nurture':isHeld||baselineCategory==='routing_or_verification_hold'?'routing_or_verification_hold':tier==='tier1'?(baselineCategory==='active_joint'?'active_joint':baselineCategory==='warm_outcome_check'?'warm_outcome_check':'active_direct'):tier==='tier2'?'referral_pipeline':'routing_or_verification_hold';
 const reason=tier==='tier1'?(auto?'Existing direct relationship retained; latest automatic message is not new interest.':'Direct conversation evidence in source; this does not establish funding or a sale.'):tier==='tier2'?(auto?'Specific route in an automatic message; human authorship and buying interest are unverified.':'Referral / redirect evidence; recipient interest is not established.'):'No qualifying human reply or specific referral verified.';
 return {engagementTier:tier,engagementReason:reason,category};
}

export function projectContactMap(input,manager,managerModifiedAt,engagementAudit){
 if(input?.schemaVersion!==1||input.spreadsheetId!==CONTACT_SHEET||!Array.isArray(input.main)||!Array.isArray(input.map)||!Array.isArray(input.apollo)||input.main.length>800||input.map.length>800||input.apollo.length>800)throw Error('Contact source shape or bounded coverage invalid.');
 required(input.mainHeaders,['Company Name','Status','Status info','Contact Email','UEN','Latest response / issue','Next email action']);
 required(input.mapHeaders,['Company Name','Suggested Contact Route','Map Status / Caveat']);
 required(input.apolloHeaders,['Review status','Company / brand (supplied)','Contact name','Email(s)','Next action']);
 const year=Number(input.checkedAt.slice(0,4)),old=projectManagerOpportunities(manager,managerModifiedAt).records;
 const ms=input.main.map(r=>({...r,c:cells(input.mainHeaders,r.values)})),maps=input.map.map(r=>({...r,c:cells(input.mapHeaders,r.values)})),as=input.apollo.map(r=>({...r,c:cells(input.apolloHeaders,r.values)}));
 const usedOld=new Set(),usedMap=new Set(),records=[];let includedSourceRows=0;
 const byName=new Map();for(const r of maps){const key=normalize(r.c['Company Name']);byName.set(key,[...(byName.get(key)||[]),r]);}
 const simpleName=name=>normalize(String(name).replace(/\b(?:Pte\.?|Ltd\.?|Limited)\b/gi,''));
 const baselineFor=(name,email)=>{
  const exact=old.filter(r=>normalize(r.account)===normalize(name));if(exact.length===1)return exact[0];
  const legal=old.filter(r=>simpleName(r.account)===simpleName(name));if(legal.length===1)return legal[0];
  const emails=emailSet(email),matches=old.filter(r=>emailSet(r.email).some(e=>emails.includes(e)));if(matches.length===1)return matches[0];
  // A unique established short display name may resolve its longer canonical
  // name. Never resolve shared prefixes across multiple legal-entity rows.
  const aliases=old.filter(r=>simpleName(r.account).length>=5&&simpleName(name).startsWith(simpleName(r.account))&&ms.filter(m=>simpleName(m.c['Company Name']).startsWith(simpleName(r.account))).length===1);return aliases.length===1?aliases[0]:null;
 };
 const add=(name,fields,sourceKey,baseline,links,identityNote)=>{
  const id='opp_'+hash(sourceKey).slice(0,40);
  const record={id,account:clean(name,240),contact:'',email:'',stage:'Source review required',nextAction:'Review current source before contacting.',nextActionDate:null,rsvp:'',limits:'Display only. Board changes do not send, schedule or resolve source records.',lastInteraction:'',freshness:'',links:[],...fields,sourceKey,identityNote:clean(identityNote,800),legacyIds:unique([...(baseline?[baseline.id]:[]),'opp_'+hash(String(name).trim().toLowerCase()).slice(0,40),'opp_'+hash('company:'+normalize(name)).slice(0,40)]).filter(x=>x!==id).slice(0,5)};
  for(const k of ['contact','email','stage','nextAction','rsvp','limits','lastInteraction','freshness'])record[k]=clean(record[k]);
  record.links=links.filter((l,i,a)=>a.findIndex(x=>x.url===l.url)===i).slice(0,5);
  const duplicate=records.find(r=>r.sourceKey===sourceKey);
  if(duplicate){
   // Never choose one conflicting legal-entity row silently.
   if(duplicate.account!==record.account||duplicate.nextAction!==record.nextAction){duplicate.category='routing_or_verification_hold';duplicate.identityNote='Multiple source rows share this verified entity. Review their linked records; no group or recipient merge has been inferred.';duplicate.links=unique([...duplicate.links.map(x=>JSON.stringify(x)),...record.links.map(x=>JSON.stringify(x))]).slice(0,5).map(x=>JSON.parse(x));}
   return;
  }
  records.push(record);if(baseline)usedOld.add(baseline.id);
 };
 for(const r of ms){
  const c=r.c,name=c['Company Name'];if(!name)continue;
  const baseline=baselineFor(name,c['Contact Email']);
  let candidates=byName.get(normalize(name))||[];
  if(!candidates.length){const es=emailSet(c['Contact Email']);candidates=maps.filter(m=>emailSet(m.values.join('\n')).some(e=>es.includes(e)));}
  const map=candidates.length===1?candidates[0]:null,mc=map?.c||{},info=currentText(c['Status info']),status=currentText(mc['Map Status / Caveat']),response=currentText(c['Latest response / issue']);if(map)usedMap.add(map.row);
  const classified=classifyOpportunity({stage:c.Status,info,response,mapStatus:status,baselineCategory:baseline?.category});
  // A selected range may include cold neighbours. They do not enter opportunities.
  if(!baseline&&classified.engagementTier==='none'&&!['deferred_nurture','closed_or_excluded'].includes(classified.category)&&!/^Replied$/i.test(c['Email activity status'])&&!/^(?:Scheduled|Pending Referal)$/i.test(c.Status.trim()))continue;
  includedSourceRows++;
  const uen=c.UEN.replace(/\s/g,'').toUpperCase(),validUen=/^(?:\d{8}[A-Z]|[TSR]\d{2}[A-Z]{2}\d{4}[A-Z])$/.test(uen),key=validUen?'uen:'+uen:'company:'+normalize(name);
  const newestNext=nextFrom(status)||nextFrom(info),next=baseline?.category==='warm_outcome_check'?baseline.nextAction:newestNext||currentText(c['Next email action'])||currentText(mc['Suggested Contact Route'])||baseline?.nextAction||'';
  const isUndated=/\bUNDATED HOLD\b/i.test(status+'\n'+info);
  const reviewText=(status.match(/(?:INTERNAL REVIEW|Next review):[^\n]+/i)||info.match(/Next review:[^\n]+/i)||[])[0]||'',reviewDate=explicitDate(reviewText,year),dueDate=explicitDate(c['Next email action due (SGT)'],year);
  const actionDate=isUndated?null:reviewDate?(dueDate?.slice(0,10)===reviewDate.slice(0,10)?dueDate:reviewDate):dueDate||(/\b(?:review|meeting|call|prepare|visit|attend)\b/i.test(next)?explicitDate(next,year):null);
  const summary=(status||info).split('\n').filter(Boolean).slice(0,2).join(' · ');
  // Keep independently edited source fields inspectable even when a newer
  // explicit hold/decision takes precedence over an older route suggestion.
  const sourceNotes=[map&&'Contact Map route: '+clean(currentText(mc['Suggested Contact Route']),650),c['Next email action']&&'Canonical next action: '+clean(currentText(c['Next email action']),500),'Current decision: '+clean(status||info||baseline?.limits,750)].filter(Boolean).join('\n\n');
  add(name,{...classified,sourceLabel:'Contact Map',contact:c['Contact Person']||c['Named Contact']||baseline?.contact||mc['Published Person / Role']||'',email:c['Contact Email']||baseline?.email||'',stage:summary||c.Status,nextAction:next,nextActionDate:actionDate,rsvp:[c['Meeting RSVP'],currentText(c['Next RSVP action / note'])].filter(Boolean).join(' · '),lastInteraction:response||status||baseline?.lastInteraction||'',freshness:[c['Email activity verified at (SGT)']&&'Email evidence checked '+c['Email activity verified at (SGT)'],c['RSVP verified at (SGT)']&&'RSVP evidence checked '+c['RSVP verified at (SGT)'],'Sheet refresh does not re-check Gmail or Calendar.'].filter(Boolean).join(' · '),limits:sourceNotes},key,baseline,[...(map?[sheetLink(1702,map.row,'Contact Map')]:[]),sheetLink(0,r.row,'Canonical contact'),...evidenceLinks(status+'\n'+c['Email evidence'])],validUen?'Verified source UEN '+uen+'. Rows and brands do not define identity.':'Legal entity/UEN is not verified. Provisional company identity; no group merge inferred.');
 }
 for(const r of maps){
  if(usedMap.has(r.row))continue;const c=r.c,name=c['Company Name'],status=currentText(c['Map Status / Caveat']);
  const addresses=emailSet(c['Published Entry Channel']+'\n'+c['Published Person / Role']),baseline=baselineFor(name,addresses.join('; '));
  if(baseline&&usedOld.has(baseline.id)||records.some(x=>normalize(x.account)===normalize(name)))continue;
  const classified=classifyOpportunity({mapStatus:status,baselineCategory:baseline?.category});
  if(classified.engagementTier==='none'&&!baseline&&!['closed_or_excluded','deferred_nurture'].includes(classified.category)&&!/^WARM\b/i.test(status))continue;
  const next=nextFrom(status)||currentText(c['Suggested Contact Route'])||baseline?.nextAction||'';
  add(name,{...classified,sourceLabel:'Contact Map',contact:c['Published Person / Role']||baseline?.contact||'',email:addresses.join('; ')||baseline?.email||'',stage:status.split('\n').filter(Boolean).slice(0,2).join(' · '),nextAction:next,nextActionDate:/\bUNDATED HOLD\b/i.test(status)?null:explicitDate((status.match(/INTERNAL REVIEW:[^\n]+/i)||[])[0]||'',year),lastInteraction:status,limits:status,freshness:'Contact Map evidence; sheet refresh is not a fresh mailbox or Calendar check.'},'company:'+normalize(name),baseline,[sheetLink(1702,r.row,'Contact Map'),...evidenceLinks(status)],'Map-only relationship. No verified canonical legal entity/UEN match; no group merge inferred.');
 }
 for(const r of as){const c=r.c,name=c['Company / brand (supplied)'],state=c['Review status'];
  if(!/\b(?:warm|replied|accepted|referral)\b/i.test(state)||/\b(?:draft|not contacted|no reply)\b/i.test(state))continue;
  // Apollo duplicates of a canonical account are supporting routes, not new companies.
  const emails=emailSet(c['Email(s)']);if(records.some(x=>normalize(x.account)===normalize(name)||emailSet(x.email).some(e=>emails.includes(e))))continue;
  const baseline=baselineFor(name,c['Email(s)']),next=currentText(c['Next action']);
  const classification=classifyOpportunity({apolloStatus:state,info:state,response:next,baselineCategory:baseline?.category});
  if(classification.engagementTier==='none')continue;
  includedSourceRows++;
  const meetingLine=next.match(/Live Calendar:[^\n]+/i)?.[0]||(/meeting accepted/i.test(state)?next.split('\n')[0]:null);
  let meetingDate=meetingLine?explicitDate(meetingLine,year):null;const hour=meetingLine?.match(/\b([0-2]?\d):([0-5]\d)/);if(meetingDate&&meetingDate.length===10&&hour)meetingDate+=`T${hour[1].padStart(2,'0')}:${hour[2]}:00+08:00`;
  add(name,{...classification,sourceLabel:'Apollo contact list',contact:c['Contact name'],email:c['Email(s)'],stage:state,nextAction:nextFrom(next)||next,nextActionDate:meetingDate,rsvp:/accepted/i.test(state)?next.split('\n').slice(0,2).join(' '):'',limits:currentText(c['Existing account status'])+'\n'+currentText(c['Verification limit']),lastInteraction:next,freshness:clean(c['Checked on'])+' · Sheet record; no independent Calendar/Gmail refresh.'},'company:'+normalize(name),baseline,[sheetLink(378212485,r.row,'Apollo contact list'),...evidenceLinks(next)],'Supplied brand/contact identity. UEN and group relationship are unverified; not merged with other entities.');
 }
 // Preserve dated Manager context when it has no unambiguous canonical match.
 // This includes joint conversations and groups, not newly asserted Sheet facts.
 for(const r of old){if(usedOld.has(r.id))continue;records.push({...r,sourceLabel:'Manager context',sourceKey:'manager:'+r.id,engagementTier:['active_direct','active_joint','warm_outcome_check'].includes(r.category)?'tier1':r.category==='referral_pipeline'?'tier2':'none',engagementReason:'Retained dated Manager context; no unambiguous source identity match.',identityNote:'Separate conversation context. Review linked source identities; no legal-entity merger inferred.'});}
 // Native-source audit decisions, not free-text keywords, are authoritative for
 // displayed human engagement. Text rules above only select candidate context.
 if(engagementAudit){
  if(!Array.isArray(engagementAudit.decisions))throw Error('Engagement audit unavailable');
  for(const record of records){const decision=engagementAudit.decisions.find(d=>d.id===record.id&&d.sourceKey===(record.sourceKey||null));
   record.engagementTier=decision?.kind==='human_direct'?'tier1':decision?.kind==='human_referral'?'tier2':'none';
   record.engagementReason=clean(decision?.summary||'Human engagement has not been verified by the source audit.',800);
   // Keep source lifecycle intact. The board derives the visible category from
   // merged evidence, including prior decisions absent from a partial update.
  }
 }
 const revision=hash([input.sourceModifiedAt,hash(manager),records,engagementAudit||null]);
 const sourceSync={kind:'contact_map',checkedAt:input.checkedAt,lastAttemptAt:input.checkedAt,sourceModifiedAt:input.sourceModifiedAt,revision,status:'current',cadenceMinutes:45,refreshMode:'existing_agent_cycle',coverage:{...input.coverage,excludedRows:Math.max(0,input.coverage.mainRows+input.coverage.apolloRows-includedSourceRows)}};
 return validateOpportunitySnapshot({version:1,asOfDate:new Date(Date.parse(input.checkedAt)+8*3600000).toISOString().slice(0,10),artifactModifiedAt:input.checkedAt,cutoff:'Read-only Contact Map projection. Existing Outreach cycle: weekdays, 09:00–17:59 SGT, approximately every 45 minutes while the Mac can run it. Manual edits are retained; source checks do not verify new mail, execute follow-ups, or change Calendar/CRM.',sourceSync,records,...(engagementAudit?{engagementAudit}:{})});
}
