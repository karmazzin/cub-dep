const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { performance } = require('perf_hooks');
const root = path.resolve(__dirname, '..');
let output;
const context = { console, performance, postMessage: value => { output = value; } };
context.self = context;
vm.createContext(context);
context.importScripts = (...files) => {
  for (const file of files) vm.runInContext(fs.readFileSync(path.resolve(root, 'src/3d', file), 'utf8'), context, { filename: file });
};
vm.runInContext(fs.readFileSync(path.join(root, 'src/3d/villageRoadWorker3d.js'), 'utf8'), context);
const G = context.CubDep;
// Small deterministic fixture still runs the shared terrain sampler and full
// road planner; only village placement is fixed to avoid a world-wide search.
const originalCreate = G.world3d.createWorld3D;
G.world3d.createWorld3D = (...args) => {
  const w = originalCreate(...args);
  w.villagesKey = 'worker-road:512:512:';
  w.villages = [{ id: 'a', x: 100, z: 128, paths: new Map([['50,0', { y: 15 }]]) },
    { id: 'b', x: 400, z: 128, paths: new Map([['-50,0', { y: 15 }]]) }];
  return w;
};
context.onmessage({ data: { world: { w: 512, h: 128, d: 512 }, worldMeta: { seed: 'worker-road' } } });
assert(output && output.roads.length === 1, 'worker must complete the shared planner');
assert(output.columns.size > 0, 'worker must return physical road cells');
const road = output.roads[0];
assert.equal(road.points[0].x, 150);
assert.equal(road.points[road.points.length - 1].x, 350);
for (let i = 1; i < road.points.length; i++) {
  assert(Math.abs(road.points[i].y - road.points[i - 1].y) <= 1);
}
const workers = [];
context.Worker = class {
  constructor(url) { this.url = url; workers.push(this); }
  postMessage(message) { this.message = message; }
  terminate() { this.terminated = true; }
};
const state = { world: G.world3d.createWorld3D(512, 128, 512), worldMeta: { seed: 'worker-road' } };
G.generation3d.getVillageRoadLinks3D(state);
assert.equal(workers.length, 1);
assert(state.world.roadPlanningWorker);
assert(!state.world.villageRoadJob, 'main thread must not duplicate worker calculation');
workers[0].onmessage({ data: output });
assert.equal(state.world.villageRoads.length, 1);
assert.equal(state.world.villageRoadColumns.size, output.columns.size);
assert(workers[0].terminated);
const failing = { world: G.world3d.createWorld3D(512, 128, 512), worldMeta: { seed: 'worker-road' } };
G.generation3d.getVillageRoadLinks3D(failing);
workers[1].onerror();
G.generation3d.getVillageRoadLinks3D(failing, Infinity);
assert.equal(failing.world.villageRoads.length, 1, 'worker failure must complete through fallback');
const resetting = { world: G.world3d.createWorld3D(512, 128, 512), worldMeta: { seed: 'worker-road' } };
G.generation3d.getVillageRoadLinks3D(resetting);
G.world3d.clearWorld3D(resetting);
workers[2].onmessage({ data: output });
assert(workers[2].terminated);
assert(!resetting.world.villageRoads, 'stale worker reply cannot repopulate a cleared world');
G.generation3d.getVillageRoadLinks3D(resetting);
workers[2].onerror();
assert.strictEqual(resetting.world.roadPlanningWorker, workers[3], 'stale worker error cannot cancel its replacement');
workers[3].onmessage({ data: output });
console.log('shared road worker, publication handoff, fallback and cancellation passed');
