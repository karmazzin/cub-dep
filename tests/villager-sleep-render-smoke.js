const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const root = path.resolve(__dirname, '..');
let now = 0;
const Game = {
  blocks: { BLOCK: {}, BLOCK_COLORS: {} },
  constants3d: {
    CHUNK_SIZE: 16,
    getChunkRenderDistanceValue: () => 8,
    isActiveSimulationPosition3D: () => true,
  },
  world3d: {},
  ui3d: {},
};
const context = vm.createContext({
  window: { CubDep: Game },
  console: { ...console, warn: () => {} },
  performance: { now: () => now * 1000 },
  document: {
    createElement: () => ({
      width: 0, height: 0,
      getContext: () => ({ clearRect() {}, fillRect() {}, fillText() {}, strokeRect() {} }),
    }),
  },
});
vm.runInContext(fs.readFileSync(path.join(root, 'vendor/three.min.js'), 'utf8'), context);
let source = fs.readFileSync(path.join(root, 'src/3d/renderer3d.js'), 'utf8');
source = source.replace(/\}\)\(\);\s*$/, `
  Game.__sleepRenderTest = {
    sync: syncVillagerMeshes,
    setup() { scene = new THREE.Scene(); },
    mesh(id) { return villagerMeshes.get(id); }
  };
})();`);
vm.runInContext(source, context);
const THREE = context.THREE;
const api = Game.__sleepRenderTest;
api.setup();
const resident = {
  id: 'sleeping-resident', name: 'Resident', profession: 'builder',
  x: 10, y: 3, z: 10, yaw: 0.3, vx: 1, vz: 0, working: true,
  sleeping: true, bedX: 10.5, bedY: 4.22, bedZ: 10.5, sleepYaw: 0,
};
const state = { player: { x: 10, z: 10 }, worldMeta: {}, entities: { villagers: [resident] } };
const close = (actual, expected, message) => assert(Math.abs(actual - expected) < 1e-6, message);
api.sync(state);
const mesh = api.mesh(resident.id);
mesh.updateMatrixWorld(true);
const head = new THREE.Vector3(0, 1.72, 0).applyMatrix4(mesh.matrixWorld);
close(head.x, resident.bedX, 'head must align with pillow X');
close(head.z, resident.bedZ, 'head must align with pillow Z');
close(head.y, resident.bedY + 0.19, 'head underside must touch pillow top');
const feet = new THREE.Vector3(0, 0, 0).applyMatrix4(mesh.matrixWorld);
close(feet.y, head.y, 'sleeping body must lie horizontally');
assert(feet.z > head.z, 'yaw zero must put feet towards positive Z');
assert(mesh.userData.sleepEyes.every((eye) => eye.visible), 'closed eyelids must be visible');
assert(mesh.userData.awakeEyes.every((eye) => !eye.visible), 'open eyes must be hidden');
assert.strictEqual(mesh.userData.held.visible, false, 'sleeping resident must put away tool');
assert.strictEqual(mesh.userData.label.visible, false, 'sleeping label must be hidden');
for (const limb of ['armL', 'armR', 'legL', 'legR']) {
  close(mesh.userData[limb].rotation.x, 0, 'sleeping resident must not walk or work');
}
const firstBreath = mesh.userData.sleepBody.scale.z;
now += 0.7;
api.sync(state);
assert(Math.abs(mesh.userData.sleepBody.scale.z - firstBreath) > 0.001, 'torso must breathe gently');
assert(Math.abs(mesh.userData.sleepBody.scale.z - 1) <= 0.02, 'breathing must stay subtle');
resident.sleepYaw = Math.PI * 0.5;
api.sync(state);
mesh.updateMatrixWorld(true);
const turnedHead = new THREE.Vector3(0, 1.72, 0).applyMatrix4(mesh.matrixWorld);
const turnedFeet = new THREE.Vector3().applyMatrix4(mesh.matrixWorld);
close(turnedHead.x, resident.bedX, 'turned head must remain on pillow');
close(turnedHead.z, resident.bedZ, 'turned head must remain on pillow');
assert(turnedFeet.x > turnedHead.x, 'yaw PI/2 must put feet towards positive X');
resident.sleeping = false;
resident.working = false;
api.sync(state);
close(mesh.rotation.x, 0, 'waking must restore upright pose');
close(mesh.rotation.y, -resident.yaw + Math.PI * 0.5, 'waking must restore heading');
close(mesh.position.x, resident.x, 'waking must restore simulation X');
close(mesh.position.y, resident.y, 'waking must restore simulation Y');
close(mesh.position.z, resident.z, 'waking must restore simulation Z');
close(mesh.userData.sleepBody.scale.z, 1, 'waking must reset breathing');
assert(mesh.userData.awakeEyes.every((eye) => eye.visible), 'waking must open eyes');
assert(mesh.userData.sleepEyes.every((eye) => !eye.visible), 'waking must hide eyelids');
assert(mesh.userData.held.visible && mesh.userData.label.visible, 'waking must restore tool and label');
assert(Math.abs(mesh.userData.legL.rotation.x) > 0, 'waking must resume walking');
console.log('villager sleep render smoke tests passed');
