import {createHmac,randomBytes,timingSafeEqual,createHash} from 'node:crypto';
const modes=['status','on','off'];
const sig=(body,key)=>createHmac('sha256',key).update('hq-runtime-v1\0'+body).digest('base64url');
function sign(value,key){const body=Buffer.from(JSON.stringify(value)).toString('base64url');return body+'.'+sig(body,key);}
function read(token,key){try{if(typeof token!=='string'||token.length>4096||!key)return null;const [body,hash,...extra]=token.split('.');if(extra.length||!hash||hash.length!==43)return null;const want=sig(body,key);if(!timingSafeEqual(Buffer.from(hash),Buffer.from(want)))return null;return JSON.parse(Buffer.from(body,'base64url'));}catch{return null;}}
export function issueRuntimeTicket(key,origin,installationId,mode,now=Date.now()){
 if(!key||!modes.includes(mode)||!installationId||!origin)throw Error('Runtime control unavailable');
 return sign({kind:'ticket',mode,origin,installationId,nonce:randomBytes(24).toString('hex'),iat:now,exp:now+60000},key);
}
export function verifyRuntimeTicket(ticket,key,origin,installationId,now=Date.now()){
 const c=read(ticket,key);return c?.kind==='ticket'&&modes.includes(c.mode)&&c.origin===origin&&c.installationId===installationId&&typeof c.nonce==='string'&&/^[a-f0-9]{48}$/.test(c.nonce)&&Number.isSafeInteger(c.iat)&&c.iat<=now+5000&&c.exp===c.iat+60000&&c.exp>now?c:null;
}
const digest=t=>createHash('sha256').update(t).digest('hex');
export function runtimeReceipt(ticket,key,result,now=Date.now()){return sign({kind:'receipt',ticket:digest(ticket),...result,checkedAt:new Date(now).toISOString()},key);}
export function verifyRuntimeReceipt(ticket,receipt,key,origin,installationId,now=Date.now()){
 if(!verifyRuntimeTicket(ticket,key,origin,installationId,now))return null;const r=read(receipt,key);
 if(r?.kind!=='receipt'||r.ticket!==digest(ticket)||!['on','off'].includes(r.savedMode)||!['on','off'].includes(r.appliedMode)||!Number.isFinite(Date.parse(r.checkedAt))||Math.abs(now-Date.parse(r.checkedAt))>65000)return null;
 return {savedMode:r.savedMode,appliedMode:r.appliedMode,checkedAt:r.checkedAt};
}
