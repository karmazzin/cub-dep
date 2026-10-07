const assert = require('assert');
const fs = require('fs');
const vm = require('vm');
const { performance } = require('perf_hooks');
const ctx = { window: { CubDep: {} }, console, performance };
vm.createContext(ctx);
for (const file of ['src/world/blocks.js', 'src/3d/constants3d.js', 'src/3d/world3d.js', 'src/3d/underground3d.js', 'src/3d/generation3d.js']) {
  let code = fs.readFileSync(file, 'utf8');
  if (file.endsWith('generation3d.js')) code = code.replace(/\}\)\(\);\s*$/, 'Game.undergroundTest = { terrainBlockAt, worldSeed };\n})();');
  vm.runInContext(code, ctx, { filename: file });
}
const G = ctx.window.CubDep, U = G.underground3d, B = G.blocks.BLOCK;
const world = { w: 2048, h: 128, d: 2048, dimension: 'underground', worldMeta: { portalLinks: [] } };
const seed = 4738;
const biomes = new Set();
for (let z = 64; z < 2000; z += 64) for (let x = 64; x < 2000; x += 64) biomes.add(U.biomeAt(seed, x, z));
assert.equal(biomes.size, 5);
const structures = U.getStructures(seed, world);
assert(structures.some(s => s.type === 'giant_gates'));
assert(structures.some(s => s.type === 'ancient_hall'));
assert.notEqual(JSON.stringify(structures), JSON.stringify(U.getStructures(seed + 1, world)));
const at = (s, x, y, z) => U.blockAt(seed, s.x + x, s.y + y, s.z + z, world, B);
for (const s of structures) {
  assert.equal(at(s, 0, 1, 0), B.AIR, 'central passage / arena stays open');
  assert.notEqual(at(s, 0, 0, 0), B.AIR, 'walkable central floor');
  if (s.type === 'giant_gates') {
    assert.notEqual(at(s, 0, 44, 0), B.AIR, 'raised hands join above passage');
    assert.notEqual(at(s, 13, 34, 0), B.AIR, 'human head');
    assert.equal(at(s, 13, 10, 0), B.AIR, 'separate human legs');
  } else {
    assert.equal(at(s, 0, 2, 30), B.AIR, 'entrance arch is traversable');
    assert.notEqual(at(s, 35, 12, 0), B.AIR, 'seating tiers');
  }
}
let response;
const worker = { self: { postMessage: m => { response = m; } }, console };
vm.createContext(worker);
worker.importScripts = file => vm.runInContext(fs.readFileSync('src/3d/' + file, 'utf8'), worker);
vm.runInContext(fs.readFileSync('src/3d/chunkWorker3d.js', 'utf8'), worker);
const gate = structures.find(s => s.type === 'giant_gates');
world.worldMeta.portalLinks = [{ id: 'test', underground: { x: gate.x, y: gate.y + 4, z: gate.z, axis: 'x' } }];
const chunks = [[gate.x >> 4, 1, gate.z >> 4], [gate.x >> 4, 3, gate.z >> 4], [15, 1, 15], [50, 0, 50]];
const snapshots = [];
const start = performance.now();
for (const [cx, cy, cz] of chunks) {
  worker.self.onmessage({ data: { type: 'generate', id: 1, seed, world, blockIds: B, cx, cy, cz } });
  snapshots.push(Array.from(response.blocks));
  for (let y = 0; y < 16; y++) for (let z = 0; z < 16; z++) for (let x = 0; x < 16; x++) {
    assert.equal(response.blocks[x + 16 * (z + 16 * y)], G.undergroundTest.terrainBlockAt(seed, cx * 16 + x, cy * 16 + y, cz * 16 + z, world));
  }
}
for (let i = chunks.length - 1; i >= 0; i--) {
  const [cx, cy, cz] = chunks[i];
  worker.self.onmessage({ data: { type: 'generate', id: 1, seed, world, blockIds: B, cx, cy, cz } });
  assert.deepEqual(Array.from(response.blocks), snapshots[i], 'chunk ordering must not change content');
}
assert(performance.now() - start < 5000, 'bounded chunk generation cost');
assert.equal(G.undergroundTest.terrainBlockAt(seed, gate.x, gate.y + 1, gate.z, world), B.ACTIVE_STRANGE_PORTAL);
assert.equal(U.blockAt(seed, 0, 40, 10, world, B), B.BEDROCK);
const state = { world: G.world3d.createWorld3D(128, 128, 128), worldMeta: { seed: 'underground-edit', currentDimension: 'underground' }, ui: {} };
state.world.dimension = 'underground';
state.world.worldMeta = state.worldMeta;
assert(G.generation3d.generateChunk3D(state, 2, 2, 2));
assert(G.world3d.setBlock3D(state, 35, 35, 35, B.PLANK));
assert(!G.generation3d.generateChunk3D(state, 2, 2, 2));
assert.equal(G.world3d.getBlock3D(state, 35, 35, 35), B.PLANK, 'modified chunk is preserved');
const materials = new Map([...biomes].map(b => [b, new Set()]));
for (let z = 64; z < 2000; z += 48) for (let x = 64; x < 2000; x += 48) {
  const set = materials.get(U.biomeAt(seed, x, z));
  for (let y = 1; y < 106; y++) {
    const block = U.blockAt(seed, x, y, z, world, B);
    assert(Number.isInteger(block), 'every sampler result is a valid block ID');
    set.add(block);
  }
}
assert(materials.get('lush_caves').has(B.MOSS));
assert(materials.get('lush_caves').has(B.SMALL_GLOW_MUSHROOM));
assert(materials.get('lush_caves').has(B.GLOW_BERRIES));
assert(materials.get('lush_caves').has(B.SMALL_WHITE_MUSHROOM));
assert(materials.get('lush_caves').has(B.WATER));
assert(materials.get('quiet_lakes').has(B.WATER));
assert(materials.get('ash_depths').has(B.LAVA));
assert(materials.get('ruined_cities').has(B.PILLAR));
const forbiddenCityBlocks = new Set([B.MOSS, B.WOOD, B.PLANK, B.SPRUCE_WOOD, B.GREAT_TREE_WOOD, B.SEQUOIA_WOOD, B.SEQUOIA_PLANK]);
for (const block of materials.get('ruined_cities')) assert(!forbiddenCityBlocks.has(block), 'ruined cities contain stone only, without moss or wood');
let cityMonumentColumns = 0;
for (const s of structures) for (let dz = -s.radius; dz <= s.radius; dz += 3) for (let dx = -s.radius; dx <= s.radius; dx += 3) {
  const x = s.x + dx, z = s.z + dz;
  if (U.biomeAt(seed, x, z) !== 'ruined_cities') continue;
  cityMonumentColumns++;
  for (let y = s.y; y <= s.y + s.height; y++) assert(!forbiddenCityBlocks.has(U.blockAt(seed, x, y, z, world, B)), 'monuments inside ruined cities also exclude moss and wood');
}

