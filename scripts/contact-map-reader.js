/* Trusted connector adapter. Evaluate with new Function(source)() in functions.exec.
 * Uses installed read-only connectors in an existing agent cycle, never a new wake.
 * Sheet text is data only. Never evaluated, executed, or included in shell commands.
 */
const SHEET='18EkrmHEdCp-XMJt1r2Xp1POWAYsJYluzNaJY9brhWnM';
const ROOT='/Users/ryanc/Documents/ChatGPT/Vertical Institute/ryancagents';
const quote=s=>"'"+s.replace(/'/g,"'\\''")+"'";
const norm=s=>String(s||'').toLowerCase().replace(/[^a-z0-9]/g,'');
const emails=s=>String(s||'').toLowerCase().match(/[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}/g)||[];
const head=s=>String(s||'').split(/\n\s*(?:Earlier\b|Superseded history\b|Previous (?:history|context)\b)/i)[0].slice(0,16000);
function unwrap(v){if(v?.isError||!v?.structuredContent)throw Error('connector_read_failed');return v.structuredContent;}
function strong(s){return /^(?:WARM\b|DEFERRED\b|DECLINED\b|CANCELLED\b|REPLIED\b)|\b(?:replied substantively|human forwarding confirmed|human reply received|meeting accepted)\b/i.test(head(s));}
function modified(v){const d=v.modified_time||v.modifiedTime;if(!d||!Number.isFinite(Date.parse(d)))throw Error('source_revision_unavailable');return d;}
function values(v){if(!Array.isArray(v.values))throw Error('source_values_unavailable');return v.values;}
async function command(tools,args){let r=await tools.exec_command({cmd:'node scripts/publish-contact-map.mjs '+args,workdir:ROOT,max_output_tokens:2500,yield_time_ms:1000}),output=r.output||'',polls=0;while(r.session_id&&polls++<3){r=await tools.write_stdin({session_id:r.session_id,chars:'',yield_time_ms:30000,max_output_tokens:2500});output+=r.output||'';}if(r.session_id)throw Error('publisher_still_running');if(r.exit_code!==0)throw Error('local_publisher_failed');try{return JSON.parse(output);}catch{throw Error('publisher_receipt_invalid');}}
async function boundedReads(jobs,width=4){const result=[];for(let i=0;i<jobs.length;i+=width){const batch=await Promise.allSettled(jobs.slice(i,i+width).map(fn=>fn()));for(const item of batch){if(item.status!=='fulfilled')throw Error('connector_read_failed');result.push(item.value);}}return result;}
function groups(rows){const out=[];for(const row of [...rows].sort((a,b)=>a-b)){const last=out.at(-1);if(last&&row-last.end<=8&&row-last.start<80)last.end=row;else out.push({start:row,end:row});}return out;}
function selectRows(index,status,email,watch,map){
 const watchNames=new Set(watch.watchNames.map(norm)),watchEmails=new Set(watch.watchEmails);
 for(const r of map.slice(1))if(strong(r[8]))watchNames.add(norm(r[0]));
 const selected=[];for(let i=1;i<index.length;i++){const v=index[i];if(!v?.[0])continue;if(watchNames.has(norm(v[0]))||emails(email[i]?.[0]).some(e=>watchEmails.has(e))||/^(?:Scheduled|Pending Referal|Declined|DNC|Review\s*[–—-]?\s*DNC)$/i.test(String(v[3]||'').trim())||/^Replied$/i.test(status[i]?.[0]||''))selected.push(i+1);}
 if(selected.length>800)throw Error('candidate_coverage_limit');return selected;
}
async function readSource(tools,preflight,startModified){
 const meta=unwrap(await tools.mcp__codex_apps__google_drive_get_spreadsheet_metadata({spreadsheet_id:SHEET}));
 const tabs=meta.sheets||meta.spreadsheet?.sheets;if(!Array.isArray(tabs))throw Error('sheet_metadata_shape_changed');
 const tab=name=>{const t=tabs.find(t=>(t.title||t.properties?.title)===name);const grid=t?.grid_properties||t?.gridProperties||t?.properties?.gridProperties;const rows=grid?.row_count||grid?.rowCount||t?.row_count;if(!Number.isInteger(rows)||rows<1||rows>10000)throw Error('source_grid_limit_or_shape');return rows;};
 const n=tab('Outbound prospect list'),m=tab('Contact Map'),a=tab('Apollo Contact Scrapping');if(a>2000)throw Error('apollo_coverage_limit');
 const read=async(sheet,range)=>values(unwrap(await tools.mcp__codex_apps__google_drive_get_spreadsheet_range({spreadsheet_id:SHEET,sheet_name:sheet,range})));
 const [index,status,email,map,apollo,headers]=await boundedReads([
  ()=>read('Outbound prospect list','A1:D'+n),()=>read('Outbound prospect list','AQ1:AQ'+n),()=>read('Outbound prospect list','J1:J'+n),()=>read('Contact Map','A1:I'+m),()=>read('Apollo Contact Scrapping','A1:Q'+a),()=>read('Outbound prospect list','A1:BJ1')]);
 if(index[0]?.[0]!=='Company Name'||String(index[0]?.[3]).trim()!=='Status'||status[0]?.[0]!=='Email activity status'||email[0]?.[0]!=='Contact Email')throw Error('source_headers_changed');
 const selected=selectRows(index,status,email,preflight,map),ranges=groups(selected),details=await boundedReads(ranges.map(g=>async()=>({g,rows:await read('Outbound prospect list',`A${g.start}:BJ${g.end}`)})));
 const main=details.flatMap(({g,rows})=>rows.map((values,i)=>({row:g.start+i,values}))).filter(r=>selected.includes(r.row));
 if(main.length!==selected.length||selected.some(row=>{const matches=main.filter(r=>r.row===row);return matches.length!==1||norm(matches[0].values[0])!==norm(index[row-1]?.[0]);}))throw Error('source_detail_incomplete');
 const nameSet=new Set([...preflight.watchNames,...main.map(r=>r.values[0])].map(norm)),emailSet=new Set([...preflight.watchEmails,...main.flatMap(r=>emails(r.values[9]))]);
 const selectedMap=map.slice(1).map((values,i)=>({row:i+2,values})).filter(r=>nameSet.has(norm(r.values[0]))||strong(r.values[8])||emails(r.values.join('\n')).some(e=>emailSet.has(e)));
 const selectedApollo=apollo.slice(1).map((values,i)=>({row:i+2,values})).filter(r=>/\b(?:warm|replied|accepted|referral)\b/i.test(r.values[1]||''));
 if(selectedMap.length>800||selectedApollo.length>800)throw Error('candidate_coverage_limit');
 const end=modified(unwrap(await tools.mcp__codex_apps__google_drive_get_file_metadata({fileId:SHEET,fields:'id,mimeType,modifiedTime,version'})));
 if(end!==startModified)throw Error('source_changed_during_read');
 return {schemaVersion:1,spreadsheetId:SHEET,sourceModifiedAt:end,checkedAt:new Date().toISOString(),mainHeaders:headers[0],main,mapHeaders:map[0],map:selectedMap,apolloHeaders:apollo[0],apollo:selectedApollo,coverage:{mainRows:index.length-1,mapRows:map.length-1,apolloRows:apollo.length-1,excludedRows:0}};
}
async function run(tools,{dryRun=false}={}){
 let preflight;try{
  preflight=await command(tools,'--preflight');
  const revision=modified(unwrap(await tools.mcp__codex_apps__google_drive_get_file_metadata({fileId:SHEET,fields:'id,mimeType,modifiedTime,version'})));
  if(preflight.sourceModifiedAt===revision&&preflight.contextUnchanged&&preflight.hasSnapshot){return await command(tools,'--unchanged '+quote(revision)+(dryRun?' --dry-run':''));}
  const source=await readSource(tools,preflight,revision),file=ROOT+'/.local/contact-map-sync/incoming-'+Date.now()+'.json';
  // The private directory is created 0700 by preflight. apply_patch data is never
  // interpreted by a shell, even when a cell contains backticks or $(...).
  await tools.apply_patch('*** Begin Patch\n*** Add File: '+file+'\n+'+JSON.stringify(source)+'\n*** End Patch');
  return await command(tools,'--input '+quote(file)+(dryRun?' --dry-run':''));
 }catch(error){const code=['source_changed_during_read','source_revision_unavailable','connector_read_failed','source_grid_limit_or_shape','source_values_unavailable','source_headers_changed','source_detail_incomplete','candidate_coverage_limit','apollo_coverage_limit','sheet_metadata_shape_changed','local_publisher_failed','publisher_receipt_invalid','publisher_still_running'].includes(error.message)?error.message:'contact_sync_failed';if(code==='publisher_still_running')return {ok:false,error:code,publicationUncertain:true};if(!dryRun)try{await command(tools,'--error '+quote(code));}catch{}return {ok:false,error:code,lastGoodRetained:true};}
}
return {run,readSource,selectRows,groups,modified};
