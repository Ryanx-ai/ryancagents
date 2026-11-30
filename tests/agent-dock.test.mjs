import test from 'node:test';
import assert from 'node:assert/strict';
import {AGENT_DOCK_KEY,defaultAgentDock,parseAgentDock,readAgentDock,saveAgentDock,moveDockAgent,dockPointerIntent,createDockClickGuard} from '../lib/agent-dock.mjs';
const ids=['scheduler','outreach','contacts','manager','designer','proposal','jenn'];
function storage(value=null){let raw=value;return {writes:0,fail:false,getItem(key){assert.equal(key,AGENT_DOCK_KEY);return raw;},setItem(key,value){assert.equal(key,AGENT_DOCK_KEY);if(this.fail)throw Error('Quota');raw=value;this.writes++;},replace(value){raw=value;}};}
test('mount is read-only and saved order plus collapsed mode survive a fresh read',()=>{
 const local=storage();assert.deepEqual(readAgentDock(ids,local).preferences,defaultAgentDock(ids));assert.equal(local.writes,0);
 saveAgentDock({type:'move',id:'manager',beforeId:'scheduler'},ids,local);
 saveAgentDock({type:'collapse',collapsed:true},ids,local);
 const restored=readAgentDock(ids,local).preferences;
 assert.deepEqual(restored.order,['manager','scheduler','outreach','contacts','designer','proposal','jenn']);assert.equal(restored.collapsed,true);assert.equal(local.writes,2);
 saveAgentDock({type:'collapse',collapsed:true},ids,local);assert.equal(local.writes,2,'No-op changes do not rewrite storage');
});
test('new agents append and retired agents disappear without resetting the existing order or writing on read',()=>{
 const local=storage(JSON.stringify({version:1,order:['designer','retired-agent','manager','scheduler'],collapsed:true}));
 const result=readAgentDock(ids,local);
 assert.equal(result.error,null);assert.deepEqual(result.preferences.order,['designer','manager','scheduler','outreach','contacts','proposal','jenn']);assert.equal(result.preferences.collapsed,true);assert.equal(local.writes,0);
});
test('moving earlier, later and to the end keeps every shortcut exactly once',()=>{
 assert.deepEqual(moveDockAgent(ids,'manager','scheduler'),['manager','scheduler','outreach','contacts','designer','proposal','jenn']);
 assert.deepEqual(moveDockAgent(ids,'scheduler','designer'),['outreach','contacts','manager','scheduler','designer','proposal','jenn']);
 assert.deepEqual(moveDockAgent(ids,'manager',null),['scheduler','outreach','contacts','designer','proposal','jenn','manager']);
 assert.deepEqual(moveDockAgent(ids,'manager','manager'),ids);
 assert.throws(()=>moveDockAgent(ids,'unknown',null));assert.throws(()=>moveDockAgent(ids,'manager','unknown'));
});
test('a narrow save preserves the latest other-tab order or collapsed preference',()=>{
 const local=storage(JSON.stringify({...defaultAgentDock(ids),collapsed:true}));
 const moved=saveAgentDock({type:'move',id:'proposal',beforeId:'scheduler'},ids,local);assert.equal(moved.collapsed,true);
 local.replace(JSON.stringify({...moved,order:moveDockAgent(moved.order,'jenn','proposal')}));
 const collapsed=saveAgentDock({type:'collapse',collapsed:false},ids,local);assert.deepEqual(collapsed.order.slice(0,2),['jenn','proposal']);assert.equal(local.writes,2);
});
test('corrupt, unsupported and unsafe stored data cannot be overwritten by preferences actions',()=>{
 const base=defaultAgentDock(ids);
 for(const raw of ['{',JSON.stringify({...base,version:2}),JSON.stringify({...base,collapsed:'yes'}),JSON.stringify({...base,token:'private'}),JSON.stringify({...base,order:['manager','manager']}),JSON.stringify({...base,order:['__proto__']}),' '.repeat(8193)]){
  const local=storage(raw);assert(readAgentDock(ids,local).error);assert.throws(()=>saveAgentDock({type:'collapse',collapsed:true},ids,local));assert.equal(local.getItem(AGENT_DOCK_KEY),raw);assert.equal(local.writes,0);
 }
 assert.throws(()=>parseAgentDock(null,['manager','manager']));
});
test('quota and unavailable storage preserve the last saved preferences',()=>{
 const raw=JSON.stringify(defaultAgentDock(ids)),local=storage(raw);local.fail=true;
 assert.throws(()=>saveAgentDock({type:'move',id:'manager',beforeId:'scheduler'},ids,local),/Previous preferences were kept/);
 assert.equal(local.getItem(AGENT_DOCK_KEY),raw);assert.equal(local.writes,0);
 const blocked={getItem(){throw Error('Denied');},setItem(){assert.fail('Do not overwrite unreadable storage');}};
 assert(readAgentDock(ids,blocked).error);assert.throws(()=>saveAgentDock({type:'collapse',collapsed:true},ids,blocked));
});
test('pointer intent separates ordinary clicks, quick touch scrolling, deliberate dragging and invalid motion',()=>{
 assert.equal(dockPointerIntent({pointerType:'mouse',elapsed:200,distance:2}),'pending');
 assert.equal(dockPointerIntent({pointerType:'mouse',elapsed:20,distance:8}),'drag');
 assert.equal(dockPointerIntent({pointerType:'touch',elapsed:100,distance:12}),'scroll');
 assert.equal(dockPointerIntent({pointerType:'touch',elapsed:279,distance:0}),'pending');
 assert.equal(dockPointerIntent({pointerType:'touch',elapsed:280,distance:0}),'drag');
 assert.equal(dockPointerIntent({pointerType:'touch',elapsed:NaN,distance:20}),'pending');
});
test('drop and swipe clicks cannot select an agent; the next deliberate pointer or keyboard click can',()=>{
 const guard=createDockClickGuard();
 guard.pointerDown();assert.equal(guard.shouldOpen(1),true,'An ordinary click selects');
 guard.pointerDown();guard.suppress();assert.equal(guard.shouldOpen(1),false,'Pointerup after dragging must not select');
 guard.pointerDown();assert.equal(guard.shouldOpen(1),true,'The next click selects normally');
 guard.pointerDown();guard.suppress();guard.pointerDown();assert.equal(guard.shouldOpen(1),true,'A browser that omits the drag click must not poison the next gesture');
 guard.suppress();assert.equal(guard.shouldOpen(0),true,'Keyboard activation is never swallowed by a preceding drag');
});
