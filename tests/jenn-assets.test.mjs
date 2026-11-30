import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import sharp from 'sharp';

const manifest=JSON.parse(await readFile(new URL('../lib/jenn-atlases.json',import.meta.url)));
const counts=[6,8,8,4,5,8,6,6,6,8,8];
for(const outfit of ['dress','athleisure'])test(`Jenn ${outfit} contains all 73 registered visible frames with original transparent pixels`,async()=>{
 const atlas=manifest[outfit],file=new URL(`../public/assets/jenn-${outfit}.png`,import.meta.url);
 const {data,info}=await sharp(await readFile(file)).ensureAlpha().raw().toBuffer({resolveWithObject:true});
 assert.equal(atlas.width,info.width);assert.equal(atlas.height,info.height);
 assert.equal(info.channels,4);assert.deepEqual(atlas.rows.map(row=>row.frames.length),counts);
 assert.ok(atlas.referenceHeight>80&&atlas.referenceHeight<240);
 for(const row of atlas.rows){
  assert.equal(row.baseline,Math.max(...row.frames.map(frame=>frame.y+frame.height)));
  for(const frame of row.frames){
   assert.ok(frame.x>=0&&frame.y>=0&&frame.x+frame.width<=info.width&&frame.y+frame.height<=info.height);
   assert.ok(frame.width>30&&frame.width<info.width/8*1.25&&frame.height>80);
   let opaque=0,transparent=0;
   for(let y=frame.y;y<frame.y+frame.height;y++)for(let x=frame.x;x<frame.x+frame.width;x++){
    const alpha=data[(y*info.width+x)*4+3];if(alpha>=128)opaque++;if(alpha===0)transparent++;
   }
   assert.ok(opaque>400,'missing character pixels');assert.ok(transparent>50,'frame has no transparent gutter');
  }
 }
});
