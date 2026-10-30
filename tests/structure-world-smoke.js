const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { performance } = require('perf_hooks');
const root = path.resolve(__dirname, '..');
const context = { window: { CubDep: {} }, console, performance };
vm.createContext(context);
for (const file of ['src/world/blocks.js', 'src/3d/constants3d.js', 'src/3d/world3d.js', 'src/3d/state3d.js', 'src/3d/generation3d.js']) {
  vm.runInContext(fs.readFileSync(path.join(root, file), 'utf8'), context, { filename: file });
}
const G = context.window.CubDep, B = G.blocks.BLOCK;
const state = G.state3d.createGameState3D({ id: 'structure-test', worldType: 'structure', seed: 'test' });
assert.equal(state.worldMeta.mode, 'creative', 'structure worlds must always be creative');
G.generation3d.generateWorld3D(state);
assert.equal(state.player.y, 2, 'spawn must be directly above the floor');
assert.equal(state.entities.sheep.length, 0);
assert.equal(state.entities.villagers.length, 0);
for (const chunk of state.world.chunks.values()) {
  for (let i = 0; i < chunk.blocks.length; i++) {
    const y = chunk.cy * 16 + Math.floor(i / 256);
    assert.equal(chunk.blocks[i], y === 0 ? B.BEDROCK : B.AIR, 'no procedural blocks above the bedrock floor');
  }
}
G.world3d.setBlock3D(state, 1024, 1, 1024, B.PLANK);
G.world3d.setBlock3D(state, 1025, 3, 1024, B.CHEST);
state.world.chests['1025,3,1024'] = { slots: [{ id: B.STONE, count: 3 }] };
state.world.blockData['1024,1,1024'] = { axis: 'z' };
state.player.x = 1600;
state.player.z = 1600;
G.generation3d.unloadDistantChunks3D(state, 1, 1000);
assert.equal(G.world3d.getBlock3D(state, 1024, 1, 1024), B.PLANK, 'distant unsaved construction must survive unloading');
vm.runInContext(fs.readFileSync(path.join(root, 'src/3d/structures3d.js'), 'utf8'), context);
(async () => {
  const emptyState = G.state3d.createGameState3D({ worldType: 'structure' });
  const empty = JSON.parse(JSON.stringify(await G.structures3d.exportStructure3D(emptyState)));
  assert.deepEqual(empty.size, [0, 0, 0]);
  assert.deepEqual(empty.blocks, [], 'empty worlds export a valid empty structure');
  let result = await G.structures3d.exportStructure3D(state);
  result = JSON.parse(JSON.stringify(result));
  assert.deepEqual(result.size, [2, 3, 1]);
  assert.equal(result.blocks.length, 2, 'floor and air are excluded');
  assert.deepEqual(result.blocks.find(b => b.block === 'PLANK'), { x: 0, y: 0, z: 0, block: 'PLANK', data: { axis: 'z' } });
  assert.deepEqual(result.blocks.find(b => b.block === 'CHEST').chest, { slots: [{ id: B.STONE, count: 3 }] });
  G.world3d.setBlock3D(state, 1024, 1, 1024, B.AIR);
  result = await G.structures3d.exportStructure3D(state);
  assert.equal(result.blocks.length, 1, 'removed blocks must disappear from the next export');
  const snapshot = G.world3d.getChunkSnapshot3D(state, '64,0,64');
  state.world.chunks.delete('64,0,64');
  state.world.savedChunks.add('64,0,64');
  G.storage3d = { loadChunkSnapshot: async () => snapshot };
  result = await G.structures3d.exportStructure3D(state);
  assert.equal(result.blocks.length, 1, 'saved but unloaded chunks must be exported');
  G.storage3d.loadChunkSnapshot = async () => null;
  await assert.rejects(() => G.structures3d.exportStructure3D(state), /chunk/, 'failed reads must not silently export a partial structure');
  const workerContext = { self: { postMessage(value) { workerContext.result = value; } } };
  vm.createContext(workerContext);
  vm.runInContext(fs.readFileSync(path.join(root, 'src/3d/chunkWorker3d.js'), 'utf8'), workerContext);
  workerContext.self.onmessage({ data: { type: 'generate', id: 1, seed: 1, world: { w: 2048, h: 128, d: 2048, worldMeta: { worldType: 'structure' } }, blockIds: B, cx: 64, cy: 0, cz: 64 } });
  assert.equal(workerContext.result.blocks[0], B.BEDROCK);
  assert.equal(workerContext.result.blocks[256], B.AIR, 'worker generation must also be flat');
  workerContext.self.onmessage({ data: { type: 'generate', id: 2, seed: 1, world: { w: 2048, h: 128, d: 2048, worldMeta: { worldType: 'structure' } }, blockIds: B, cx: 64, cy: 4, cz: 64 } });
  assert(workerContext.result.blocks.every(id => id === B.AIR), 'upper worker chunks must contain only air');
  console.log('structure world and JSON export smoke passed');
})().catch(error => { console.error(error); process.exitCode = 1; });
