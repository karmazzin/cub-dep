const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { performance } = require('perf_hooks');
const THREE = require('../vendor/three.min.js');
const root = path.resolve(__dirname, '..');
const context = { window: { CubDep: {}, THREE }, THREE, console, performance };
vm.createContext(context);
for (const file of ['src/world/blocks.js', 'src/3d/constants3d.js', 'src/3d/world3d.js']) {
  vm.runInContext(fs.readFileSync(path.join(root, file), 'utf8'), context);
}
const G = context.window.CubDep, B = G.blocks.BLOCK;
G.ui3d = { drawUI3D() {} };
let renderer = fs.readFileSync(path.join(root, 'src/3d/renderer3d.js'), 'utf8');
renderer = renderer.replace(/\}\)\(\);\s*$/, 'atlasEntries = new Map(); atlasMeta = { variants: 1, tileSize: 16, width: 16, height: 16 }; Game.meshSeamTest = { buildWorldMesh };\n})();');
vm.runInContext(renderer, context);
const state = { world: G.world3d.createWorld3D(32, 16, 16), worldMeta: {}, player: { x: 8, y: 17, z: 8 } };
for (let cx = 0; cx < 2; cx++) G.world3d.installGeneratedChunk3D(state, cx, 0, 0,
  new Uint16Array(4096).fill(B.STONE), new Uint8Array(4096).fill(255));
const bounds = { minX: 0, minY: 0, minZ: 0, maxX: 16, maxY: 16, maxZ: 16 };
function eastFaceVertices() {
  const geometry = G.meshSeamTest.buildWorldMesh(state, 'solid', bounds);
  const normals = geometry.getAttribute('normal');
  let count = 0;
  for (let i = 0; i < normals.count; i++) if (normals.getX(i) === 1) count++;
  geometry.dispose();
  return count;
}
assert.equal(eastFaceVertices(), 0, 'loaded adjacent terrain culls its shared internal faces without publication state');
G.world3d.removeChunk3D(state, 1, 0, 0);
assert.equal(eastFaceVertices(), 16 * 16 * 4, 'unloaded neighbors leave boundary faces visible');
console.log('terrain boundaries use loaded chunk data without structure publication state');
