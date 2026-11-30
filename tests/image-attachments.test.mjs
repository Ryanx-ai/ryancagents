import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import sharp from 'sharp';
import {IMAGE_ATTACHMENT_LIMITS,attachmentIdentity,attachmentPath,validateMessageAttachments,reserveImageAttachment,finishImageAttachment,removeStagedImageAttachment,pruneImageAttachments} from '../lib/image-attachments.mjs';
import {inspectImageBytes,verifyImageBytes,readBoundedImage} from '../lib/image-validation.mjs';
import {newOfficeState,queueOfficeMessage,pruneOfficeHistory,atomicOfficeUpdate} from '../lib/office-store.mjs';
import {completionKey} from '../lib/completions.mjs';
import {commandInput} from '../lib/game-state.mjs';

const messageId='20261130-aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',id='bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb';
const png=await sharp({create:{width:2,height:3,channels:3,background:'#123456'}}).png().toBuffer();
const descriptor=await inspectImageBytes(png,'image/png',messageId,id);
const message=(extra={})=>({id:messageId,agentId:'designer',prompt:'Inspect the reference.',createdAt:new Date().toISOString(),status:'pending',attachments:[descriptor],...extra});
function registered(state=newOfficeState()){reserveImageAttachment(state,descriptor);finishImageAttachment(state,descriptor);return state;}

test('real image validation decodes supported still formats and rejects MIME lies, malformed bytes and oversize',async()=>{
 assert.equal(descriptor.width,2);assert.equal(descriptor.height,3);assert.equal(descriptor.sha256,createHash('sha256').update(png).digest('hex'));
 for(const [format,mime] of [['jpeg','image/jpeg'],['webp','image/webp']]){const bytes=await sharp(png)[format]().toBuffer();assert.equal((await inspectImageBytes(bytes,mime,messageId,id)).contentType,mime);}
 for(const [bytes,mime] of [[png,'image/jpeg'],[Buffer.from('<svg onload="alert(1)"/>'),'image/svg+xml'],[png.subarray(0,30),'image/png'],[Buffer.alloc(IMAGE_ATTACHMENT_LIMITS.bytes+1),'image/png']])await assert.rejects(inspectImageBytes(bytes,mime,messageId,id));
 const huge=Buffer.from(png);huge.writeUInt32BE(50000,16);await assert.rejects(inspectImageBytes(huge,'image/png',messageId,id));
 const chunk=Buffer.alloc(20);chunk.writeUInt32BE(8);chunk.write('acTL',4);const animated=Buffer.concat([png.subarray(0,33),chunk,png.subarray(33)]);
 await assert.rejects(inspectImageBytes(animated,'image/png',messageId,id),error=>error.code==='ATTACHMENT_ANIMATION');
});

test('descriptors reject arbitrary paths/URLs, cross-message references, duplicate IDs and non-Designer agents',()=>{
 assert.match(attachmentPath(descriptor),/^office\/images\/v1\/20261130-/);
 for(const value of [{...descriptor,url:'https://example.test/private'}, {...descriptor,id:'../../secret'}, {...descriptor,sha256:'x'}, {...descriptor,width:20000}])assert.throws(()=>validateMessageAttachments([value],messageId,'designer'));
 assert.throws(()=>validateMessageAttachments([descriptor],messageId.replace('20261130','20261129'),'designer'));
 assert.throws(()=>validateMessageAttachments([descriptor,descriptor],messageId,'designer'));
 assert.throws(()=>validateMessageAttachments([descriptor],messageId,'manager'));
 assert.equal(commandInput(message()).attachments[0].sha256,descriptor.sha256);
 assert.throws(()=>verifyImageBytes(Buffer.from(png).fill(0,30),descriptor),error=>error.code==='ATTACHMENT_INTEGRITY');
});

test('upload reservation is idempotent but unfinished or altered files cannot queue',()=>{
 const state=newOfficeState();assert.equal(reserveImageAttachment(state,descriptor).value.ready,false);
 assert.equal(reserveImageAttachment(state,descriptor).changed,false);
 assert.throws(()=>queueOfficeMessage(state,message()),error=>error.code==='ATTACHMENT_UNAVAILABLE');
 assert.throws(()=>reserveImageAttachment(state,{...descriptor,sha256:'c'.repeat(64)}),error=>error.code==='ATTACHMENT_CONFLICT');
 finishImageAttachment(state,descriptor);assert.equal(queueOfficeMessage(state,message()).value.created,true);
 assert.equal(queueOfficeMessage(state,message()).value.created,false);
 assert.throws(()=>queueOfficeMessage(state,message({attachments:[]})),error=>error.code==='MESSAGE_ID_CONFLICT');
 assert.throws(()=>removeStagedImageAttachment(state,messageId,id),error=>error.code==='ATTACHMENT_SENT');
});

