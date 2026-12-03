import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {classifyOpportunity} from '../lib/contact-map-opportunities.mjs';

const reader=()=>readFile(new URL('../scripts/contact-map-reader.js',import.meta.url),'utf8').then(source=>new Function(source)());
const modifiedAt='2026-12-03T02:00:00.000Z';
const structured=structuredContent=>({structuredContent});
const row=(name,status='Sent',email='')=>{const r=Array(62).fill('');r[0]=name;r[3]=status;r[9]=email;return r;};
const mainHeaders=row('Company Name','Status','Contact Email');mainHeaders[4]='Status info';mainHeaders[10]='UEN';mainHeaders[42]='Email activity status';mainHeaders[43]='Latest response / issue';mainHeaders[44]='Next email action';
const mapHeaders=['Company Name','Suggested Contact Route','','','','','','','Map Status / Caveat'];
const apolloHeaders=Array(17).fill('');apolloHeaders[0]='Company / brand (supplied)';apolloHeaders[1]='Review status';apolloHeaders[2]='Contact name';apolloHeaders[3]='Email(s)';apolloHeaders[4]='Next action';

function fakeTools(options={}){
 const main=[mainHeaders,row('Cold A'),row('Warm Company','Scheduled','private@example.test'),row('Watched Co'),row('Cold B'),row('Redirected','Pending Referal')];
 const map=[mapHeaders,['Warm Company','','','','','','','','WARM — human reply received'],['Cold A','','','','','','','','Sent only']];
 const apollo=[apolloHeaders,['Apollo Warm','Meeting accepted','Sample Person','sample@example.test','Review meeting'],['Apollo Cold','Not contacted','','','']];
 if(options.cellText)main[2][4]=options.cellText;
 const preflight={sourceModifiedAt:null,contextUnchanged:true,hasSnapshot:false,watchNames:['Watched Co'],watchEmails:[],...options.preflight};
 const calls=[],patches=[],commands=[];let metadataReads=0,inFlight=0,maxInFlight=0,sessionPolls=0;
 const previous={records:[{id:'kept',account:'Prior good snapshot'}]};
 const tools={
  exec_command:async args=>{
   calls.push({kind:'command',cmd:args.cmd});commands.push(args.cmd);
   if(options.pendingInput&&args.cmd.includes('--input'))return {session_id:101,output:'{"ok":'};
   if(options.commandError?.(args.cmd))return {exit_code:1,output:'Secret: never expose a credential fragment'};
   const payload=args.cmd.includes('--preflight')?preflight:args.cmd.includes('--unchanged')?{ok:true,unchanged:true,rangeReads:0}:args.cmd.includes('--error')?{ok:true,healthOnly:true}:{ok:true,records:3};
   return {exit_code:0,output:JSON.stringify(payload)};
  },
  write_stdin:async args=>{calls.push({kind:'poll',args});sessionPolls++;return options.neverFinishes||sessionPolls===1?{session_id:101,output:''}:{exit_code:0,output:'true,"records":3}'};},
  apply_patch:async patch=>{calls.push({kind:'patch'});patches.push(patch);return {};},
  mcp__codex_apps__google_drive_get_file_metadata:async args=>{
   calls.push({kind:'metadata',args});metadataReads++;
   if(options.metadataError)throw Error('Do not reveal secret-account@example.test or bearer-secret');
   return structured({id:args.fileId,mimeType:'application/vnd.google-apps.spreadsheet',modifiedTime:options.torn&&metadataReads>1?'2026-12-03T02:01:00.000Z':modifiedAt,version:metadataReads>1&&options.torn?'2':'1'});
  },
  mcp__codex_apps__google_drive_get_spreadsheet_metadata:async args=>{
   calls.push({kind:'sheetMetadata',args});
   if(options.badMetadata)return structured({sheets:[{title:'Outbound prospect list'}]});
   // Exact standard Sheets shape: rowCount is nested under properties.gridProperties.
   return structured({sheets:[['Outbound prospect list',main.length],['Contact Map',map.length],['Apollo Contact Scrapping',apollo.length]].map(([title,rowCount],sheetId)=>({properties:{title,sheetId,gridProperties:{rowCount,columnCount:62}}}))});
  },
  mcp__codex_apps__google_drive_get_spreadsheet_range:async args=>{
   calls.push({kind:'range',args});inFlight++;maxInFlight=Math.max(maxInFlight,inFlight);await Promise.resolve();inFlight--;
   if(options.rangeError)return {isError:true,structuredContent:{error:'sensitive raw source detail'}};
   const table=args.sheet_name==='Outbound prospect list'?main:args.sheet_name==='Contact Map'?map:apollo;
   const match=/^([A-Z]+)(\d+):([A-Z]+)(\d+)$/.exec(args.range);assert.ok(match,'Every read has a bounded A1 range');
   const col=s=>[...s].reduce((v,c)=>v*26+c.charCodeAt(0)-64,0)-1;
   const result=table.slice(Number(match[2])-1,Number(match[4])).map(r=>r.slice(col(match[1]),col(match[3])+1));
   if(options.missingSelected&&args.sheet_name==='Outbound prospect list'&&Number(match[2])>1)return structured({values:[]});
   if(options.mismatchedSelected&&args.sheet_name==='Outbound prospect list'&&Number(match[2])>1)result[0][0]='Different identity';
   return structured({range:args.range,values:result});
  },
 };
 return {tools,calls,commands,patches,previous,main,map,apollo,maxInFlight:()=>maxInFlight};
}
function inputFromPatch(patch){const line=patch.split('\n').find(l=>l.startsWith('+{'));assert.ok(line);return JSON.parse(line.slice(1));}

