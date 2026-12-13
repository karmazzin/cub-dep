const assert = require('assert');
const fs = require('fs');
const vm = require('vm');
const source = fs.readFileSync('src/main3d.js', 'utf8');
const body = source.slice(source.indexOf('  async function saveAllDimensionChunks('), source.indexOf('  async function saveCurrentWorld('));
async function check(superOptimization, reject, travel) {
  const meta = { currentDimension: 'overworld', superOptimization };
  const overworld = { dimension: 'overworld', worldMeta: meta };
  const underground = { dimension: 'underground', worldMeta: meta };
  const state = { world: overworld, worldMeta: meta, dimensionWorlds: { overworld, underground } };
  let release;
  const calls = [];
  const context = vm.createContext({ state, currentDimension: () => state.worldMeta.currentDimension,
    Game: { generation3d: { async saveModifiedChunks3D(saveState, id, options) {
      calls.push({ saveState, id, options });
      if (calls.length === 2) await new Promise((resolve, fail) => { release = reject ? () => fail(new Error('disk failure')) : resolve; });
      return 1;
    } } } });
  vm.runInContext(body, context);
  const options = { keepUnsaved: true };
  const pending = context.saveAllDimensionChunks('__autosave__', options);
  const outcome = pending.then(value => ({ value }), error => ({ error }));
  await new Promise(resolve => setImmediate(resolve));
  assert.strictEqual(state.world, overworld, 'saving must never switch the active world');
  assert.equal(meta.currentDimension, 'overworld');
  assert.strictEqual(underground.worldMeta, meta, 'saving must not replace world metadata');
  for (const [i, dimension] of ['overworld', 'underground'].entries()) {
    assert.equal(calls[i].saveState.worldMeta.currentDimension, dimension);
    assert.strictEqual(calls[i].saveState.world, state.dimensionWorlds[dimension]);
    assert.equal(calls[i].id, '__autosave__');
    assert.strictEqual(calls[i].options, options);
  }
  if (travel) { state.world = underground; meta.currentDimension = 'underground'; }
  release();
  const result = await outcome;
  assert.strictEqual(state.world, travel ? underground : overworld, 'save completion must not undo portal travel');
  assert.equal(meta.currentDimension, travel ? 'underground' : 'overworld');
  assert.equal(calls[0].saveState.worldMeta.currentDimension, 'overworld', 'save context must stay stable');
  if (reject) assert.equal(result.error.message, 'disk failure');
  else assert.equal(result.value, 2);
}
(async () => {
  for (const optimized of [false, true]) for (const reject of [false, true]) for (const travel of [false, true]) await check(optimized, reject, travel);
  console.log('Dimension saving remains isolated during delays, failures and portal travel (8 cases)');
})().catch(error => { console.error(error); process.exitCode = 1; });
