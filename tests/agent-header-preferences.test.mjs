import test from 'node:test';
import assert from 'node:assert/strict';
import {agentHeaderKey,readAgentHeaderPreference,saveAgentHeaderPreference} from '../lib/agent-header-preferences.mjs';

function storage(){const values=new Map();return {values,getItem:key=>values.get(key)??null,setItem:(key,value)=>values.set(key,value)};}
test('header preferences persist independently per agent and contain only view state',()=>{
 const saved=storage();assert.equal(readAgentHeaderPreference(saved,'proposal'),false);assert.equal(saved.values.size,0);
 saveAgentHeaderPreference(saved,'proposal',true);saveAgentHeaderPreference(saved,'manager',false);
 assert.equal(readAgentHeaderPreference(saved,'proposal'),true);assert.equal(readAgentHeaderPreference(saved,'manager'),false);
 saveAgentHeaderPreference(saved,'manager',true);saveAgentHeaderPreference(saved,'proposal',false);
 assert.equal(readAgentHeaderPreference(saved,'proposal'),false);assert.equal(readAgentHeaderPreference(saved,'manager'),true);
 assert.deepEqual([...saved.values.values()],['expanded','collapsed']);
});
test('invalid saved preferences are preserved rather than overwritten',()=>{
 const saved=storage(),key=agentHeaderKey('proposal');saved.values.set(key,'future-format');
 assert.throws(()=>readAgentHeaderPreference(saved,'proposal'));assert.throws(()=>saveAgentHeaderPreference(saved,'proposal',true));
 assert.equal(saved.values.get(key),'future-format');
 for(const id of ['','../auth','proposal:secret','PROPOSAL'])assert.throws(()=>agentHeaderKey(id));
});
test('blocked storage and failed writes leave the previous saved choice intact',()=>{
 const saved=storage();saveAgentHeaderPreference(saved,'proposal',true);
 assert.throws(()=>saveAgentHeaderPreference({...saved,setItem(){throw Error('Quota');}},'proposal',false));
 assert.equal(readAgentHeaderPreference(saved,'proposal'),true);
 assert.throws(()=>readAgentHeaderPreference({getItem(){throw Error('Blocked');}},'proposal'));
});
