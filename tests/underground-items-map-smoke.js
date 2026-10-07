const assert = require('assert');
const fs = require('fs');
const vm = require('vm');
const path = require('path');
const context = { window: { CubDep: {}, innerWidth: 1280 }, console };
vm.createContext(context);
function load(file) { vm.runInContext(fs.readFileSync(path.join(__dirname, '..', file), 'utf8'), context); }
load('src/world/blocks.js');
load('src/3d/constants3d.js');
load('src/3d/world3d.js');
load('src/3d/interaction3d.js');
load('src/3d/inventory3d.js');
const G = context.window.CubDep;
const B = G.blocks.BLOCK;
for (const id of [B.GLOW_BERRIES, B.CAVE_VINE]) {
  assert(G.blocks.PLACEABLE.has(id));
  assert(G.interaction3d.CREATIVE_ITEMS.includes(id));
}
for (const id of [184, 185]) {
  assert(!G.blocks.PLACEABLE.has(id), 'removed lights cannot be placed');
  assert(!G.interaction3d.CREATIVE_ITEMS.includes(id), 'removed lights are not offered');
}
assert(!G.inventory3d.recipeList().some(r => [184, 185].includes(r.result.id)));
const legacy = {worldMeta: {mode:'survival'}, player: {hotbar:[{id:184,count:1}], inventory:[{id:185,count:2}]}};
G.inventory3d.ensureInventory(legacy);
G.inventory3d.ensureHotbar(legacy);
assert.equal(legacy.player.hotbar[0], null);
assert.equal(legacy.player.inventory[0], null);
const oldWorld = {world:G.world3d.createWorld3D(32,32,32)};
const oldChunk = {blocks:new Uint16Array(4096)};
oldWorld.world.chunks.set('0,0,0',oldChunk);
oldChunk.blocks[0] = 184;
oldChunk.blocks[1] = 185;
assert.equal(G.world3d.getBlock3D(oldWorld,0,0,0),B.AIR);
assert.equal(G.world3d.getBlock3D(oldWorld,1,0,0),B.AIR);
const stack = { id: G.interaction3d.ITEM.MAP, count: 1, data: { cells: { biome: { '0,0': { biome: 'forest' } } }, radius: 3 } };
const state = { world: { w: 100, h: 128, d: 100, dimension: 'overworld' }, worldMeta: { mode: 'survival' }, player: { x: 10, z: 10, hotbar: [stack], inventory: [] } };
G.generation3d = {
  getBiomeAt3D(s) { return s.world.dimension === 'underground' ? 'lush_caves' : 'forest'; },
  getUndergroundStructures3D() { return [{ id: 'near', type: 'giant_gates', x: 11, z: 10 }, { id: 'far', type: 'ancient_hall', x: 80, z: 80 }]; },
};
G.inventory3d.updateInventoryMaps(state);
let data = G.inventory3d.ensureMapData(state.player.hotbar[0]);
assert.equal(data.cells.biome['10,10'].biome, 'forest');
state.world.dimension = 'underground';
G.inventory3d.updateInventoryMaps(state);
data = G.inventory3d.ensureMapData(state.player.hotbar[0]);
const underground = G.inventory3d.getMapLayer(data, 'underground');
assert.equal(underground.cells.biome['10,10'].biome, 'lush_caves');
assert.equal(data.cells.biome['10,10'].biome, 'forest', 'dimensions must not overwrite each other');
assert.equal(data.cells.biome['0,0'].biome, 'forest', 'legacy map discoveries survive');
assert.equal(G.inventory3d.getMapStructures(state, state.player.hotbar[0]).length, 1);
assert.equal(G.inventory3d.getMapStructures(state, null).length, 2, 'creative map includes undiscovered structures');
const saved = JSON.parse(JSON.stringify(state.player.hotbar[0]));
assert.equal(G.inventory3d.getMapStructures(state, saved)[0].id, 'near');
state.world.dimension = 'overworld';
assert.equal(G.inventory3d.getMapStructures(state, saved).length, 0, 'underground markers do not leak above ground');
console.log('retired lights, underground items, dimension maps and discoveries passed');

for (const id of [B.GLOW_BERRIES, B.CAVE_VINE, B.SMALL_WHITE_MUSHROOM, B.SMALL_FLY_AGARIC, B.SMALL_GLOW_MUSHROOM]) {
  const s = { world: G.world3d.createWorld3D(32,32,32), worldMeta: { mode: 'survival' }, ui: {}, player: { x:4.5,y:1,z:4.5,yaw:0,pitch:0, hotbar: [{id,count:2}], inventory: [] } };
  s.world.allowChunkCreationWrites = 1;
  G.world3d.setBlock3D(s,4,2,6,B.STONE);
  G.interaction3d.updateInteraction3D(s, { keys:{}, primaryDown:false }, { placePressed:true }, 0.05);
  assert.equal(G.world3d.getBlock3D(s,4,2,5), id, 'actual placement must create the selected item');
  assert.equal(s.player.hotbar[0].count, 1, 'survival placement consumes exactly one item');
  G.interaction3d.updateInteraction3D(s, { keys:{}, primaryDown:true }, {}, 1);
  assert.equal(G.world3d.getBlock3D(s,4,2,5), B.AIR, 'placed non-solid items remain mineable');
}
console.log('plant placement, inventory consumption and mining passed');
