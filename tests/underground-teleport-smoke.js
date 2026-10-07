const assert=require('assert');
const fs=require('fs');
const vm=require('vm');
const ctx={window:{CubDep:{}},console};
vm.createContext(ctx);
for(const file of ['world/blocks','3d/constants3d','3d/world3d','3d/underground3d','3d/generation3d']) vm.runInContext(fs.readFileSync(`src/${file}.js`,'utf8'),ctx);
const G=ctx.window.CubDep,B=G.blocks.BLOCK;
const state={world:G.world3d.createWorld3D(64,128,64),worldMeta:{seed:'teleport',currentDimension:'underground',mode:'creative'},player:{scale:1}};
state.world.dimension='underground';state.world.worldMeta=state.worldMeta;
assert.strictEqual(typeof G.generation3d.getMapTeleportPoint3D,'function','map needs an interior destination rather than the world roof');
// Known floor and ceiling, with a modified player-built floor at y25.
for(let cz=0;cz<4;cz++)for(let cx=0;cx<4;cx++)for(let cy=0;cy<8;cy++){
 const blocks=new Uint16Array(4096);
 for(let y=0;y<16;y++)for(let z=0;z<16;z++)for(let x=0;x<16;x++) if(cy*16+y<=25 || cy*16+y>=90)blocks[x+16*(z+16*y)]=B.STONE;
 G.world3d.installGeneratedChunk3D(state,cx,cy,cz,blocks,new Uint8Array(4096));
}
let point=G.generation3d.getMapTeleportPoint3D(state,30,30);
assert.equal(point.x,30.5);assert.equal(point.z,30.5);
assert(point.y>26 && point.y<26.1,'arrival stands on actual modified floor, beneath ceiling');
assert.equal(G.world3d.getBlock3D(state,30,Math.floor(point.y),30),B.AIR);
state.world.allowChunkCreationWrites=1;
for(let y=26;y<90;y++)G.world3d.setBlock3D(state,30,y,30,B.STONE);
point=G.generation3d.getMapTeleportPoint3D(state,30,30);
assert(point && (point.x!==30.5 || point.z!==30.5),'solid pillar uses a nearby open landing');
assert(point.y<90,'never place player on the ceiling');
const unloaded={world:G.world3d.createWorld3D(2048,128,2048),worldMeta:state.worldMeta,player:{scale:1}};
unloaded.world.dimension='underground';unloaded.world.worldMeta=unloaded.worldMeta;
point=G.generation3d.getMapTeleportPoint3D(unloaded,1024,1024);
assert(point && point.y<80,'unloaded target uses deterministic underground terrain');
for(const chunk of state.world.chunks.values()) {
 for(let y=0;y<16;y++)for(let z=0;z<16;z++)for(let x=0;x<16;x++) {
  const by=chunk.cy*16+y;
  chunk.blocks[x+16*(z+16*y)]=by<=25||by>=90?B.STONE:by<=29?B.WATER:B.AIR;
 }
}
point=G.generation3d.getMapTeleportPoint3D(state,30,30);
assert(point.y>30 && point.y<30.1,'lake destination stays above the water surface');
for(const chunk of state.world.chunks.values())chunk.blocks.fill(B.STONE);
assert.equal(G.generation3d.getMapTeleportPoint3D(state,30,30),null,'fully blocked destination is rejected rather than placed on the roof');
state.worldMeta.currentDimension='overworld';state.world.dimension='overworld';
point=G.generation3d.getMapTeleportPoint3D(state,30,30);
assert.equal(point.y,G.generation3d.getSurfaceSpawnY3D(state,30,30),'surface teleport remains unchanged');
console.log('underground teleport: interior floor, loaded edits, pillar fallback, unloaded terrain and overworld passed');
