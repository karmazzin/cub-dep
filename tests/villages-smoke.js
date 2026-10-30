const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { performance } = require('perf_hooks');
const root = path.resolve(__dirname, '..');
const context = { window: { CubDep: {} }, console, performance };
vm.createContext(context);
for (const file of ['src/world/blocks.js', 'src/3d/constants3d.js', 'src/3d/world3d.js', 'src/3d/villages3d.js', 'src/3d/generation3d.js']) {
  if (!fs.existsSync(path.join(root, file))) continue;
  let code = fs.readFileSync(path.join(root, file), 'utf8');
  if (file.endsWith('generation3d.js')) code = code.replace(/\}\)\(\);\s*$/, 'Game.villageTest = { decorateColumn3D, worldSeed };\n})();');
  vm.runInContext(code, context, { filename: file });
}
const Game = context.window.CubDep;
const B = Game.blocks.BLOCK;
const state = { world: Game.world3d.createWorld3D(2048, 128, 2048), worldMeta: { seed: 'village-test', mode: 'creative' }, player: { x: 1024, y: 80, z: 1024 }, ui: {} };
const villages = Game.generation3d.getVillages3D(state);
assert(villages.length > 1, 'ordinary seed should plan connected villages');
for (const village of villages) assert(village.residents.length <= 10, 'no village may exceed ten residents');
assert(Game.villages3d, 'village structures must have a working generator');
for (const [profession, templates] of Object.entries(Game.villages3d.HOUSE_TEMPLATES)) {
  assert.equal(templates.length, 10, `${profession} needs ten house variants`);
  assert.equal(new Set(templates.map(t => JSON.stringify([t.w, t.d, t.roof, t.porch, t.windows]))).size, 10, 'variants must differ structurally');
}
const fixture = { id: 'fixture', x: 320, z: 320, radius: 76, color: '#4f9f5f', residents: villages[0].residents.map(r => ({ ...r })), professions: villages[0].professions };
Game.villages3d.planVillage(1, fixture, () => 15);
assert.equal(fixture.homes.length, fixture.residents.length);
assert.equal(new Set(fixture.homes.map(h => h.ownerId)).size, fixture.residents.length, 'each resident owns a separate home');
assert(fixture.homes.every(h => h.variantIndex >= 0 && h.variantIndex < 10));
const owners = new Map(fixture.homes.map(h => [h.ownerId, h.id]));
assert(fixture.residents.every(r => owners.get(r.id) === r.homeId));
assert(fixture.storage, 'village keeps a separate shared storehouse');
function loadFlat(cx, cy, cz) {
  const blocks = new Uint16Array(4096);
  if (cy === 0) blocks.fill(B.DIRT);
  Game.world3d.installGeneratedChunk3D(state, cx, cy, cz, blocks, new Uint8Array(4096).fill(255));
}
for (let cz = 16; cz <= 23; cz++) for (let cx = 16; cx <= 23; cx++) for (let cy = 0; cy < 2; cy++) loadFlat(cx, cy, cz);
const home = fixture.homes[0];
const hx = fixture.x + home.x + 1;
const hz = fixture.z + home.z + 1;
assert(Game.villages3d.decorateCell(state, fixture, hx, hz));
assert.equal(Game.world3d.getBlock3D(state, hx, 15, hz), B.PLANK, 'house floor must be generated');
assert.notEqual(Game.world3d.getBlock3D(state, hx, 20, hz), B.AIR, 'house roof must enter loaded air chunks');
assert(Game.villages3d.decorateCell(state, fixture, 320, 320));
assert.equal(Game.world3d.getBlock3D(state, 320, 15, 320), B.PATH, 'central square is mandatory');
assert(Game.villages3d.decorateCell(state, fixture, 270, 330));
assert.equal(Game.world3d.getBlock3D(state, 270, 16, 330), B.WOOD, 'fence must exist');
assert(Game.villages3d.decorateCell(state, fixture, 270, 320));
assert.equal(Game.world3d.getBlock3D(state, 270, 16, 320), B.AIR, 'gate passage stays open');
assert.equal(Game.world3d.getBlock3D(state, 270, 19, 320), B.WOOD, 'gate has an overhead beam');
assert.equal(state.world.modifiedChunks.size, 0, 'seed structures do not modify chunks');
Game.world3d.setBlock3D(state, hx, 15, hz, B.STONE);
assert(Game.villages3d.decorateCell(state, fixture, hx, hz));
assert.equal(Game.world3d.getBlock3D(state, hx, 15, hz), B.STONE, 'player edits survive decorating');
const px = fixture.x + fixture.homes[1].x;
const pz = fixture.z + fixture.homes[1].z;
state.player.x = px + 0.5; state.player.z = pz + 0.5; state.player.y = 16;
assert.equal(Game.villages3d.decorateCell(state, fixture, px, pz), false, 'near-player writes must be retried');
state.player.x = 1024; state.player.z = 1024;
assert(Game.villages3d.decorateCell(state, fixture, px, pz));
const far = fixture.homes[2];
const fx = fixture.x + far.x, fz = fixture.z + far.z;
Game.world3d.removeChunk3D(state, Math.floor(fx / 16), 1, Math.floor(fz / 16), { clearModified: true });
assert.equal(Game.villages3d.decorateCell(state, fixture, fx, fz), false, 'missing roof chunk must not count as complete');
loadFlat(Math.floor(fx / 16), 1, Math.floor(fz / 16));
assert(Game.villages3d.decorateCell(state, fixture, fx, fz), 'retry succeeds after chunk arrives');
// Graded branch paths must stay joined to the flat square on sloping ground.
const sloped = { id: 'slope', x: 320, z: 320, residents: Array.from({ length: 10 }, (_, i) => ({ id: `s${i}`, profession: 'builder' })) };
Game.villages3d.planVillage(3, sloped, (x, z) => 15 + Math.floor(Math.abs(z - 320) / 4));
for (const h of sloped.homes) {
  const startZ = h.doorZ + (h.door === 'south' ? 1 : -1);
  let lastY = h.y;
  for (let z = startZ; z !== 0; z -= Math.sign(startZ)) {
    const c = Game.villages3d.getCell(sloped, sloped.x + h.doorX, sloped.z + z);
    const y = c.kind === 'roof' ? c.walkY : c.y;
    assert(Math.abs(y - lastY) <= 1, 'house paths must remain graded at porch and plaza boundaries');
    lastY = y;
  }
}
const perimeter = [];
for (let x = -50; x < 50; x++) perimeter.push([x, -50]);
for (let z = -50; z < 50; z++) perimeter.push([50, z]);
for (let x = 50; x > -50; x--) perimeter.push([x, 50]);
for (let z = 50; z > -50; z--) perimeter.push([-50, z]);
const fenceFixture = { id: 'fence-slope', x: 320, z: 320, residents: [] };
Game.villages3d.planVillage(3, fenceFixture, (x, z) => x === 325 ? 23 : 15);
for (let i = 0; i < perimeter.length; i++) {
  const a = perimeter[i], b = perimeter[(i + 1) % perimeter.length];
  const ca = Game.villages3d.getCell(fenceFixture, 320 + a[0], 320 + a[1]);
  const cb = Game.villages3d.getCell(fenceFixture, 320 + b[0], 320 + b[1]);
  if (ca.kind === 'fence' && cb.kind === 'fence') assert(Math.abs(ca.y - cb.y) <= 1, 'fence must remain connected on steep perimeter');
}
console.log('village ownership, templates, square, fence, gates and chunk writes passed');
