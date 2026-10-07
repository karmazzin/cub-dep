const assert = require('assert');
const fs = require('fs');
const vm = require('vm');
const context = { window: { CubDep: {} }, console, performance };
vm.createContext(context);
for (const file of ['world/blocks', '3d/constants3d', '3d/world3d', '3d/lighting3d']) {
  const path = `src/${file}.js`;
  if (fs.existsSync(path)) vm.runInContext(fs.readFileSync(path, 'utf8'), context, { filename: path });
}
const G = context.window.CubDep;
assert(G.lighting3d, 'lighting must be available independently of optional shader effects');
const L = G.lighting3d;
for (const [seconds, phase, amount] of [[0,'day',1],[599,'day',1],[600,'sunset',1],[630,'sunset',0.5],[660,'night',0],[959,'night',0],[960,'dawn',0],[990,'dawn',0.5],[1020,'day',1]]) {
  const value = L.daylight(seconds);
  assert.strictEqual(value.phase, phase);
  assert(Math.abs(value.amount - amount) < 0.00001);
}
const meta = {};
L.advanceClock({worldMeta:meta}, 630);
assert.strictEqual(meta.dayTime, 630);
L.advanceClock({worldMeta:meta}, 500);
assert.strictEqual(meta.dayTime, 110);
assert.strictEqual(L.radiusForBlock(G.blocks.BLOCK.TORCH), 8);
assert.strictEqual(L.radiusForBlock(G.blocks.BLOCK.LANTERN), 12);
assert.strictEqual(L.tntRadius({radius:5}), 2.5);
assert.strictEqual(L.tntRadius({radius:1000000}), 500000);

// A closed stone wall must stop light, and removing it must let light through.
function solve(wall, underground = true) {
  const w=12,h=8,d=12, blocks=new Uint16Array(w*h*d);
  if(wall) for(let y=0;y<h;y++) for(let z=0;z<d;z++) blocks[6+w*(z+d*y)]=G.blocks.BLOCK.STONE;
  blocks[3+w*(5+d*3)]=G.blocks.BLOCK.TORCH;
  const task=L.createField({w,h,d,blocks,underground,blockIds:G.blocks.BLOCK});
  let steps=0, result;
  do { result=task.next(); steps++; assert(steps<10000); } while(!result.done);
  return result.value;
}
let field=solve(true);
assert(L.sampleField(field,4,3,5).warm>0,'torch illuminates neighboring air');
assert.strictEqual(L.sampleField(field,7,3,5).warm,0,'solid wall blocks light');
assert.strictEqual(L.sampleField(field,4,3,5).sky,0,'underground has no ambient daylight');
field=solve(false);
assert(L.sampleField(field,7,3,5).warm>0,'removed wall no longer retains darkness');
assert.strictEqual(L.sampleField(field,11,3,5).warm,0,'torch light ends at eight blocks');
assert(L.sampleField(field,4,3,5).warm>L.sampleField(field,7,3,5).warm,'light fades with distance');
const B=G.blocks.BLOCK;
const roof=new Uint16Array(12*8*12);
for(let x=0;x<12;x++)for(let z=0;z<12;z++)roof[x+12*(z+12*5)]=B.STONE;
let task=L.createField({w:12,h:8,d:12,blocks:roof,underground:false,blockIds:B}), result;
do { result=task.next(); }while(!result.done);
assert.strictEqual(L.sampleField(result.value,4,3,5).sky,0,'closed roof prevents sunlight');
assert.strictEqual(L.sampleField(result.value,4,6,5).sky,1,'open sky illuminates surface');
console.log('lighting smoke passed');
// Exercise the actual bundled shader template, not a hand-written imitation.
const THREE = require('../vendor/three.min.js');
const state={world:G.world3d.createWorld3D(32,16,32),worldMeta:{currentDimension:'underground',chunkRenderDistance:1},player:{x:16,y:4,z:16,selectedHotbarIndex:1,hotbar:[{id:B.STONE},{id:B.TORCH}]}};
const run=L.update(state,THREE);
assert.strictEqual(run.uniforms.cdHand.value.w,8,'selected hotbar torch emits light');
for(const kind of ['basic','lambert','phong']) {
  const material=new THREE.MeshBasicMaterial();
  L.attachMaterial(material,THREE);
  const shader={vertexShader:THREE.ShaderLib[kind].vertexShader,fragmentShader:THREE.ShaderLib[kind].fragmentShader,uniforms:{}};
  material.onBeforeCompile(shader);
  assert(shader.fragmentShader.includes('outgoingLight=diffuseColor.rgb*cdIllum;'),'bundled shader must actually consume light field');
  assert.strictEqual(shader.uniforms.cdHand,run.uniforms.cdHand);
}
const originalUniforms=run.uniforms;
L.reset();
const other=L.update({...state,world:G.world3d.createWorld3D(32,16,32),worldMeta:{currentDimension:'overworld',dayTime:660,chunkRenderDistance:1}},THREE);
assert.strictEqual(other.uniforms,originalUniforms,'compiled materials must retain live uniforms across dimension changes');
assert.strictEqual(other.uniforms.cdDay.value,0,'night has no ambient lighting');
L.reset();
console.log('bundled shader, held light and dimension reset passed');
assert.strictEqual(typeof L.boundarySources,'function','overlapping lights outside the texture must contribute');
const outside={world:G.world3d.createWorld3D(32,16,16),worldMeta:{},player:{}};
for(let cx=0;cx<2;cx++) G.world3d.installGeneratedChunk3D(outside,cx,0,0,new Uint16Array(4096),new Uint8Array(4096));
const edgeInput={w:8,h:16,d:16,blocks:new Uint16Array(8*16*16),sources:[],blockIds:B};
let edge=L.boundarySources(outside,edgeInput,{x:0,z:0},[{x:12,y:4,z:7,radius:8}]);
while(!edge.next().done){}
assert(edgeInput.sources.some(s=>s.x===7 && s.y===4 && s.z===7 && s.initialDistance===5),'source beyond crop reaches its boundary at the correct intensity');
for(let y=0;y<16;y++)for(let z=0;z<16;z++){
 const chunk=outside.world.chunks.get('0,0,0');chunk.blocks[9+16*(z+16*y)]=B.STONE;
}
edgeInput.sources=[];
edge=L.boundarySources(outside,edgeInput,{x:0,z:0},[{x:12,y:4,z:7,radius:8}]);
while(!edge.next().done){}
assert.strictEqual(edgeInput.sources.length,0,'an outside wall still blocks light entering the texture');
console.log('outside-source boundary and wall occlusion passed');
vm.runInContext(fs.readFileSync('src/3d/state3d.js','utf8'),context);
assert.strictEqual(G.state3d.createGameState3D({dayTime:990}).worldMeta.dayTime,990,'saved dawn survives state restoration');
assert.strictEqual(G.state3d.createGameState3D({}).worldMeta.dayTime,0,'old saves start during day');
const fallback=L.update(state,THREE);
let iterations=0;
while(fallback.busy) { L.update(state,THREE); assert(++iterations<1000,'fallback must finish in bounded work slices'); }
assert(fallback.field,'no-Worker mode produces a real light field');
assert.strictEqual(fallback.texture.image.data.length, fallback.texture.image.width*fallback.texture.image.height*4,'texture layout must consume exactly the transferred field');
const savedUniforms=fallback.uniforms;
state.player.hotbar[1]={id:B.STONE};
L.update(state,THREE);
assert.strictEqual(savedUniforms.cdHand.value.w,0,'changing held item removes its light immediately');
L.reset();
console.log('saved cycle, fallback texture and held-light removal passed');