test('unchanged source metadata skips all Sheets reads and only refreshes health',async()=>{
 const api=await reader(),fake=fakeTools({preflight:{sourceModifiedAt:modifiedAt,contextUnchanged:true,hasSnapshot:true}});
 assert.deepEqual(await api.run(fake.tools),{ok:true,unchanged:true,rangeReads:0});
 assert.equal(fake.calls.filter(c=>c.kind==='metadata').length,1);assert.equal(fake.calls.filter(c=>['range','sheetMetadata','patch'].includes(c.kind)).length,0);
 assert.equal(fake.commands.length,2);assert.match(fake.commands[1],/--unchanged/);assert.doesNotMatch(fake.commands.join('\n'),/--input|--error/);
});

test('changed source reads bounded grids and selected rows, checks ending metadata, then publishes once',async()=>{
 const api=await reader(),fake=fakeTools();assert.deepEqual(await api.run(fake.tools),{ok:true,records:3});
 const ranges=fake.calls.filter(c=>c.kind==='range');assert.equal(ranges.length,7);assert.ok(fake.maxInFlight()<=4);
 assert.deepEqual(ranges.slice(0,6).map(c=>c.args.range),['A1:D6','AQ1:AQ6','J1:J6','A1:I3','A1:Q3','A1:BJ1']);assert.equal(ranges[6].args.range,'A3:BJ6');
 assert.equal(fake.calls.filter(c=>c.kind==='metadata').length,2);const lastMetadata=fake.calls.findLastIndex(c=>c.kind==='metadata');assert.ok(lastMetadata>fake.calls.findLastIndex(c=>c.kind==='range'));assert.ok(lastMetadata<fake.calls.findIndex(c=>c.kind==='patch'));
 assert.equal(fake.patches.length,1);const input=inputFromPatch(fake.patches[0]);assert.deepEqual(input.main.map(r=>r.row),[3,4,6]);assert.deepEqual(input.main.map(r=>r.values[0]),['Warm Company','Watched Co','Redirected']);
 assert.equal(input.map.length,1);assert.equal(input.apollo.length,1);assert.equal(input.sourceModifiedAt,modifiedAt);assert.deepEqual(input.coverage,{mainRows:5,mapRows:2,apolloRows:2,excludedRows:0});assert.equal(fake.commands.filter(c=>c.includes('--input')).length,1);
});

test('row reordering selects by current names, emails and status, not old physical row positions',async()=>{
 const api=await reader(),watch={watchNames:['Watched'],watchEmails:['route@example.test']},map=[mapHeaders,['Warm','','','','','','','','WARM — human reply received']];
 const rows=[row('Cold'),row('Watched'),row('Email match','Sent','route@example.test'),row('Warm'),row('Replied'),row('Redirected','Pending Referal')];
 const selected=order=>{const data=[mainHeaders,...order],status=data.map(r=>[r[0]==='Replied'?'Replied':'']),email=data.map(r=>[r[9]]);return api.selectRows(data.map(r=>r.slice(0,4)),status,email,watch,map).map(i=>data[i-1][0]).sort();};
 const expected=['Email match','Redirected','Replied','Warm','Watched'];assert.deepEqual(selected(rows),expected);assert.deepEqual(selected([...rows].reverse()),expected);
 for(const g of api.groups([100,3,20,4,5,70,71,72,73,74,75,76,77,78,79,80,81]))assert.ok(g.end-g.start<80);
});

