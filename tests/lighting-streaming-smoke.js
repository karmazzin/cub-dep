const assert=require('assert');
const fs=require('fs');
const vm=require('vm');
const ctx={window:{CubDep:{}},console};
vm.createContext(ctx);
for(const f of ['world/blocks','3d/lighting3d'])vm.runInContext(fs.readFileSync(`src/${f}.js`,'utf8'),ctx);
const G=ctx.window.CubDep,L=G.lighting3d,B=G.blocks.BLOCK;
const missing=65535;
function solve(roof=false, underground=false, complete=false){
 const w=12,h=32,d=12,blocks=new Uint16Array(w*h*d);
 for(let y=0;y<h;y++)for(let z=0;z<d;z++)for(let x=0;x<w;x++){
  blocks[x+w*(z+d*y)]=y<=4?B.STONE:(roof&&y===8)?B.STONE:(y>=16&&!complete)?missing:B.AIR;
 }
 const task=L.createField({w,h,d,blocks,underground,blockIds:B});let result;
 do{result=task.next();}while(!result.done);
 return result.value;
}
const partial=solve();
assert.equal(L.sampleField(partial,6,5,6).sky,1,'unloaded upper chunk must not cast a fictitious roof onto loaded surface');
assert.equal(L.sampleField(solve(false,false,true),6,5,6).sky,1,'loading empty upper chunks must not change surface daylight');
assert.equal(L.sampleField(solve(true),6,5,6).sky,0,'real stone roof must continue to block daylight');
assert.equal(L.sampleField(solve(false,true),6,5,6).sky,0,'underground stays dark even with incomplete columns');
assert.equal(L.sampleField(partial,6,20,6).known,false,'missing voxels must remain distinguishable from solid blocks');
assert(L.sampleField(partial,6,20,6).opaque>0.5,'local lights must not trace through unknown voxels');
console.log('streaming daylight: missing sky, real roofs, underground and unknown-cell distinction passed');
