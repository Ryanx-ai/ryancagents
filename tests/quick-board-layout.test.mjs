import test from 'node:test';
import assert from 'node:assert/strict';
import {boardHeightBounds,clampBoardHeight,savedBoardHeight} from '../lib/quick-board-layout.mjs';

test('desktop keeps its original compact height and can grow above the dock',()=>{
 const bounds=boardHeightBounds(1440,900);
 assert.equal(bounds.min,238);assert.equal(bounds.max,702);assert.equal(bounds.compact,false);
 assert.equal(clampBoardHeight(null,bounds),238);
 assert.equal(clampBoardHeight(10000,bounds),702);
 assert.equal(clampBoardHeight(1,bounds),238);
});
test('phone retains its previous expanded minimum and fits the bottom controls',()=>{
 const bounds=boardHeightBounds(390,844);
 assert.equal(bounds.min,340);assert.equal(bounds.max,534);assert.equal(bounds.compact,true);
 assert.equal(bounds.top+bounds.max,694);
});
test('rotation clamps saved height without erasing the saved preference',()=>{
 const saved=600,bounds=boardHeightBounds(844,390);
 assert.equal(clampBoardHeight(saved,bounds),220);
 assert.equal(clampBoardHeight(saved,boardHeightBounds(1440,900)),600);
});
test('very short windows never invert resize bounds',()=>{
 for(const width of [320,600,1100,1440])for(const height of [320,390,500,650,740,900,1440]){
  const b=boardHeightBounds(width,height);assert.ok(b.min<=b.max);assert.ok(b.min>=80);
  assert.equal(clampBoardHeight(Infinity,b),b.min);
 }
});
test('invalid stored heights use the default rather than breaking layout',()=>{
 for(const value of [null,'','nope','Infinity','0','-500','20000'])assert.equal(savedBoardHeight(value),null);
 assert.equal(savedBoardHeight('450'),450);
});
