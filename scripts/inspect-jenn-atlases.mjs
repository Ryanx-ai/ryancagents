// Read-only pixel analysis: generated PNGs stay byte-for-byte unchanged.
// Record per-frame bounds so the browser can register native atlas pixels
// without stretching Jenn into a different character's source-cell aspect.
import sharp from 'sharp';
import {writeFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import path from 'node:path';

const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const counts=[6,8,8,4,5,8,6,6,6,8,8];
const atlases={};
async function inspect(file,rowCounts){
 const {data,info}=await sharp(path.join(root,`public/assets/${file}`)).ensureAlpha().raw().toBuffer({resolveWithObject:true});
 const {width,height}=info,seen=new Uint8Array(width*height),components=[];
 for(let p=0;p<width*height;p++){
  if(seen[p]||data[p*4+3]<128)continue;
  const queue=[p];seen[p]=1;let left=width,top=height,right=0,bottom=0;
  for(let i=0;i<queue.length;i++){
   const at=queue[i],x=at%width,y=Math.floor(at/width);
   left=Math.min(left,x);right=Math.max(right,x);top=Math.min(top,y);bottom=Math.max(bottom,y);
   for(const next of [x>0?at-1:-1,x<width-1?at+1:-1,y>0?at-width:-1,y<height-1?at+width:-1]){
    if(next>=0&&!seen[next]&&data[next*4+3]>=128){seen[next]=1;queue.push(next);}
   }
  }
  if(queue.length>400)components.push({left,top,right,bottom,area:queue.length});
 }
 const rows=rowCounts.map((count,row)=>{
  const frames=Array.from({length:count},(_,col)=>{
   const matches=components.filter(c=>Math.floor((c.left+c.right)/2/width*8)===col&&Math.floor((c.top+c.bottom)/2/height*rowCounts.length)===row).sort((a,b)=>b.area-a.area);
   if(!matches[0])throw new Error(`${file}: missing visible character at row ${row}, frame ${col}`);
   const c=matches[0],x=Math.max(0,c.left-2),y=Math.max(0,c.top-2);
   return {x,y,width:Math.min(width-1,c.right+2)-x+1,height:Math.min(height-1,c.bottom+2)-y+1};
  });
  return {baseline:Math.max(...frames.map(f=>f.y+f.height)),frames};
 });
 const heights=rows[0].frames.map(f=>f.height).sort((a,b)=>a-b);
 const atlas={width,height,referenceHeight:heights[Math.floor(heights.length/2)],rows};
 console.log(JSON.stringify({file,width,height,frames:rows.reduce((n,r)=>n+r.frames.length,0),referenceHeight:atlas.referenceHeight}));
 return atlas;
}
for(const outfit of ['dress','athleisure']){
 atlases[outfit]=await inspect(`jenn-${outfit}.png`,counts);
 // Walk-only sources preserve the accepted non-walk artwork and permit a
 // readable contact/passing gait at its own native resolution. No resampling.
 atlases[outfit].walk=await inspect(`jenn-${outfit}-walk.png`,[8,8]);
 for(const row of atlases[outfit].walk.rows){
  const heights=row.frames.map(frame=>frame.height).sort((a,b)=>a-b);
  row.referenceHeight=heights[Math.floor(heights.length/2)];
 }
}
await writeFile(path.join(root,'lib/jenn-atlases.json'),JSON.stringify(atlases)+'\n');
