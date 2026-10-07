const assert=require('assert'),fs=require('fs'),vm=require('vm');
const THREE=require('../vendor/three.min.js');
class Worker {terminate(){} postMessage(){}}
const ctx={window:{CubDep:{}},console,performance,Worker};vm.createContext(ctx);
for(const f of ['world/blocks','3d/constants3d','3d/world3d','3d/lighting3d'])vm.runInContext(fs.readFileSync(`src/${f}.js`,'utf8'),ctx);
const G=ctx.window.CubDep,L=G.lighting3d,B=G.blocks.BLOCK;
const state={world:G.world3d.createWorld3D(64,32,64),worldMeta:{dayTime:0},player:{x:24,y:6,z:24,hotbar:[]}};
state.world.allowChunkCreationWrites=true;state.world.suppressChunkModification=true;
for(let y=0;y<32;y++)for(let z=0;z<48;z++)for(let x=0;x<48;x++)G.world3d.setBlock3D(state,x,y,z,y===0?B.STONE:B.AIR);
// Allocate empty upper chunks as well.
for(let z=0;z<48;z+=16)for(let x=0;x<48;x+=16){G.world3d.setBlock3D(state,x,31,z,B.STONE);G.world3d.setBlock3D(state,x,31,z,B.AIR);}
state.world.suppressChunkModification=false;
let r=L.update(state,THREE);
function sample(x,y,z){return L.sampleField(r.editField,x-r.editOrigin.x,y,z-r.editOrigin.z);}
for(let z=15;z<=33;z++)for(let x=15;x<=33;x++)G.world3d.setBlock3D(state,x,8,z,B.STONE);
r=L.update(state,THREE);
assert(r.editField,'edits must have current lighting before the worker returns');
assert.equal(sample(24,7,24).sky,0,'roof blocks daylight immediately');
G.world3d.setBlock3D(state,24,8,24,B.AIR);r=L.update(state,THREE);
assert.equal(sample(24,7,24).sky,1,'mining opens daylight immediately');
assert.equal(sample(24,8,24).opaque,0,'removed voxel cannot occlude held light');
G.world3d.setBlock3D(state,24,6,24,B.TORCH);r=L.update(state,THREE);
assert(sample(25,6,24).warm>0,'placed light illuminates without worker latency');
G.world3d.setBlock3D(state,24,6,24,B.AIR);r=L.update(state,THREE);
assert.equal(sample(25,6,24).warm,0,'removed light stops immediately');
const field={w:32,h:32,d:32,data:new Uint8Array(32*32*32*4)};
r.publish(field,{x:0,z:0},0);
assert.equal(r.uniforms.cdEditReady.value,1,'stale background result must not erase newer edits');
r.publish(field,{x:0,z:0},state.world.lightRevision);
assert.equal(r.uniforms.cdEditReady.value,0,'current background result retires the temporary field');
L.reset();console.log('immediate roofs, mining, sources and stale worker handoff passed');
