const assert = require('assert');
const fs = require('fs');
const vm = require('vm');
const context = { window: { CubDep: {} }, console };
vm.createContext(context);
for (const file of ['world/blocks', '3d/constants3d', '3d/world3d', '3d/state3d', '3d/underground3d', '3d/generation3d']) {
  vm.runInContext(fs.readFileSync(`src/${file}.js`, 'utf8'), context);
}
const G = context.window.CubDep, B = G.blocks.BLOCK;
assert.equal(typeof G.generation3d.getPlayerBiome3D, 'function', 'HUD and audio need a height-aware biome');
const state = G.state3d.createGameState3D({ seed: 'cave-label' });
state.player.x = 40.5; state.player.z = 40.5; state.player.y = 2;
state.world.allowChunkCreationWrites = 1;
const surface = G.generation3d.getBiomeAt3D(state, 40, 40);
G.world3d.setBlock3D(state, 40, 7, 40, B.STONE);
assert.equal(G.generation3d.getPlayerBiome3D(state), 'caves');
assert.equal(G.generation3d.getBiomeAt3D(state, 40, 40), surface, 'cave label cannot alter map or generation biome');
state.player.y = 110;
assert.equal(G.generation3d.getPlayerBiome3D(state), surface, 'stone below a surface player is not a cave');
state.player.y = 2;
G.world3d.setBlock3D(state, 40, 7, 40, B.AIR);
assert.equal(G.generation3d.getPlayerBiome3D(state), surface, 'removing the stone roof invalidates cached classification');
G.world3d.setBlock3D(state, 40, 7, 40, B.PLANK);
assert.equal(G.generation3d.getPlayerBiome3D(state), surface, 'wooden roofs alone do not imply a cave');
state.worldMeta.currentDimension = 'underground';
assert.equal(G.generation3d.getPlayerBiome3D(state), G.generation3d.getBiomeAt3D(state, 40, 40), 'underground biomes retain their own names and music');
console.log('cave label: depth, stone roof, cache invalidation, unchanged map and underground biomes passed');
