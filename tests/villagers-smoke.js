const assert = require('assert');
const fs = require('fs');
const vm = require('vm');
const path = require('path');
const root = path.resolve(__dirname, '..');
const context = { window: { CubDep: {} }, console };
vm.createContext(context);
for (const file of ['src/world/blocks.js', 'src/3d/constants3d.js', 'src/3d/world3d.js', 'src/3d/villages3d.js', 'src/3d/villagers3d.js']) {
  if (fs.existsSync(path.join(root, file))) vm.runInContext(fs.readFileSync(path.join(root, file), 'utf8'), context);
}
const G = context.window.CubDep;
assert(G.villagers3d, 'villages need actual resident simulation');
const B = G.blocks.BLOCK;
const state = { world: G.world3d.createWorld3D(512, 128, 512), worldMeta: { seed: 'residents', dayTime: 0 }, player: { x: 320, y: 35, z: 320 }, entities: { villagers: [] } };
const village = { id: 'fixture', x: 320, z: 320, residents: [{ id: 'a', profession: 'elder' }, { id: 'b', profession: 'guard' }], professions: ['elder', 'guard'] };
G.villages3d.planVillage(1, village, () => 15);
G.generation3d = { getVillages3D: () => [village] };
G.villagers3d.updateVillagers3D(state, 0.05);
assert.equal(state.entities.villagers.length, 0, 'do not spawn before houses exist');
for (let cz = 16; cz <= 23; cz++) for (let cx = 16; cx <= 23; cx++) for (let cy = 0; cy < 2; cy++) {
  const blocks = new Uint16Array(4096); if (cy === 0) blocks.fill(B.DIRT);
  G.world3d.installGeneratedChunk3D(state, cx, cy, cz, blocks, new Uint8Array(4096).fill(255));
}
state.player.x = 500; state.player.z = 500;
for (let z = 270; z <= 370; z++) for (let x = 268; x <= 372; x++) G.villages3d.decorateCell(state, village, x, z);
state.player.x = 320; state.player.z = 320;
for (let i = 0; i < 12; i++) G.villagers3d.updateVillagers3D(state, 0.05);
assert.equal(state.entities.villagers.length, 2, 'loaded houses spawn their owners');
G.villagers3d.updateVillagers3D(state, 0.05);
assert.equal(state.entities.villagers.length, 2, 'updating must not duplicate residents');
const r = state.entities.villagers[0];
const start = { x: r.x, z: r.z };
for (let i = 0; i < 300; i++) G.villagers3d.updateVillagers3D(state, 0.05);
assert(Math.hypot(r.x - start.x, r.z - start.z) > 1, 'residents should walk by day');
let visitedWork = false;
for (let i = 0; i < 2400; i++) {
  G.villagers3d.updateVillagers3D(state, 0.05);
  visitedWork ||= !!r.working;
}
assert(visitedWork, 'resident must visit a profession work point');
// A player-built obstruction must stop a resident before the doorway.
const home = village.homes[0];
const door = { x: village.x + home.doorX + 0.5, y: home.y + 1, z: village.z + home.doorZ + 0.5 };
r.x = door.x; r.y = door.y; r.z = door.z - 1;
r.route = [door]; r.pause = 0;
G.world3d.setBlock3D(state, Math.floor(door.x), door.y, Math.floor(door.z), B.STONE);
G.villagers3d.updateVillagers3D(state, 0.05);
assert.equal(r.z, door.z - 1, 'resident cannot walk through a blocked doorway');
assert.equal(r.route.length, 0);
G.world3d.setBlock3D(state, Math.floor(door.x), door.y, Math.floor(door.z), B.AIR);
r.x = village.x + home.workX + 0.5; r.z = village.z + home.workStandZ + 0.5; r.y = home.workY + 1;
// A distant resident must stop simulating.
const saved = { x: r.x, y: r.y, z: r.z };
state.player.x = 0; state.player.z = 0;
for (let i = 0; i < 20; i++) G.villagers3d.updateVillagers3D(state, 0.05);
assert.equal(r.x, saved.x); assert.equal(r.z, saved.z);
state.player.x = 320; state.player.z = 320; state.worldMeta.dayTime = 700;
for (let i = 0; i < 1600; i++) G.villagers3d.updateVillagers3D(state, 0.05);
assert(r.sleeping, 'resident returns to personal home at night');
assert.equal(r.homeId, village.homes[0].id);
const night = { x: r.x, z: r.z };
state.worldMeta.currentDimension = 'underground';
G.villagers3d.updateVillagers3D(state, 0.05);
assert.equal(r.x, night.x); assert.equal(r.z, night.z);
console.log('resident spawn readiness, ownership, day/night and active-area lifecycle passed');
