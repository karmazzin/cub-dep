const assert = require('assert');
const fs = require('fs');
const vm = require('vm');
const ctx = { window: { CubDep: {} } };
vm.createContext(ctx);
for (const file of ['src/world/blocks.js', 'src/3d/lighting3d.js']) vm.runInContext(fs.readFileSync(file, 'utf8'), ctx);
const G = ctx.window.CubDep, L = G.lighting3d, B = G.blocks.BLOCK;
function solve(placements, sources = [], width = 32) {
  const blocks = new Uint16Array(width);
  for (const [x, id] of placements) blocks[x] = id;
  const solver = L.createField({ w:width,h:1,d:1,blocks,blockIds:B,underground:true,sources });
  let result, steps = 0;
  do { result = solver.next(); assert(++steps < 10000); } while (!result.done);
  return result.value;
}
function sample(f,x,channel='warm') { return L.sampleField(f,x,0,0)[channel]; }
const lantern = solve([[2,B.LANTERN]]);
const both = solve([[2,B.LANTERN],[5,B.TORCH]]);
for(let x=0;x<32;x++) assert(sample(both,x)>=sample(lantern,x), `adding a torch must not darken lantern light at ${x}`);
for(const [id,radius,channel] of [[B.TORCH,8,'warm'],[B.LANTERN,12,'warm'],[B.ACTIVE_STRANGE_PORTAL,3,'green'],[B.GLOW_BERRIES,3,'green'],[B.GLOW_MUSHROOM_CAP,2,'green']]) {
  const field = solve([[2,id]]);
  for(let distance=0;distance<=radius+1;distance++) {
    assert.equal(Math.round(sample(field,2+distance,channel)*255), Math.round(255*Math.max(0,radius-distance)/radius), 'falloff quantized only after computing exact distance');
  }
}
const short = solve([], [{x:2,y:0,z:0,radius:2.5}]);
assert.equal(Math.round(sample(short,4)*255),51);
assert.equal(sample(short,5),0);
const huge = solve([], [{x:2,y:0,z:0,radius:500000}]);
assert(sample(huge,31)>0.99, 'large TNT radius stays uncapped in the bounded field');
const blocked = solve([[8,B.STONE]], [{x:2,y:0,z:0,radius:500000}]);
assert.equal(sample(blocked,9),0, 'large TNT still respects opaque walls');
console.log('light propagation monotonicity, exact radii, green sources and TNT passed');

const boundary = solve([], [{x:0,y:0,z:0,radius:12,initialDistance:5}]);
assert.equal(Math.round(sample(boundary,0)*255), Math.round(255*7/12));
assert.equal(sample(boundary,7), 0, 'boundary source keeps original radius cutoff');
const weighted = solve([], [{x:0,y:0,z:0,radius:12,initialDistance:9},{x:6,y:0,z:0,radius:12,initialDistance:1}]);
assert.equal(Math.round(sample(weighted,2)*255), Math.round(255*7/12), 'stronger weighted source crosses a weaker boundary seed');
const fractionalBoundary = solve([], [{x:0,y:0,z:0,radius:12,initialDistance:0.25}]);
assert.equal(Math.round(sample(fractionalBoundary,2)*255),Math.round(255*9.75/12));
// More simultaneous seeds than the initial ring capacity must grow the queue
// without losing entries or changing their light contribution.
const wideBlocks = new Uint16Array(70000).fill(B.TORCH);
const wideTask = L.createField({w:70000,h:1,d:1,blocks:wideBlocks,blockIds:B,underground:true});
let wideResult;
do { wideResult=wideTask.next(); } while(!wideResult.done);
assert.equal(sample(wideResult.value,69999),1);
assert.equal(sample(wideResult.value,65535),1);
console.log('compact queue growth and fractional boundary propagation passed');
