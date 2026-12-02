import {readFile,stat} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
import {projectManagerOpportunities} from '../lib/board-opportunities.mjs';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
try{
 const args=process.argv.slice(2),at=args.indexOf('--input'),file=args[at+1];if(at<0||!file||file.startsWith('--'))throw Error('Provide --input with a Manager inventory.');
 const info=await stat(file);if(!info.isFile()||info.size>512000)throw Error('Inventory too large.');
 const snapshot=projectManagerOpportunities(JSON.parse(await readFile(file,'utf8')),info.mtime.toISOString());
 const counts=snapshot.records.reduce((out,r)=>({...out,[r.category]:(out[r.category]||0)+1}),{});
 if(args.includes('--dry-run')){console.log(JSON.stringify({valid:true,counts,bytes:Buffer.byteLength(JSON.stringify(snapshot))}));process.exit(0);}
 const config=JSON.parse(await readFile(path.join(root,'.local/bridge.json'),'utf8')),url=new URL('/api/board/opportunities',config.url);
 if(url.protocol!=='https:'||url.username||url.password)throw Error('HTTPS required.');
 const response=await fetch(url,{method:'PUT',headers:{Authorization:'Bearer '+config.bridgeKey,'Content-Type':'application/json'},body:JSON.stringify(snapshot),redirect:'error',signal:AbortSignal.timeout(15000)});
 if(!response.ok)throw Error('Publication HTTP '+response.status);const result=await response.json();if(result.ok!==true)throw Error('Missing publication receipt');console.log(JSON.stringify({...result,counts}));
}catch(e){console.error(e instanceof Error?e.message:'Publication failed');process.exitCode=1;}
