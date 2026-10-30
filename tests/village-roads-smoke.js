const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const root = path.resolve(__dirname, '..');
let probes = 0;
const context = { window: { CubDep: {} }, console, performance: { now: () => probes / 5 } };
vm.createContext(context);
for (const file of ['src/world/blocks.js', 'src/3d/constants3d.js', 'src/3d/world3d.js', 'src/3d/villages3d.js', 'src/3d/villageRoads3d.js']) {
  if (fs.existsSync(path.join(root, file))) vm.runInContext(fs.readFileSync(path.join(root, file), 'utf8'), context);
}
const G = context.window.CubDep;
assert(G.villageRoads3d, 'real inter-village road generation is required');
function planRoads(state, links, height, biome, seed) { return G.villageRoads3d.ensureRoads3D(state, links, height, biome, seed, Infinity); }
const state = { world: G.world3d.createWorld3D(512, 128, 512), worldMeta: { seed: 'roads' }, player: { x: 500, y: 90, z: 500 } };
const links = [{ from: 'a', to: 'b', fromX: 100, fromZ: 128, toX: 400, toZ: 128 }];
const lake = (x, z) => x >= 235 && x <= 243;
const height = (x, z) => lake(x, z) ? 9 : 15;
const biome = (x, z) => lake(x, z) ? 'lake' : 'plains';
const roads = planRoads(state, links, height, biome, 1);
assert.equal(roads.length, 1);
const points = roads[0].points;
assert(points.length > 100, 'road must have physical cells across multiple chunks');
assert.equal(points[0].x, 150, 'road starts at first village gate');
assert.equal(points[points.length - 1].x, 350, 'road ends at second village gate');
assert(points.some(p => p.bridge), 'narrow water crossing receives a bridge');
for (let i = 1; i < points.length; i++) {
  assert(Math.abs(points[i].x - points[i - 1].x) + Math.abs(points[i].z - points[i - 1].z) === 1, 'route cells must join');
  assert(Math.abs(points[i].y - points[i - 1].y) <= 1, 'road cannot have dangerous height jumps');
}
for (let cz = 6; cz <= 10; cz++) for (let cx = 8; cx <= 23; cx++) for (let cy = 0; cy < 2; cy++) {
  const blocks = new Uint16Array(4096);
  if (cy === 0) blocks.fill(G.blocks.BLOCK.DIRT);
  G.world3d.installGeneratedChunk3D(state, cx, cy, cz, blocks, new Uint8Array(4096).fill(255));
}
for (const p of points) assert(G.villageRoads3d.decorateRoadCell(state, p.x, p.z));
const bridge = points.find(p => p.bridge);
assert.equal(G.world3d.getBlock3D(state, bridge.x, bridge.y, bridge.z), G.blocks.BLOCK.PLANK);
const dry = points.find(p => !p.bridge);
assert.equal(G.world3d.getBlock3D(state, dry.x, dry.y, dry.z), G.blocks.BLOCK.PATH);
assert.equal(state.world.modifiedChunks.size, 0);
G.world3d.setBlock3D(state, dry.x, dry.y, dry.z, G.blocks.BLOCK.STONE);
G.villageRoads3d.decorateRoadCell(state, dry.x, dry.z);
assert.equal(G.world3d.getBlock3D(state, dry.x, dry.y, dry.z), G.blocks.BLOCK.STONE);
const steepState = { world: G.world3d.createWorld3D(512, 128, 512), worldMeta: { seed: 'steep' } };
const steep = planRoads(steepState, [{ ...links[0], fromY: 15, toY: 15 }], (x, z) => x === 154 ? 25 : 15, () => 'plains', 2)[0];
assert.equal(steep.points[0].y, 15, 'grading must keep gate endpoint anchored');
assert.equal(steep.points[steep.points.length - 1].y, 15);
assert.equal(G.villageRoads3d.getRoadCell(steepState, 151, 128).y, 16, 'physical widened road must stay graded immediately after gate');
for (let i = 1; i < steep.points.length; i++) assert(Math.abs(steep.points[i].y - steep.points[i - 1].y) <= 1);
const slicedState = { world: G.world3d.createWorld3D(512, 128, 512), worldMeta: { seed: 'sliced' } };
const countedHeight = () => { probes++; return 15; };
G.villageRoads3d.ensureRoads3D(slicedState, links, countedHeight, () => 'plains', 1);
assert(slicedState.world.villageRoadJob, 'runtime must yield before planning the full network');
assert(probes <= 15, 'a runtime slice must bound expensive terrain probes');
while (slicedState.world.villageRoadJob) G.villageRoads3d.ensureRoads3D(slicedState, links, countedHeight, () => 'plains', 1);
assert.equal(slicedState.world.villageRoads.length, 1, 'incremental planning must eventually complete');
console.log('connected graded roads, bridges and protected chunk writes passed');