test('a source changed during its read never publishes a partial snapshot or discards last good data',async()=>{
 const api=await reader(),fake=fakeTools({torn:true}),before=structuredClone(fake.previous),result=await api.run(fake.tools);
 assert.deepEqual(result,{ok:false,error:'source_changed_during_read',lastGoodRetained:true});assert.deepEqual(fake.previous,before);assert.equal(fake.patches.length,0);assert.equal(fake.commands.filter(c=>c.includes('--input')).length,0);assert.equal(fake.commands.filter(c=>c.includes('--error')).length,1);
});

test('missing selected detail rows fail closed instead of publishing a smaller current snapshot',async()=>{
 const api=await reader();for(const options of [{missingSelected:true},{mismatchedSelected:true}]){const fake=fakeTools(options),result=await api.run(fake.tools);
  assert.equal(result.ok,false);assert.equal(result.lastGoodRetained,true);assert.equal(fake.patches.length,0);assert.equal(fake.commands.filter(c=>c.includes('--input')).length,0);
 }
});

test('a running publisher is awaited without starting a competing error publication',async()=>{
 const api=await reader(),fake=fakeTools({pendingInput:true}),result=await api.run(fake.tools);assert.deepEqual(result,{ok:true,records:3});assert.equal(fake.calls.filter(c=>c.kind==='poll').length,2);assert.equal(fake.commands.filter(c=>c.includes('--error')).length,0);
 const pending=fakeTools({pendingInput:true,neverFinishes:true}),unknown=await api.run(pending.tools);assert.deepEqual(unknown,{ok:false,error:'publisher_still_running',publicationUncertain:true});assert.equal(pending.calls.filter(c=>c.kind==='poll').length,3);assert.equal(pending.commands.filter(c=>c.includes('--error')).length,0);
});

test('tool errors and unexpected metadata fail closed without exposing source or credentials',async()=>{
 const api=await reader();for(const options of [{metadataError:true},{rangeError:true},{badMetadata:true},{commandError:cmd=>cmd.includes('--preflight')}]){
  const fake=fakeTools(options),result=await api.run(fake.tools);assert.equal(result.ok,false);assert.equal(result.lastGoodRetained,true);assert.equal(fake.patches.length,0);assert.equal(fake.commands.filter(c=>c.includes('--input')).length,0);assert.doesNotMatch(JSON.stringify(result),/secret|bearer|sensitive|@/i);
 }
});

test('cell content remains private JSON data and is never inserted into a command or receipt',async()=>{
 const injected="Private contact private-person@example.test $(touch /tmp/do-not-run) `id` 'quote'\n*** End Patch\n*** Add File: /tmp/do-not-create";
 const api=await reader(),fake=fakeTools({cellText:injected}),result=await api.run(fake.tools);
 assert.equal(result.ok,true);assert.equal(inputFromPatch(fake.patches[0]).main[0].values[4],injected);assert.doesNotMatch(fake.commands.join('\n'),/private-person|touch|`id`|do-not-create/);assert.doesNotMatch(JSON.stringify(result),/private-person|private@example|touch|do-not-create/);
 assert.match(fake.patches[0],/\/\.local\/contact-map-sync\/incoming-\d+\.json/);
});

test('dry-run failures do not publish either records or error health',async()=>{
 const api=await reader(),fake=fakeTools({torn:true});assert.equal((await api.run(fake.tools,{dryRun:true})).ok,false);assert.equal(fake.commands.length,1);assert.match(fake.commands[0],/--preflight/);assert.equal(fake.patches.length,0);
});

test('engagement requires real conversation or a specific handoff; exclusions apply across latest source fields',()=>{
 for(const input of [{stage:'Sent',response:'No reply yet. Phone call planned.'},{stage:'Sent',mapStatus:'WARM lead candidate',response:'Initial proposal sent. No human reply.'},{stage:'Sent',response:'Automatic reply: please contact us if you need assistance.'}]){
  const result=classifyOpportunity(input);assert.equal(result.engagementTier,'none');assert.notEqual(result.category,'active_direct');assert.notEqual(result.category,'referral_pipeline');
 }
 const negative=classifyOpportunity({baselineCategory:'active_direct',stage:'Replied',mapStatus:'Next: no longer wish to be contacted.'});assert.equal(negative.category,'closed_or_excluded');
});