test('concurrent removal and enqueue cannot create a queued message referencing a deleted image',async()=>{
 let state=registered(),version=0;
 const adapter={read:async()=>({value:structuredClone(state),etag:String(version)}),write:async(value,etag)=>{if(etag!==String(version))throw Object.assign(Error(),{conflict:true});state=structuredClone(value);version++;},isConflict:error=>error.conflict===true};
 const results=await Promise.allSettled([atomicOfficeUpdate(adapter,s=>removeStagedImageAttachment(s,messageId,id),{sleep:async()=>{}}),atomicOfficeUpdate(adapter,s=>queueOfficeMessage(s,message()),{sleep:async()=>{}})]);
 assert.equal(results.filter(item=>item.status==='fulfilled').length,1);
 if(state.messages.length)assert.ok(state.imageAttachments[attachmentIdentity(messageId,id)].ready);else assert.ok(state.imageAttachmentDeletes[attachmentIdentity(messageId,id)]);
});

test('staged uploads expire into a durable deletion outbox; unreviewed/inflight attachments remain',()=>{
 const now=Date.now(),state=newOfficeState();reserveImageAttachment(state,descriptor,now-2*86400000);finishImageAttachment(state,descriptor);
 assert.equal(pruneImageAttachments(state,new Set(),now),true);assert.ok(state.imageAttachmentDeletes[attachmentIdentity(messageId,id)]);assert.equal(Object.keys(state.imageAttachments).length,0);
 assert.throws(()=>reserveImageAttachment(state,descriptor),error=>error.code==='ATTACHMENT_EXPIRED');
 const pending=registered();queueOfficeMessage(pending,message());pending.imageAttachments[attachmentIdentity(messageId,id)].createdAt=new Date(now-100*86400000).toISOString();
 assert.equal(pruneImageAttachments(pending,new Set(),now),false);assert.ok(pending.imageAttachments[attachmentIdentity(messageId,id)]);
});

test('removal during upload defers physical deletion beyond request lifetime and rejects late finalization',()=>{
 const state=newOfficeState(),now=Date.now();reserveImageAttachment(state,descriptor,now);removeStagedImageAttachment(state,messageId,id,now);
 const record=state.imageAttachmentDeletes[attachmentIdentity(messageId,id)];assert.equal(Date.parse(record.deleteAfter),now+300000);
 assert.throws(()=>finishImageAttachment(state,descriptor),error=>error.code==='ATTACHMENT_EXPIRED');
});

test('removed IDs remain retired after one cleanup completes, blocking stale concurrent deletions of reused paths',()=>{
 const state=registered(),now=Date.now(),key=attachmentIdentity(messageId,id);removeStagedImageAttachment(state,messageId,id,now);
 const slowCleanup=structuredClone(state.imageAttachmentDeletes[key]);delete state.imageAttachmentDeletes[key];
 assert.equal(slowCleanup.attachment.sha256,descriptor.sha256);
 assert.throws(()=>reserveImageAttachment(state,descriptor,now+1000),error=>error.code==='ATTACHMENT_EXPIRED');
 assert.ok(state.imageAttachmentRemoved[key]);pruneImageAttachments(state,new Set(),now+86400001);assert.equal(state.imageAttachmentRemoved[key],undefined,'bounded tombstones outlive the upload-valid day');
});

test('an uploaded but unselected image still expires after another image on that message is sent',()=>{
 const now=Date.now(),state=registered(),unused={...descriptor,id:'cccccccc-cccc-cccc-cccc-cccccccccccc'};
 reserveImageAttachment(state,unused,now-2*86400000);finishImageAttachment(state,unused);queueOfficeMessage(state,message());
 assert.equal(pruneImageAttachments(state,new Set(),now),true);assert.ok(state.imageAttachmentDeletes[attachmentIdentity(messageId,unused.id)]);assert.ok(state.imageAttachments[attachmentIdentity(messageId,id)]);
});

test('reviewed archive image expiry follows paired task retention and global Recent20 protection',()=>{
 const now=Date.now(),old=new Date(now-40*86400000).toISOString(),key=completionKey('designer',old),state=registered();
 queueOfficeMessage(state,message({createdAt:old,status:'replied',reply:'Reviewed output',repliedAt:old,completionAt:old}));state.completions=[{id:key,agentId:'designer',at:old,title:'Finished',result:'Reviewed output',kind:'completed'}];state.completed[key]=true;
 pruneOfficeHistory(state,now);assert.ok(state.imageAttachments[attachmentIdentity(messageId,id)],'Recent20 is retained');
 for(let index=0;index<21;index++){const at=new Date(now-10000+index).toISOString();state.completions.push({id:completionKey('manager',at),agentId:'manager',at,title:'New output',result:'New output',kind:'completed'});}
 pruneOfficeHistory(state,now);assert.equal(state.messages.length,0);assert.ok(state.imageAttachmentDeletes[attachmentIdentity(messageId,id)]);assert.equal(state.expired[key],true);
});

test('bounded stream reader rejects dishonest lengths and chunked oversize without retaining the full body',async()=>{
 await assert.rejects(readBoundedImage(new ReadableStream(),String(IMAGE_ATTACHMENT_LIMITS.bytes+1)),error=>error.status===413);
 let cancelled=false;const stream=new ReadableStream({pull(controller){controller.enqueue(new Uint8Array(IMAGE_ATTACHMENT_LIMITS.bytes+1));},cancel(){cancelled=true;}});
 await assert.rejects(readBoundedImage(stream,null),error=>error.status===413);assert.equal(cancelled,true);
 const body=new ReadableStream({start(controller){controller.enqueue(png);controller.close();}});assert.deepEqual(await readBoundedImage(body,png.length),png);
});
