(() => {
  const Game = window.CubDep;

  let audioContext = null;
  let unlocked = false;
  let desiredBiome = null;
  let music = null;
  let fadingMusic = null;
  let pendingMusic = null;
  const musicBuffers = new Map();
  let desiredTrack = null;
  let nextMusic = null;
  const lastTracks = new Map();
  const MAJOR = [0, 2, 4, 5, 7, 9, 11];
  const MINOR = [0, 2, 3, 5, 7, 8, 10];
  const PENTATONIC = [0, 2, 4, 7, 9];
  const PHRYGIAN = [0, 1, 3, 5, 7, 8, 10];
  // Each biome has its own ensemble, harmony, pacing and texture.
  const MUSIC_THEMES = {
    plains: { root:60, beat:0.65, scale:MAJOR, lead:'piano', backing:'pad', steps:2, chords:[0,3,4,0], echo:0.12 },
    forest: { root:57, beat:0.54, scale:PENTATONIC, lead:'harp', backing:'flute', steps:4, chords:[0,2,3,1], echo:0.22 },
    desert: { root:50, beat:0.88, scale:PHRYGIAN, lead:'flute', backing:'drone', steps:1, chords:[0,0,1,0], echo:0.38 },
    mountains: { root:55, beat:0.72, scale:MAJOR, lead:'horn', backing:'strings', steps:2, chords:[0,4,3,0], drum:'march', echo:0.3 },
    cliffs: { root:58, beat:0.56, scale:MINOR, lead:'strings', backing:'bass', steps:3, chords:[0,5,3,4], drum:'pulse', echo:0.14 },
    volcanic: { root:43, beat:0.38, scale:PHRYGIAN, lead:'bass', backing:'strings', steps:4, chords:[0,1,0,4], drum:'heavy', echo:0 },
    snow_plains: { root:72, beat:0.82, scale:PENTATONIC, lead:'bell', backing:'pad', steps:1, chords:[0,2,1,0], echo:0.42 },
    spruce_forest: { root:55, beat:0.7, scale:MINOR, lead:'flute', backing:'strings', steps:2, chords:[0,3,5,0], echo:0.24 },
    mountain_forest: { root:62, beat:0.5, scale:MAJOR, lead:'harp', backing:'horn', steps:4, chords:[0,3,1,4], drum:'pulse', echo:0.18 },
    lake: { root:65, beat:0.74, scale:MAJOR, lead:'mallet', backing:'pad', steps:2, chords:[0,1,3,4], echo:0.32 },
    beach: { root:67, beat:0.4, scale:PENTATONIC, lead:'pluck', backing:'mallet', steps:4, chords:[0,2,3,0], drum:'light', echo:0.08 },
    geysers: { root:63, beat:0.42, scale:[0,2,4,6,8,10], lead:'mallet', backing:'flute', steps:3, chords:[0,2,1,3], drum:'light', echo:0.2 },
    deep_cavern: { root:40, beat:0.92, scale:MINOR, lead:'bell', backing:'drone', steps:1, chords:[0,0,5,0], echo:0.46 },
    ruined_cities: { root:50, beat:0.84, scale:MINOR, lead:'piano', backing:'strings', steps:2, chords:[0,5,3,0], echo:0.36 },
    lush_caves: { root:69, beat:0.58, scale:PENTATONIC, lead:'harp', backing:'mallet', steps:3, chords:[0,1,2,0], echo:0.4 },
    deep_chasms: { root:38, beat:0.96, scale:PHRYGIAN, lead:'bass', backing:'drone', steps:1, chords:[0,1,0,5], echo:0.5 },
    quiet_lakes: { root:61, beat:0.86, scale:MINOR, lead:'mallet', backing:'flute', steps:1, chords:[0,3,5,0], echo:0.45 },
    ash_depths: { root:46, beat:0.62, scale:PHRYGIAN, lead:'horn', backing:'drone', steps:2, chords:[0,1,5,0], drum:'pulse', echo:0.1 },
    caves: { root:45, beat:0.9, scale:[0,2,3,6,7,10], lead:'bell', backing:'drone', steps:1, chords:[0,2,0,4], echo:0.48 },
  };
  // Ten distinct motifs and forms, interpreted through each biome's ensemble.
  const COMPOSITIONS = [
    { motif:[0,2,4,2,1,3,2,0], order:[0,1,2,3], tempo:1, lift:0 },
    { motif:[4,2,1,0,2,3,1,0], order:[0,2,1,3], tempo:1.04, lift:1 },
    { motif:[0,1,3,4,2,0,1,2], order:[0,3,1,2], tempo:0.96, lift:0 },
    { motif:[2,4,5,3,2,1,0,2], order:[1,0,2,3], tempo:1.02, lift:2 },
    { motif:[0,3,2,5,4,2,1,0], order:[0,1,3,2], tempo:0.94, lift:1 },
    { motif:[5,4,2,3,1,2,0,1], order:[2,1,0,3], tempo:1.06, lift:0 },
    { motif:[1,0,2,4,3,5,2,0], order:[0,2,3,1], tempo:0.98, lift:2 },
    { motif:[3,1,0,2,5,4,2,1], order:[3,0,1,2], tempo:1.03, lift:1 },
    { motif:[0,4,3,1,2,5,4,0], order:[1,2,0,3], tempo:0.97, lift:0 },
    { motif:[2,0,1,3,4,2,5,0], order:[2,0,3,1], tempo:1.01, lift:2 },
  ];

  function chooseTrack(biome) {
    const previous = lastTracks.get(biome);
    let index = Math.floor(Math.random() * (previous === undefined ? 10 : 9));
    if (previous !== undefined && index >= previous) index += 1;
    return { biome, index, key: `${biome}:${index}` };
  }

  function noteFrequency(theme, degree, octave = 0) {
    const scale = theme.scale;
    const step = ((degree % scale.length) + scale.length) % scale.length;
    const midi = theme.root + scale[step] + 12 * (Math.floor(degree / scale.length) + octave);
    return 440 * Math.pow(2, (midi - 69) / 12);
  }

  function instrumentSample(type, phase, time) {
    const fundamental = Math.sin(phase);
    if (type === 'piano') return (fundamental + 0.3 * Math.sin(2 * phase) + 0.12 * Math.sin(3 * phase)) * Math.exp(-2.5 * time);
    if (type === 'harp') return (fundamental + 0.25 * Math.sin(3 * phase)) * Math.exp(-4 * time);
    if (type === 'pluck') return (fundamental + 0.4 * Math.sin(2 * phase) + 0.18 * Math.sin(4 * phase)) * Math.exp(-6 * time);
    if (type === 'bell') return fundamental * Math.exp(-2 * time) + 0.4 * Math.sin(2.76 * phase) * Math.exp(-4 * time);
    if (type === 'mallet') return (fundamental + 0.35 * Math.sin(4 * phase)) * Math.exp(-5 * time);
    if (type === 'horn') return 0.65 * fundamental + 0.25 * Math.sin(2 * phase) + 0.1 * Math.sin(3 * phase);
    if (type === 'strings') return 0.6 * fundamental + 0.22 * Math.sin(2.003 * phase) + 0.12 * Math.sin(3 * phase);
    if (type === 'bass') return 0.7 * fundamental + 0.25 * Math.sin(2 * phase);
    if (type === 'pad' || type === 'drone') return 0.55 * fundamental + 0.35 * Math.sin(1.003 * phase);
    return fundamental + 0.08 * Math.sin(2 * phase); // Flute.
  }

  async function musicBuffer(ctx, track) {
    if (musicBuffers.has(track.key)) return musicBuffers.get(track.key);
    const theme = MUSIC_THEMES[track.biome];
    const composition = COMPOSITIONS[track.index];
    const beat = theme.beat * composition.tempo;
    const rate = 16000;
    const buffer = ctx.createBuffer(1, Math.ceil((beat * 64 + 2) * rate), rate);
    const samples = buffer.getChannelData(0);
    const events = [];
    for (let bar = 0; bar < 16; bar += 1) {
      const chord = theme.chords[composition.order[bar % 4]];
      const middle = bar >= 4 && bar < 12;
      const backingVolume = middle ? 0.038 : 0.026;
      const chordNotes = theme.backing === 'drone' ? [0] : [0,2,4];
      for (const interval of chordNotes) events.push({ at:bar*4*beat, duration:beat*3.9, frequency:noteFrequency(theme,chord+interval,-1), type:theme.backing, volume:backingVolume });
      for (let step = 0; step < theme.steps; step += 1) {
        // Breathing space at phrase endings; the middle section answers the motif.
        if (bar % 4 === 3 && step === theme.steps - 1) continue;
        const position = (bar * theme.steps + step + (middle ? composition.lift : 0)) % 8;
        const degree = composition.motif[position] + (middle ? 2 : 0);
        const at = (bar * 4 + step * 4 / theme.steps + (track.index % 2 ? 0.15 : 0)) * beat;
        events.push({ at, duration:beat*(theme.steps === 1 ? 2.8 : 3/theme.steps), frequency:noteFrequency(theme,degree), type:theme.lead, volume:middle ? 0.16 : 0.12 });
      }
      if (theme.drum) {
        const hits = theme.drum === 'heavy' ? [0,1,2,3] : theme.drum === 'march' ? [0,2,3.5] : theme.drum === 'light' ? [1,3] : [0,2];
        for (const hit of hits) events.push({ at:(bar*4+hit)*beat, duration:0.22, frequency:theme.drum === 'light' ? 180 : 65, type:'drum', volume:theme.drum === 'heavy' ? 0.15 : 0.06 });
      }
    }
    for (const event of events) {
      const start = Math.floor(event.at * rate), length = Math.floor(event.duration * rate);
      const echoOffset = Math.floor(beat * 0.75 * rate);
      const attackSeconds = ['horn','strings','pad','drone','flute'].includes(event.type) ? 0.12 : 0.015;
      for (let i = 0; i < length && start + i < samples.length; i += 1) {
        if ((i & 4095) === 0) {
          await new Promise(resolve => setTimeout(resolve, 0));
          if (desiredTrack !== track && (!nextMusic || nextMusic.track !== track)) return null;
        }
        const t = i / rate;
        const attack = Math.min(1, t / attackSeconds);
        const release = Math.min(1, (length - i) / (rate * 0.18));
        const phase = 2 * Math.PI * event.frequency * t;
        const signal = event.type === 'drum' ? Math.sin(phase + 9 * (1 - Math.exp(-18*t))) * Math.exp(-20*t) : instrumentSample(event.type,phase,t);
        const value = signal * attack * release * event.volume;
        samples[start+i] += value;
        if (event.type === theme.lead && theme.echo && start+i+echoOffset < samples.length) samples[start+i+echoOffset] += value * theme.echo;
      }
    }
    for (let i = 0; i < samples.length; i += 1) {
      if ((i & 4095) === 0) {
        await new Promise(resolve => setTimeout(resolve, 0));
        if (desiredTrack !== track && (!nextMusic || nextMusic.track !== track)) return null;
      }
      const fade = Math.min(1, i / (rate * 1.2), (samples.length - 1 - i) / (rate * 2));
      samples[i] = Math.tanh(samples[i]) * fade;
    }
    if (musicBuffers.size >= 2) musicBuffers.delete(musicBuffers.keys().next().value);
    musicBuffers.set(track.key, buffer);
    return buffer;
  }

  function stopMusicVoice(voice, ctx, fade) {
    if (!voice) return;
    voice.gain.gain.cancelScheduledValues(ctx.currentTime);
    voice.gain.gain.setValueAtTime(voice.gain.gain.value, ctx.currentTime);
    voice.gain.gain.linearRampToValueAtTime(0, ctx.currentTime + fade);
    voice.source.stop(ctx.currentTime + fade);
  }

  function updateMusic(biome, active) {
    desiredBiome = active ? (Object.prototype.hasOwnProperty.call(MUSIC_THEMES, biome) ? biome : 'plains') : null;
    if (nextMusic && nextMusic.track.biome !== desiredBiome) nextMusic = null;
    if (!desiredBiome) { desiredTrack = null; pendingMusic = null; }
    if (!unlocked) return;
    const ctx = getContext();
    if (!ctx || (desiredBiome && ctx.state !== 'running')) return;
    if (!desiredBiome) {
      if (music) replaceMusic(ctx, null, null);
      return;
    }
    if (music && music.biome === desiredBiome) {
      desiredTrack = null; pendingMusic = null;
      prepareNextMusic(ctx);
      return;
    }
    if (!music && nextMusic && nextMusic.track.biome === desiredBiome) {
      if (nextMusic.buffer) {
        const ready = nextMusic;
        nextMusic = null;
        replaceMusic(ctx, ready.track, ready.buffer);
      }
      return;
    }
    if (pendingMusic && pendingMusic.biome === desiredBiome) return;
    const request = chooseTrack(desiredBiome);
    desiredTrack = pendingMusic = request;
    musicBuffer(ctx, request).then(buffer => {
      if (pendingMusic !== request) return;
      pendingMusic = null;
      if (buffer && desiredBiome === request.biome && ctx.state === 'running') replaceMusic(ctx, request, buffer);
    }).catch(() => { if (pendingMusic === request) pendingMusic = null; });
  }

  function prepareNextMusic(ctx) {
    if (nextMusic || !music || music.biome !== desiredBiome) return;
    const queued = { track:chooseTrack(music.biome), buffer:null };
    nextMusic = queued;
    musicBuffer(ctx, queued.track).then(buffer => {
      if (nextMusic !== queued) return;
      if (!buffer) { nextMusic = null; return; }
      queued.buffer = buffer;
      if (!music && desiredBiome === queued.track.biome && ctx.state === 'running') updateMusic(desiredBiome,true);
    }).catch(() => { if (nextMusic === queued) nextMusic = null; });
  }

  function replaceMusic(ctx, track, buffer) {
    stopMusicVoice(fadingMusic, ctx, 0);
    fadingMusic = music;
    stopMusicVoice(fadingMusic, ctx, track ? 1.5 : 0.15);
    music = null;
    if (!track) return;
    const source = ctx.createBufferSource();
    const gain = ctx.createGain();
    source.buffer = buffer;
    source.loop = false;
    gain.gain.setValueAtTime(0, ctx.currentTime);
    gain.gain.linearRampToValueAtTime(0.24, ctx.currentTime + 1.5);
    source.connect(gain);
    gain.connect(ctx.destination);
    const voice = { biome:track.biome, source, gain };
    source.onended = () => {
      source.disconnect();
      gain.disconnect();
      if (fadingMusic === voice) fadingMusic = null;
      if (music === voice) {
        music = null;
        if (desiredBiome) updateMusic(desiredBiome, true);
      }
    };
    lastTracks.set(track.biome,track.index);
    music = voice;
    source.start();
    prepareNextMusic(ctx);
  }

  function getContext() {
    if (!audioContext) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return null;
      audioContext = new AudioCtx();
    }
    return audioContext;
  }

  function unlock() {
    unlocked = true;
    const ctx = getContext();
    if (ctx && ctx.state === 'suspended') {
      ctx.resume().then(() => updateMusic(desiredBiome, !!desiredBiome)).catch(() => {});
    } else {
      updateMusic(desiredBiome, !!desiredBiome);
    }
  }

  function withContext(callback) {
    const ctx = getContext();
    if (!ctx || !unlocked) return;
    if (ctx.state === 'suspended') {
      ctx.resume().then(() => callback(ctx));
      return;
    }
    callback(ctx);
  }

  function createNoiseBuffer(ctx) {
    const length = Math.max(1, Math.floor(ctx.sampleRate * 0.12));
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i += 1) data[i] = Math.random() * 2 - 1;
    return buffer;
  }

  function playOscillator(ctx, options) {
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = options.type || 'sine';
    osc.frequency.setValueAtTime(options.from, now);
    if (options.to !== undefined) osc.frequency.exponentialRampToValueAtTime(options.to, now + options.duration);
    gain.gain.setValueAtTime(options.volume || 0.001, now);
    gain.gain.exponentialRampToValueAtTime((options.peak || 0.08), now + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.001, now + options.duration);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + options.duration + 0.02);
  }

  function playNoise(ctx, options) {
    const now = ctx.currentTime;
    const source = ctx.createBufferSource();
    source.buffer = createNoiseBuffer(ctx);
    const filter = ctx.createBiquadFilter();
    filter.type = options.filterType || 'lowpass';
    filter.frequency.setValueAtTime(options.frequency || 900, now);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(options.volume || 0.001, now);
    gain.gain.exponentialRampToValueAtTime(options.peak || 0.05, now + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.001, now + options.duration);
    source.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    source.start(now);
    source.stop(now + options.duration + 0.02);
  }

  function playStep() {
    withContext((ctx) => {
      playNoise(ctx, { duration: 0.08, frequency: 280, peak: 0.035, filterType: 'bandpass' });
      playOscillator(ctx, { type: 'triangle', from: 120, to: 90, duration: 0.07, peak: 0.02 });
    });
  }

  function playJump() {
    withContext((ctx) => {
      playOscillator(ctx, { type: 'square', from: 220, to: 420, duration: 0.12, peak: 0.03 });
    });
  }

  function playSwim() {
    withContext((ctx) => {
      playNoise(ctx, { duration: 0.12, frequency: 600, peak: 0.03, filterType: 'lowpass' });
      playOscillator(ctx, { type: 'sine', from: 260, to: 180, duration: 0.13, peak: 0.02 });
    });
  }

  function playHit() {
    withContext((ctx) => {
      playNoise(ctx, { duration: 0.09, frequency: 900, peak: 0.04, filterType: 'bandpass' });
      playOscillator(ctx, { type: 'square', from: 180, to: 120, duration: 0.08, peak: 0.025 });
    });
  }

  function playBurn() {
    withContext((ctx) => {
      playNoise(ctx, { duration: 0.14, frequency: 1500, peak: 0.03, filterType: 'highpass' });
      playOscillator(ctx, { type: 'sawtooth', from: 260, to: 120, duration: 0.16, peak: 0.025 });
    });
  }

  function playDig() {
    withContext((ctx) => {
      playNoise(ctx, { duration: 0.08, frequency: 700, peak: 0.05, filterType: 'lowpass' });
      playOscillator(ctx, { type: 'triangle', from: 110, to: 80, duration: 0.07, peak: 0.015 });
    });
  }

  Game.audio = {
    unlock,
    updateMusic,
    playStep,
    playJump,
    playSwim,
    playHit,
    playBurn,
    playDig,
  };
})();
