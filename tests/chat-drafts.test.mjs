import test from 'node:test';
import assert from 'node:assert/strict';
import {clearSubmittedDraft,appendVoiceDraft} from '../lib/chat-drafts.mjs';

test('a send acknowledgement clears only the exact submitted draft',()=>{
 const submitted='  Review this proposal  ';
 const drafts={proposal:submitted,manager:'Summarize today'};
 assert.deepEqual(clearSubmittedDraft(drafts,'proposal',submitted),{proposal:'',manager:'Summarize today'});
 assert.equal(drafts.proposal,submitted,'input state is not mutated');
});

test('typing or replacing a draft during an in-flight send survives its late acknowledgement',async()=>{
 const submitted='Review this proposal';
 let acknowledge;
 const response=new Promise(resolve=>{acknowledge=resolve;});
 let drafts={proposal:submitted,manager:'Summarize today'};
 const pending=response.then(()=>{drafts=clearSubmittedDraft(drafts,'proposal',submitted);});
 drafts={...drafts,proposal:'Review this proposal\nAlso check the pricing'};
 acknowledge();await pending;
 assert.equal(drafts.proposal,'Review this proposal\nAlso check the pricing');
 assert.equal(drafts.manager,'Summarize today');
});


test('voice insertion uses the latest draft, preserves other agents and declines overflow without changing text',()=>{
 const drafts={designer:'Existing edit',manager:'Manager draft'};
 assert.deepEqual(appendVoiceDraft(drafts,'Voice text'),{designer:'Existing edit\nVoice text',manager:'Manager draft'});
 assert.equal(appendVoiceDraft({designer:'x'.repeat(3999)},'y'),null);
 assert.equal(appendVoiceDraft({designer:'x'.repeat(3998)},'y').designer.length,4000);
 assert.equal(appendVoiceDraft(drafts,'   '),null);
 assert.deepEqual(drafts,{designer:'Existing edit',manager:'Manager draft'});
});
