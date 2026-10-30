const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { performance } = require('perf_hooks');
const root = path.resolve(__dirname, '..');
const context = { window: { CubDep: {} }, console, performance };
vm.createContext(context);
for (const file of ['src/world/blocks.js', 'src/3d/constants3d.js', 'src/3d/world3d.js', 'src/3d/villages3d.js', 'src/3d/generation3d.js']) {
  let code = fs.readFileSync(path.join(root, file), 'utf8');
  if (file.endsWith('generation3d.js')) code = code.replace(/\}\)\(\);\s*$/, 'Game.publicationTest = { structureWriteVolumeReady, queueChunksAroundPlayer3D, isOptimizationChunkNeeded, setStructureChest, markStructureChestLoot, clearNearbyDecorationFlags };\n})();');
  vm.runInContext(code, context, { filename: file });
}
const G = context.window.CubDep, B = G.blocks.BLOCK;
const state = { world: G.world3d.createWorld3D(640, 128, 640), worldMeta: { seed: 'publication' }, player: { x: 600, y: 90, z: 600 }, ui: {} };
const v = { id: 'test', x: 320, z: 320, residents: [{ id: 'grower', profession: 'crop_farmer' }] };
G.villages3d.planVillage(1, v, () => 15);
const h = v.homes[0], front = h.doorZ + 1;
for (const x of [h.x - 2, h.x - 1]) {
  assert(v.paths.has(`${x},${h.workStandZ + 1}`), 'work access must have two lanes');
}
assert(v.paths.has(`${h.x - 2},${front + 1}`), 'turn must retain the second lane');
for (let cz = 16; cz <= 23; cz++) for (let cx = 16; cx <= 23; cx++) for (let cy = 0; cy < 2; cy++) {
  const blocks = new Uint16Array(4096);
  if (!cy) blocks.fill(B.DIRT);
  G.world3d.installGeneratedChunk3D(state, cx, cy, cz, blocks, new Uint8Array(4096).fill(255));
}
const gx = v.x + h.x + 1, gz = v.z + h.workZ;
G.villages3d.decorateCell(state, v, gx, gz);
assert.equal(G.world3d.getBlock3D(state, gx, 16, gz), B.MOSS, 'grower beds must use moss');
state.world.preparingColumn = '20,20';
assert.equal(G.publicationTest.structureWriteVolumeReady(state, 400, 15, 400, 415, 25, 415), false);
assert(state.world.structurePreparationPending, 'a deferred structure must stay pending until its data is loaded');
assert(state.world.chunkLoading.queue.length > 0, 'structure dependencies must be requested automatically');
state.worldMeta.currentDimension = 'underground';
state.worldMeta.currentDimension = 'overworld';
delete state.world.preparingColumn;
G.ui3d = { drawUI3D() {} };
G.constants3d.isActiveSimulationPosition3D = () => true;
context.THREE = { Vector3: class { normalize() { return this; } } };
let renderer = fs.readFileSync(path.join(root, 'src/3d/renderer3d.js'), 'utf8');
renderer = renderer.replace(/\}\)\(\);\s*$/, `Game.meshPublicationTest = {
  enqueueDirtyChunkMeshes, updateChunkVisibility,
  meshes: chunkMeshes, queue: meshRebuildQueue
};\n})();`);
vm.runInContext(renderer, context);
const R = G.meshPublicationTest;
state.world.dirtyChunks.clear();
state.world.dirtyChunks.add('20,0,20');
state.world.dirtyChunks.add('20,1,20');
state.world.decoratedColumns.clear();
state.world.villageRoadJob = {};
G.generation3d.isColumnReadyForMesh3D = () => { throw new Error('renderer must not wait for structure readiness'); };
R.enqueueDirtyChunkMeshes(state);
assert.equal(R.queue.length, 2, 'bare terrain must enter the mesh queue before structures finish');
assert.equal(state.world.dirtyChunks.size, 0, 'terrain work must not be deferred for decorations');
for (const cy of [0, 1]) R.meshes.set(`20,${cy},20`, { cx: 20, cy, cz: 20, solid: { visible: false } });
state.player.x = 320; state.player.z = 320;
R.updateChunkVisibility(state);
assert([...R.meshes.values()].every(e => e.solid.visible), 'terrain becomes visible while structures and road planning are pending');
delete state.world.villageRoadJob;
delete G.generation3d.isColumnReadyForMesh3D;
// A small render distance must retain both its diagonal halo and a distant
// basement/tunnel dependency until the nearby structure is complete.
state.worldMeta.chunkRenderDistance = 1;
state.world.preparingColumn = '20,20';
assert(!G.publicationTest.structureWriteVolumeReady(state, 560, 1, 560, 575, 25, 575));
delete state.world.preparingColumn;
G.publicationTest.queueChunksAroundPlayer3D(state, 1);
assert(state.world.chunkLoading.queue.some(j => j.key === '35,0,35'), 'distant basement jobs survive queue pruning');
assert(G.publicationTest.isOptimizationChunkNeeded(state, 35, 35), 'worker results for structure dependencies are accepted');
G.world3d.installGeneratedChunk3D(state, 35, 0, 35, new Uint16Array(4096), new Uint8Array(4096).fill(255));
G.generation3d.unloadDistantChunks3D(state, 2, 100);
assert(state.world.chunks.has('35,0,35'), 'active structure dependencies survive unloading');
state.player.x = 40; state.player.z = 40;
G.generation3d.unloadDistantChunks3D(state, 2, 1000);
assert(!state.world.chunks.has('35,0,35'), 'dependency protection ends when the player leaves');
state.world.preparingColumn = '20,20';
state.world.savedChunks.add('20,0,20');
const savedChest = { slots: [{ id: B.STONE, count: 17 }], code: 'player-code' };
state.world.chests['320,1,320'] = savedChest;
G.publicationTest.setStructureChest(state, 320, 1, 320, [], { code: 'default' });
G.publicationTest.markStructureChestLoot(state, 320, 1, 320, 'village_storage');
assert.strictEqual(state.world.chests['320,1,320'], savedChest, 'saved chest contents and code survive structure regeneration');
state.world.treeHouses = [{ x: 320, z: 320, generated: true }];
state.world.blasterMinerHouses = [{ x: 320, z: 320, generated: true }];
G.publicationTest.clearNearbyDecorationFlags(state.world, 20, 20);
assert(!state.world.treeHouses[0].generated && !state.world.blasterMinerHouses[0].generated, 'unloaded structures must regenerate on return');
console.log('two-wide access, moss, structure dependencies and terrain without a publication barrier passed');
