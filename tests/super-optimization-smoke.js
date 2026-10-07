const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { performance } = require('perf_hooks');
const root = path.resolve(__dirname, '..');
const context = { window: { CubDep: {} }, console, performance };
vm.createContext(context);
function load(file, extra = '') {
  let code = fs.readFileSync(path.join(root, file), 'utf8');
  if (extra) code = code.replace(/\}\)\(\);\s*$/, `${extra}\n})();`);
  vm.runInContext(code, context, { filename: file });
}
for (const file of ['src/world/blocks.js', 'src/3d/constants3d.js', 'src/3d/performance3d.js', 'src/3d/world3d.js', 'src/3d/fluids3d.js', 'src/3d/generation3d.js']) load(file, file.endsWith('generation3d.js') ? 'Game.loadingTest = { queueChunksAroundPlayer3D, isOptimizationChunkNeeded, isColumnProtectedFromUnload, syncTerrainBudgetMs };' : '');
const Game = context.window.CubDep;
const C = Game.constants3d;
const B = Game.blocks.BLOCK;
// Optimization uses a near radius without overwriting the ordinary preference.
for (const distance of [1, 6, 10, 'auto']) {
  const plain = { chunkRenderDistance: distance };
  const optimized = { ...plain, superOptimization: true };
  assert.equal(C.getChunkRenderDistanceValue(optimized), 1);
  assert.equal(optimized.chunkRenderDistance, distance);
  assert.equal(C.isManualChunkRenderDistance(optimized), C.isManualChunkRenderDistance(plain));
}
function createState(enabled) {
  return { world: Game.world3d.createWorld3D(128, 128, 128), player: { x: 40, y: 20, z: 40 }, worldMeta: { seed: 'optimization-smoke', chunkRenderDistance: 6, superOptimization: enabled }, ui: {} };
}
const state = createState(true);
const plain = createState(false);
for (const current of [state, plain]) {
  assert(C.isActiveSimulationPosition3D(current, 104, 104));
  current.world.allowChunkCreationWrites = 1;
  for (let z = 32; z < 48; z++) for (let x = 32; x < 48; x++) Game.world3d.setBlock3D(current, x, 0, z, B.STONE);
  current.world.allowChunkCreationWrites = 0;
  Game.fluids3d.addWaterSource3D(current, 40, 1, 40);
  for (let i = 0; i < 12; i++) Game.fluids3d.updateFluids3D(current, 0.14);
  Game.loadingTest.queueChunksAroundPlayer3D(current, C.getChunkRenderDistanceValue(current.worldMeta));
}
const blocks = current => JSON.stringify(Array.from(current.world.chunks, ([key, chunk]) => [key, Array.from(chunk.blocks)]));
assert.notEqual(blocks(state), blocks(plain), 'optimized fluids must remain still');
assert.equal(Game.world3d.getBlock3D(state, 40, 1, 40), B.SNOW);
assert.equal(Game.world3d.getBlock3D(state, 41, 1, 40), B.AIR);
assert.equal(Game.world3d.getBlock3D(plain, 41, 1, 40), B.WATER);
assert(state.world.chunkLoading.queue.every(job => (job.cx - 2) ** 2 + (job.cz - 2) ** 2 <= 1));
assert(plain.world.chunkLoading.queue.some(job => (job.cx - 2) ** 2 + (job.cz - 2) ** 2 > 1));

// Observe actual visibility writes, including invalidation within the same chunk.
context.THREE = context.window.THREE = require('../vendor/three.min.js');
Game.ui3d = { drawUI3D() {} };
load('src/3d/renderer3d.js', `Game.optimizationTest = {
  updateChunkVisibility, drawBlockIcon, applyShaderProfile, applyVolcanicAtmosphere,
  applyTimeOfDay: typeof applyTimeOfDay === 'function' ? applyTimeOfDay : null,
  setSkyFixture: dome => { skyDome = dome; },
  setProfileFixture: (r, s, l, h) => { renderer = r; scene = s; light = l; hemiLight = h; },
  setIcons: value => { optimizeIcons = value; },
  setDistantCache: value => { distantImages = value; visibilityCache = null; },
  cacheSize: () => blockIconCache.size,
  addMesh: (key, entry) => { chunkMeshes.set(key, entry); chunkMeshRevision += 1; },
};`);
const api = Game.optimizationTest;
let writes = 0;
let visible = false;
const mesh = { set visible(value) { writes++; visible = value; } };
api.addMesh('5,0,2', { cx: 5, cz: 2, solid: mesh });
api.updateChunkVisibility(state);
assert(visible, 'terrain must stay visible until a replacement is ready');
api.setDistantCache({ hasColumn: () => true });
api.updateChunkVisibility(state);
assert(!visible, 'completed distant surface replaces the live mesh');
const firstWrites = writes;
for (let i = 0; i < 100; i++) api.updateChunkVisibility(state);
assert.equal(writes, firstWrites, 'stationary view must reuse visibility results');
state.worldMeta.chunkRenderDistance = 1;
api.updateChunkVisibility(state);
assert(!visible);
state.worldMeta.chunkRenderDistance = 6;
api.updateChunkVisibility(state);
assert(!visible, 'ordinary distance must not override optimization');
state.player.x = 72;
api.updateChunkVisibility(state);
assert(visible, 'near mesh must become visible');
api.addMesh('5,0,2', { cx: 5, cz: 2, solid: mesh });
const beforeReplace = writes;
api.updateChunkVisibility(state);
assert(writes > beforeReplace, 'same-size mesh replacement must invalidate the cache');
state.player.x = 127;
api.updateChunkVisibility(state);
const beforeWorld = writes;
state.world = Game.world3d.createWorld3D(128, 128, 128);
api.updateChunkVisibility(state);
assert(writes > beforeWorld, 'world changes must invalidate the cache');

