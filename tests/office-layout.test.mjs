import test from 'node:test';
import assert from 'node:assert/strict';
import {officeLayout as l,officePlaces as p} from '../lib/office-layout.mjs';
test('latest approved layout is six desks, with Manager left and two standing companions',()=>{
 assert.equal(l.desks.length,6);assert.equal(l.desks.filter(d=>!d.agent).length,0);
 assert.equal(l.desks.filter(d=>d.floor==='downstairs').length,4);
 assert.equal(l.desks.filter(d=>d.floor==='upstairs').length,2);
 assert.deepEqual(Object.keys(p).sort(),['scheduler','outreach','contacts','manager','designer','proposal','jenn','research'].sort());
 assert.ok(p.manager.home<50);assert.ok(p.designer.home>50);
 assert.equal(p.jenn.floor,'upstairs');assert.ok(p.jenn.home>p.manager.home);assert.ok(p.research.home<p.designer.home);
});
test('bounded roaming leaves room between existing sprites and keeps Manager inside suite',()=>{
 const ranges=Object.entries(p).map(([id,v])=>({id,floor:v.floor,left:v.home*11-(id==='manager'?16.5:id==='designer'?5.5:['jenn','research'].includes(id)?0:11),right:v.home*11+(id==='manager'?16.5:id==='designer'?5.5:['jenn','research'].includes(id)?0:11)}));
 for(const a of ranges)for(const b of ranges)if(a.id!==b.id&&a.floor===b.floor&&a.left<b.left)assert.ok(b.left-a.right>=128,`${a.id}/${b.id} clear sprite and nameplate lane`);
 assert.ok(ranges.find(a=>a.id==='manager').right<320);
});
test('ambient walking targets follow the new desk rather than old room anchors',async()=>{
 const {ambientStep}=await import('../lib/game-state.mjs');
 for(const [index,home] of [[3,p.manager.home],[4,p.designer.home]]){
  for(let step=0;step<16;step++){
   const next=ambientStep(index,step,home,home);
   assert.ok(Math.abs(next.x-home)<=7);
  }
 }
});
