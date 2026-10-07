const assert = require('assert');
const fs = require('fs');
const crypto = require('crypto');

// Web Audio is unavailable in Node; capture buffers and scheduling at that boundary.
const voices = [], tasks = [];
async function finishMusic() {
  let idle = 0;
  for (let i = 0; i < 5000; i += 1) {
    await Promise.resolve();
    if (tasks.length) { tasks.shift()(); idle = 0; }
    else if (++idle >= 4) return;
  }
  throw new Error('music preparation did not finish');
}
class AudioContext {
  constructor() { this.currentTime = 0; this.state = 'running'; this.destination = {}; }
  createBuffer(channels, length, rate) {
    const data = new Float32Array(length);
    const buffer = { duration: length / rate, getChannelData: () => data };
    return buffer;
  }
  createGain() {
    return { gain: { value: 0, setValueAtTime() {}, linearRampToValueAtTime() {}, cancelScheduledValues() {} }, connect() {}, disconnect() {} };
  }
  createBufferSource() {
    const source = { connect() {}, disconnect() {}, start() { this.started = true; }, stop(time) { this.stopTime = time; } };
    voices.push(source);
    return source;
  }
}
let randomValue = 0;
const testMath = Object.create(Math);
testMath.random = () => randomValue;
const ctx = { window: { CubDep: {}, AudioContext }, Math: testMath, setTimeout: fn => tasks.push(fn) };
new Function('window', 'setTimeout', 'Math', fs.readFileSync('src/core/audio.js', 'utf8'))(ctx.window, ctx.setTimeout, ctx.Math);
const audio = ctx.window.CubDep.audio;
assert.equal(typeof audio.updateMusic, 'function', 'music must respond to biome and play/pause state');
(async () => {
audio.updateMusic('forest', true);
assert.equal(voices.length, 0, 'music waits for a user gesture');
audio.unlock();
assert.equal(voices.length, 0, 'uncached synthesis must yield before starting playback');
await finishMusic();
assert.equal(voices.length, 1);
assert(voices[0].started && !voices[0].loop, 'compositions end so another can be selected');
audio.updateMusic('forest', true);
assert.equal(voices.length, 1, 'frames in the same biome do not restart music');
const biomes = ['plains','forest','desert','mountains','cliffs','volcanic','snow_plains','spruce_forest','mountain_forest','lake','beach','geysers','deep_cavern','ruined_cities','lush_caves','deep_chasms','quiet_lakes','ash_depths','caves'];
const signatures = new Set();
for (const biome of biomes) {
  // Enter from another biome to ensure the first selection is fresh.
  audio.updateMusic(biome, false);
  randomValue = 0;
  audio.updateMusic(biome, true);
  await finishMusic();
  const variants = new Set();
  for (let variant = 0; variant < 10; variant += 1) {
    if (variant > 0) {
      randomValue = variant < 9 ? (variant + 0.1) / 9 : 0;
      voices.at(-1).onended();
      await finishMusic();
    }
    const data = voices.at(-1).buffer.getChannelData(0);
    assert(data.some(v => Math.abs(v) > 0.001), `${biome}/${variant} must be audible`);
    assert(data.every(v => Number.isFinite(v) && Math.abs(v) <= 1), 'samples must be finite and unclipped');
    assert(Math.abs(data[0]) < 0.0001 && Math.abs(data.at(-1)) < 0.0001, 'composition boundaries must be quiet');
    const hash = crypto.createHash('sha256').update(Buffer.from(data.buffer)).digest('hex');
    variants.add(hash);
    signatures.add(hash);
    voices.splice(0, Math.max(0, voices.length - 2));
  }
  assert.equal(variants.size, 10, `${biome} must play ten distinct compositions`);
  const previous = voices.at(-1).buffer;
  randomValue = 0.999;
  voices.at(-1).onended();
  await finishMusic();
  assert.notEqual(voices.at(-1).buffer, previous, 'natural completion cannot repeat the same track');
}
assert.equal(signatures.size, 190, 'all nineteen biome libraries are distinct');
const current = voices.at(-1);
audio.updateMusic('ash_depths', false);
assert(Number.isFinite(current.stopTime), 'pause stops the loop');
const count = voices.length;
audio.updateMusic('ash_depths', false);
assert.equal(voices.length, count, 'paused frames cannot create music');
audio.updateMusic('ash_depths', true);
await finishMusic();
assert.equal(voices.length, count + 1, 'resume restarts the current biome');

console.log('biome music: unique audio, gesture unlock, loop seams, transitions and pause passed');

// An obsolete preparation must not start music after pause.
audio.updateMusic('forest', true);
audio.updateMusic('forest', false);
const pausedCount = voices.length;
await finishMusic();
assert.equal(voices.length, pausedCount);
})().catch(error => { console.error(error); process.exitCode = 1; });