let paintCalls = 0;
let imageCalls = 0;
const canvasContext = new Proxy({}, { get: (obj, key) => obj[key] || (() => { paintCalls++; }) });
context.document = { createElement: () => ({ getContext: () => canvasContext }), addEventListener() {} };
const target = { drawImage() { imageCalls++; } };
api.setIcons(true);
api.drawBlockIcon(target, B.STONE, 10, 10, 32);
const firstPaint = paintCalls;
assert(firstPaint > 0);
for (let i = 0; i < 100; i++) api.drawBlockIcon(target, B.STONE, 10 + i, 10, 32);
assert.equal(paintCalls, firstPaint, 'cached icons must skip procedural drawing');
assert.equal(imageCalls, 101);
api.drawBlockIcon(target, B.STONE, 10, 10, 40);
assert(paintCalls > firstPaint, 'new sizes must get their own image');
for (let size = 1; size <= 150; size++) api.drawBlockIcon(target, B.STONE, 0, 0, size);
assert.equal(api.cacheSize(), 128, 'icon cache must stay bounded');

const listeners = {};
context.window.addEventListener = (name, fn) => { (listeners[name] ||= []).push(fn); };
load('src/3d/input3d.js');
const input = Game.input3d.createInput3D({ addEventListener() {} }, () => state);
function key(type, extra = {}) { for (const fn of listeners[type] || []) fn({ code: 'KeyO', ...extra }); }
key('keydown');
assert(input.consumeActions().optimizationTogglePressed);
key('keydown', { repeat: true });
const held = input.consumeActions();
assert(!held.optimizationTogglePressed);
assert(!('hyperOptimizationTogglePressed' in held), 'hyper mode must be removed');
key('keyup');
key('keydown', { target: { tagName: 'INPUT' } });
assert(!input.consumeActions().optimizationTogglePressed);
key('keyup');
state.pause = { open: true };
key('keydown');
assert(!input.consumeActions().optimizationTogglePressed);
console.log('optimization: solid fluids, near loading, visibility and icon caches, keyboard passed');

// Dynamic shadows stay disabled regardless of mobile optimization or shader profile.
const THREE = context.window.THREE;
const profileRenderer = { shadowMap: {}, setClearColor() {} };
const profileLight = new THREE.DirectionalLight();
api.setProfileFixture(profileRenderer, new THREE.Scene(), profileLight, new THREE.HemisphereLight());
context.window.innerWidth = 390;
context.window.matchMedia = () => ({ matches: true });
state.worldMeta.shadersEnabled = true;
state.worldMeta.superOptimization = false;
api.applyShaderProfile(state);
assert(!profileRenderer.shadowMap.enabled);
state.worldMeta.superOptimization = true;
api.applyShaderProfile(state);
assert(!profileRenderer.shadowMap.enabled);
assert(!profileLight.castShadow);
assert(Game.loadingTest.syncTerrainBudgetMs(state) <= 2, 'actual terrain scheduler must use the mobile budget');
state.worldMeta.superOptimization = false;
api.applyShaderProfile(state);
assert(!profileRenderer.shadowMap.enabled, 'turning optimization off cannot restore removed shadows');
assert(!profileLight.castShadow);
console.log('removed shadows stay disabled; mobile terrain scheduler passed');

assert.equal(typeof api.applyTimeOfDay, 'function', 'time of day must preserve existing atmosphere colors');
const atmosphereScene = new THREE.Scene();
atmosphereScene.fog = new THREE.Fog(0x9bd4f0, 1, 10);
const dome = {material: {color:new THREE.Color(0xffffff)}};
api.setSkyFixture(dome);
api.setProfileFixture(profileRenderer, atmosphereScene, profileLight, new THREE.HemisphereLight());
state.worldMeta.dayTime = 0;
Game.generation3d.getVolcanicSkyInfluence3D = () => 1;
api.applyVolcanicAtmosphere(state);
const eruptionDome = dome.material.color.getHex();
api.applyTimeOfDay(state);
assert.equal(dome.material.color.getHex(), eruptionDome, 'daytime must retain eruption tint');
state.worldMeta.dayTime = 630;
api.applyVolcanicAtmosphere(state);
api.applyTimeOfDay(state);
const eruptionSunset = atmosphereScene.background.getHex();
Game.generation3d.getVolcanicSkyInfluence3D = () => 0;
api.applyVolcanicAtmosphere(state);
api.applyTimeOfDay(state);
assert.notEqual(atmosphereScene.background.getHex(), eruptionSunset, 'sunset must retain volcanic influence');
state.worldMeta.currentDimension = 'underground';
api.applyTimeOfDay(state);
assert.equal(atmosphereScene.background.getHex(), 0x161620);
assert(!dome.visible);
console.log('day cycle preserves eruption atmosphere and underground sky passed');