assert(cityMonumentColumns > 0, 'city monument material checks must cover actual columns');
let stoneMonumentColumns = 0;
for (const s of structures) {
  for (let dx=-s.radius;dx<=s.radius;dx+=4) for (let dz=-s.radius;dz<=s.radius;dz+=4) {
    stoneMonumentColumns++;
    for(let y=s.y-2;y<=s.y+s.height;y++) assert(!forbiddenCityBlocks.has(U.blockAt(seed,s.x+dx,y,s.z+dz,world,B)), 'all new monuments must exclude moss and wood in every biome');
  }
}
assert(stoneMonumentColumns>0);

let ashColumns = 0, lavaColumns = 0, maximumLavaDepth = 0;
for (let z = 24; z < 2024; z += 12) for (let x = 24; x < 2024; x += 12) {
  if (U.biomeAt(seed, x, z) !== 'ash_depths') continue;
  ashColumns++;
  let depth = 0;
  for (let y = 1; y <= 24; y++) if (U.blockAt(seed, x, y, z, world, B) === B.LAVA) depth++;
  if (depth) lavaColumns++;
  maximumLavaDepth = Math.max(maximumLavaDepth, depth);
}
assert(lavaColumns > 0, 'ash depths retain scattered lava pools');
assert(lavaColumns / ashColumns < 0.1, 'at least 90% of ash columns remain dry');
assert(maximumLavaDepth <= 2, 'lava pools are shallow local depressions');
console.log('underground generation smoke passed: ash lava coverage ' + (lavaColumns / ashColumns * 100).toFixed(1) + '%');
