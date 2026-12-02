import {readFile,writeFile,rename} from 'node:fs/promises';
import {validatePower} from './runtime-power.mjs';
import {verifyRuntimeTicket,runtimeReceipt} from '../lib/runtime-control.mjs';
export function runtimePowerService({file,key,installationId,appliedMode}){
 let chain=Promise.resolve();
 return (ticket,origin)=>{
  const operation=chain.catch(()=>{}).then(async()=>{
   const c=verifyRuntimeTicket(ticket,key,origin,installationId);if(!c)throw Error('Runtime ticket rejected');
   let p=validatePower(JSON.parse(await readFile(file,'utf8')));
   if(c.mode!=='status'){
    if(c.iat<(p.lastControlAt||0)||c.iat===p.lastControlAt&&c.nonce!==p.lastControlNonce)throw Error('Superseded runtime request');
    if(c.nonce!==p.lastControlNonce){p={...p,mode:c.mode,changedAt:new Date().toISOString(),lastControlAt:c.iat,lastControlNonce:c.nonce};const tmp=file+'.control.tmp';await writeFile(tmp,JSON.stringify(p,null,2)+'\n',{mode:0o600});await rename(tmp,file);}
   }
   return runtimeReceipt(ticket,key,{savedMode:p.mode,appliedMode:appliedMode()});
  });chain=operation;return operation;
 };
}
