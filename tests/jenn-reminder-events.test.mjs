import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {stripTypeScriptTypes} from 'node:module';

const moduleURL=source=>`data:text/javascript;base64,${Buffer.from(source).toString('base64')}`;
// Keep the production event handlers and their closure; omit the JSX/card
// rendering so React may defer each draft updater until after the DOM changes.
const original=await readFile(new URL('../components/JennReminders.tsx',import.meta.url),'utf8');
let source=original.slice(0,original.indexOf(' function card('))+' return {changePrompt,changeDate,changeTime,completeTime,dateValue,timeValue};\n}';
source=stripTypeScriptTypes(source)
 .replace(/import \{[^\n]+\} from 'react';/,"const useId=()=> 'fixture',useMemo=fn=>fn(),useState=value=>[value,()=>{}];")
 .replace(/import \{[^\n]+\} from 'lucide-react';/,'')
 .replace("'../lib/reminders.mjs'",JSON.stringify(new URL('../lib/reminders.mjs',import.meta.url).href))
 .replace("import styles from './JennReminders.module.css';",'');
const {default:JennReminders}=await import(moduleURL(source));

test('reminder edits snapshot input values before deferred updates, preserving the other draft fields',()=>{
 const pending=[],draft={id:'fixture-request',prompt:'Existing prompt',time:'2026-12-02T10:00'};
 const handlers=JennReminders({reminders:{reminders:[],now:0,draft,setDraft:update=>pending.push(update)}});
 const promptNode={value:'Check the sample layout'},timeNode={value:'11:35'};
 const promptEvent={currentTarget:promptNode,target:promptNode},timeEvent={currentTarget:timeNode,target:timeNode};
 handlers.changePrompt(promptEvent);handlers.changeTime(timeEvent);
 // A controlled rerender restores the old DOM value, and React releases
 // currentTarget, before a queued functional updater is evaluated.
 promptNode.value='';timeNode.value='';promptEvent.currentTarget=null;timeEvent.currentTarget=null;
 const next=pending.reduce((state,update)=>update(state),draft);
 assert.deepEqual(next,{id:'fixture-request',prompt:'Check the sample layout',time:'2026-12-02T11:35'});
 assert.match(original,/onChange=\{changePrompt\}/);assert.match(original,/onChange=\{changeTime\}/);
});

test('separate date and time inputs preserve partial edits across renders and accept numeric keyboard entry',()=>{
 let draft={id:'retained-request',prompt:'Fixture reminder',time:''};const pending=[];
 const render=()=>JennReminders({reminders:{reminders:[],now:0,draft,setDraft:update=>pending.push(update)}});
 function change(field,value){const node={value};render()[field]({currentTarget:node});node.value='';draft=pending.reduce((state,update)=>update(state),draft);pending.length=0;}
 for(const partial of ['2','20','2026','2026-','2026-1','2026-12-','2026-12-0']){
  change('changeDate',partial);assert.equal(render().dateValue,partial);assert.equal(render().completeTime,false);
 }
 change('changeDate','20261202');assert.equal(render().dateValue,'2026-12-02');
 for(const partial of ['1','11','11:','11:3']){change('changeTime',partial);assert.equal(render().timeValue,partial);assert.equal(render().dateValue,'2026-12-02');assert.equal(render().completeTime,false);}
 change('changeTime','1135');assert.equal(draft.time,'2026-12-02T11:35');assert.equal(render().completeTime,true);assert.equal(draft.id,'retained-request');
 change('changeDate','2026-02-30');assert.equal(render().completeTime,false,'impossible dates cannot be submitted');
 change('changeDate','2026-12-02');change('changeTime','24:00');assert.equal(render().completeTime,false,'24:00 is not silently moved to another day');
 change('changeTime','');assert.equal(render().timeValue,'');assert.equal(render().dateValue,'2026-12-02');
 assert.match(original,/onChange=\{changeDate\}/);assert.doesNotMatch(original,/type="datetime-local"/);
});
