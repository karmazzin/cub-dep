const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { performance } = require('perf_hooks');
const root = path.resolve(__dirname, '..');
const context = { window: { CubDep: {} }, console, performance };
vm.createContext(context);
for (const file of ['src/world/blocks.js', 'src/3d/constants3d.js', 'src/3d/world3d.js', 'src/3d/villages3d.js', 'src/3d/villageRoads3d.js', 'src/3d/generation3d.js']) {
  let code = fs.readFileSync(path.join(root, file), 'utf8');
  if (file.endsWith('generation3d.js')) code = code.replace(/\}\)\(\);\s*$/, 'Game.testVillageStream = { decorateColumn3D, worldSeed, decorationChunkRange };\n})();');
  vm.runInContext(code, context, { filename: file });
}
const G = context.window.CubDep, B = G.blocks.BLOCK;
const state = { world: G.world3d.createWorld3D(2048, 128, 2048), worldMeta: { seed: 'village-test', mode: 'creative' }, player: { x: 1024, y: 100, z: 1024 }, ui: {} };
const seed = G.testVillageStream.worldSeed(state);
const villages = G.generation3d.getVillages3D(state);
const v = villages[0], h = v.homes[0];
const x = v.x + h.x + 1, z = v.z + h.z + 1, cx = Math.floor(x / 16), cz = Math.floor(z / 16);
const counts = { x: 128, y: 8, z: 128 };
const range = G.testVillageStream.decorationChunkRange(state, seed, cx, cz, counts);
for (let cy = range.minCy; cy <= range.maxCy; cy++) G.generation3d.generateChunk3D(state, cx, cy, cz);
G.generation3d.getVillageRoadLinks3D(state, Infinity);
G.testVillageStream.decorateColumn3D(state, seed, cx, cz);
assert.equal(G.world3d.getBlock3D(state, x, h.y, z), B.PLANK, 'real streaming must generate a home floor without a full vertical column');
assert.equal(G.world3d.getBlock3D(state, x, h.y + 1, z), B.AIR);
let roof = false;
for (let y = h.y + 4; y <= h.y + 7; y++) roof ||= G.world3d.getBlock3D(state, x, y, z) === h.roofBlock;
assert(roof, 'real streaming must generate the roof');
assert(state.world.generatedChunks.size < 8, 'village should not need every vertical chunk');
assert.equal(state.world.modifiedChunks.size, 0);
G.generation3d.getVillageRoadLinks3D(state);
while (state.world.villageRoadJob) G.generation3d.getVillageRoadLinks3D(state);
const roads = G.generation3d.getVillageRoadLinks3D(state);
assert.equal(roads.length, villages.length, 'MST and one additional edge should connect all four villages');
for (const road of roads) {
  assert(road.points.length > 0 && !road.planned);
  for (let i = 1; i < road.points.length; i++) assert(Math.abs(road.points[i].y - road.points[i - 1].y) <= 1);
}
// A village's protection radius extends beyond the fence; roads in that
// outer ring must still meet the gate instead of disappearing for 23 blocks.
const gateRoad = roads.find(r => r.from === v.id || r.to === v.id);
const outside = gateRoad.points.find(p => Math.abs(p.x - v.x) >= 55 && Math.abs(p.x - v.x) < 70 && Math.abs(p.z - v.z) < 10);
assert(outside, 'fixture must include road within outer village radius');
const rcx = Math.floor(outside.x / 16), rcz = Math.floor(outside.z / 16);
const roadRange = G.testVillageStream.decorationChunkRange(state, seed, rcx, rcz, counts);
for (let cy = roadRange.minCy; cy <= roadRange.maxCy; cy++) G.generation3d.generateChunk3D(state, rcx, cy, rcz);
G.testVillageStream.decorateColumn3D(state, seed, rcx, rcz);
assert.equal(G.world3d.getBlock3D(state, outside.x, outside.y, outside.z), B.PATH, 'road must connect through the outer village radius');
// Loading the next column must not rewrite saved player work in this one.
const ck = `${cx},${Math.floor(h.y / 16)},${cz}`;
G.world3d.setBlock3D(state, x, h.y, z, B.STONE);
state.world.savedChunks.add(ck);
state.world.decoratedColumns.delete(`${cx},${cz}`);
G.testVillageStream.decorateColumn3D(state, seed, cx, cz);
assert.equal(G.world3d.getBlock3D(state, x, h.y, z), B.STONE);
console.log('real surface-only village streaming, road planning and saved snapshots passed');
