(() => {
  const BIOME_LABELS = {
    ruined_cities: 'Разрушенные города', lush_caves: 'Пышные пещеры',
    deep_chasms: 'Бездонные разломы', quiet_lakes: 'Тихие озёра', ash_depths: 'Пепельные глубины',
  };
  const names = Object.keys(BIOME_LABELS);
  const layouts = new Map();
  const columns = new Map();
  function hash(seed, x, z) {
    let n = (seed | 0) + Math.imul(x, 374761393) + Math.imul(z, 668265263);
    n = Math.imul(n ^ (n >>> 13), 1274126177);
    return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
  }
  function noise(seed, x, z) {
    const ix = Math.floor(x), iz = Math.floor(z);
    const fx = x - ix, fz = z - iz;
    const u = fx * fx * (3 - 2 * fx), v = fz * fz * (3 - 2 * fz);
    const a = hash(seed, ix, iz), b = hash(seed, ix + 1, iz);
    const c = hash(seed, ix, iz + 1), d = hash(seed, ix + 1, iz + 1);
    return a + (b - a) * u + (c - a + (d - c - b + a) * u) * v;
  }
  function biomeAt(seed, x, z) {
    const cx = Math.floor(x / 240), cz = Math.floor(z / 240);
    let closest = Infinity, biome = 0;
    for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
      const gx = cx + dx, gz = cz + dz;
      const px = (gx + 0.2 + hash(seed + 701, gx, gz) * 0.6) * 240;
      const pz = (gz + 0.2 + hash(seed + 709, gx, gz) * 0.6) * 240;
      const distance = (px - x) ** 2 + (pz - z) ** 2;
      if (distance < closest) { closest = distance; biome = Math.floor(hash(seed + 719, gx, gz) * 5); }
    }
    return names[biome];
  }
  function getStructures(seed, world) {
    const key = `${seed}:${world.w}:${world.h}:${world.d}`;
    if (layouts.has(key)) return layouts.get(key);
    const result = [];
    // One candidate per large district, never a world scan during voxel sampling.
    for (let gz = 0; gz < Math.ceil(world.d / 768); gz++) for (let gx = 0; gx < Math.ceil(world.w / 768); gx++) {
      const x = gx * 768 + 120 + Math.floor(hash(seed + 751, gx, gz) * 450);
      const z = gz * 768 + 120 + Math.floor(hash(seed + 757, gx, gz) * 450);
      if (x + 55 >= world.w || z + 55 >= world.d || world.h < 75) continue;
      const type = (gx + gz) % 2 === 0 ? 'giant_gates' : 'ancient_hall';
      result.push(Object.freeze({ id: `underground:${type}:${gx}:${gz}`, type, x, y: 16, z,
        name: type === 'giant_gates' ? 'Врата исполинов' : 'Древний зал',
        radius: type === 'giant_gates' ? 34 : 49, height: type === 'giant_gates' ? 45 : 25 }));
    }
    if (layouts.size >= 4) layouts.delete(layouts.keys().next().value);
    layouts.set(key, Object.freeze(result));
    return layouts.get(key);
  }
  function stone(seed, x, y, z, B) {
    const n = hash(seed + y * 19, x, z);
    return n < 0.1 ? B.BASALT : n < 0.28 ? B.DEEPSTONE : n < 0.43 ? B.PILLAR : B.STONE;
  }
  function monument(seed, s, x, y, z, B) {
    const dx = x - s.x, dy = y - s.y, dz = z - s.z;
    if (dy <= 0) return dy < -2 ? B.STONE : stone(seed, x, y, z, B);
    if (s.type === 'giant_gates') {
      const ax = Math.abs(dx), az = Math.abs(dz), limb = Math.abs(ax - 13);
      let solid = false;
      // Stepped plinths, two separate feet and legs, tapered torso and neck.
      if (dy <= 3) solid = limb <= 7 && az <= 7;
      else if (dy <= 6) solid = (Math.abs(ax - 10) <= 2 || Math.abs(ax - 16) <= 2) && dz >= -5 && dz <= 3;
      else if (dy <= 19) solid = (Math.abs(ax - 10) <= 1 || Math.abs(ax - 16) <= 1) && az <= 2;
      else if (dy <= 29) solid = limb <= (dy < 23 ? 4 : 5) && az <= 3;
      else if (dy <= 31) solid = limb <= 2 && az <= 2;
      else if (dy <= 37) {
        solid = limb <= 3 && az <= 3;
        // Brow, nose, chin and recessed paired eyes on the front face.
        if (dz === -4 && ((dy === 35 && limb <= 3) || (limb === 0 && dy >= 33 && dy <= 35) || (dy === 32 && limb <= 2))) solid = true;
        if (dz === -3 && dy === 34 && limb === 2) solid = false;
      }
      // Inner arms rise from broad shoulders until the two hands touch.
      if (dy >= 27 && dy <= 44) {
        const armX = 8 * (44 - dy) / 17;
        if (Math.abs(ax - armX) <= 1.8 && az <= 2) solid = true;
      }
      // Outer upper arms and forearms hang alongside the bodies.
      if (dy >= 18 && dy <= 28 && Math.abs(ax - (dy >= 24 ? 19 : 20)) <= 1 && az <= 2) solid = true;
      // Belt, carved robe folds and shoulder trim add a readable human silhouette.
      if (dy === 22 && limb <= 5 && az <= 3) solid = true;
      if (solid) return dy === 22 || (dy < 29 && dy > 23 && dz === -3 && dx % 3 === 0) ? B.PILLAR : stone(seed, x, y, z, B);
      return B.AIR;
    }
    const r = Math.sqrt((dx / 42) ** 2 + (dz / 32) ** 2);
    // Four axial entrances pass through the seating and outer arcade.
    const entrance = (Math.abs(dx) <= 3 || Math.abs(dz) <= 3) && r > 0.5 && dy <= 6;
    if (entrance) return B.AIR;
    if (r <= 0.52) return B.AIR;
    if (r < 0.94 && dy <= Math.floor((r - 0.5) * 42)) return stone(seed, x, y, z, B);
    if (r >= 0.94 && r <= 1.04 && dy <= 24) {
      const angle = Math.atan2(dz / 32, dx / 42);
      const arc = ((angle / (Math.PI * 2) * 20) % 1 + 1) % 1;
      const level = (dy - 1) % 9;
      const archHole = level < 6 && Math.abs(arc - 0.5) < (level < 4 ? 0.32 : 0.22);
      const brokenTop = dy > 20 && hash(seed + 811, Math.floor(angle * 9), 0) < 0.35;
      if (!archHole && !brokenTop) return stone(seed, x, y, z, B);
    }
    return B.AIR;
  }
  function column(seed, x, z, world) {
    const key = `${seed}:${world.w}:${world.h}:${world.d}:${x}:${z}`;
    if (columns.has(key)) return columns.get(key);
    const biome = biomeAt(seed, x, z);
    let floor = 13 + Math.floor(noise(seed + 4101, x / 45, z / 45) * 8);
    const ceiling = Math.min(world.h - 2, 87 + Math.floor(noise(seed + 4103, x / 70, z / 70) * 18));
    const wet = noise(seed + 823, x / 32, z / 32);
    if (biome === 'lush_caves' && wet < 0.25) floor = 13;
    if (biome === 'ruined_cities') floor = 16;
    if (biome === 'quiet_lakes') floor = wet < 0.62 ? 9 + Math.floor(wet * 8) : 18;
    if (biome === 'deep_chasms') floor = 4 + Math.floor(Math.min(1, Math.abs(Math.sin(x / 37 + noise(seed + 827, x / 110, z / 70) * 5)) * 2) * 26);
    let lavaTop = -1;
    if (biome === 'ash_depths') {
      const gx = Math.floor(x / 32), gz = Math.floor(z / 32);
      if (hash(seed + 871, gx, gz) < 0.6) {
        const px = gx * 32 + 10 + Math.floor(hash(seed + 877, gx, gz) * 12);
        const pz = gz * 32 + 10 + Math.floor(hash(seed + 881, gx, gz) * 12);
        const radius = 3 + hash(seed + 883, gx, gz) * 3;
        const distance = Math.hypot(x - px, z - pz);
        // Keep small basins within ash terrain, with a dry retaining rim.
        if (distance <= radius + 2
          && biomeAt(seed, px - 9, pz) === 'ash_depths'
          && biomeAt(seed, px + 9, pz) === 'ash_depths'
          && biomeAt(seed, px, pz - 9) === 'ash_depths'
          && biomeAt(seed, px, pz + 9) === 'ash_depths') {
          const level = 12 + Math.floor(noise(seed + 4101, px / 45, pz / 45) * 8);
          if (distance <= radius) {
            lavaTop = level;
            floor = level - (distance > radius - 1 ? 1 : 2);
          } else floor = Math.max(floor, level + 1);
        }
      }
    }
    const structure = getStructures(seed, world).find(s => Math.abs(s.x - x) <= s.radius && Math.abs(s.z - z) <= s.radius);
    const value = { biome, floor, ceiling, wet, lavaTop, structure, random: hash(seed + 829, x, z) };
    if (columns.size >= 8192) columns.delete(columns.keys().next().value);
    columns.set(key, value);
    return value;
  }
  function blockAt(seed, x, y, z, world, B) {
    if (y <= 0 || y >= world.h - 1 || x <= 0 || z <= 0 || x >= world.w - 1 || z >= world.d - 1) return B.BEDROCK;
    const c = column(seed, x, z, world), floor = c.floor;
    if (y >= c.ceiling) return y === c.ceiling && c.biome === 'lush_caves' && c.random < 0.6 ? B.MOSS : B.STONE;
    if (c.structure) return monument(seed, c.structure, x, y, z, B);
    if (y <= floor) {
      if (y === floor && c.biome === 'lush_caves') return c.random < 0.78 ? B.MOSS : B.MUSHROOM_SOIL;
      if (y === floor && c.biome === 'ash_depths') return B.ASH;
      if (c.biome === 'ash_depths' && y >= floor - 3) return B.ASH_STONE;
      return y < 7 ? B.DEEPSTONE : B.STONE;
    }
    if (c.biome === 'quiet_lakes' && y <= 17) return B.WATER;
    if (c.biome === 'ash_depths' && y <= c.lavaTop) return B.LAVA;
    if (c.biome === 'lush_caves' && c.wet < 0.25 && y <= 15) return B.WATER;
    if (c.biome === 'lush_caves') {
      const mx = Math.floor(x / 13), mz = Math.floor(z / 13);
      const ux = x - mx * 13 - 6, uz = z - mz * 13 - 6;
      const anchor = column(seed, mx * 13 + 6, mz * 13 + 6, world);
      const mushroomFloor = anchor.floor;
      const species = Math.floor(hash(seed + 841, mx, mz) * 3);
      const stem = species === 0 ? B.GLOW_MUSHROOM_STEM : species === 1 ? B.WHITE_MUSHROOM_STEM : B.FLY_AGARIC_STEM;
      const cap = species === 0 ? B.GLOW_MUSHROOM_CAP : species === 1 ? B.WHITE_MUSHROOM_CAP : B.FLY_AGARIC_CAP;
      // Every cap uses the same anchored stem; skip lakes, biome edges and monument clearings.
      if (anchor.biome === 'lush_caves' && !anchor.structure && anchor.wet >= 0.25 && hash(seed + 839, mx, mz) < 0.5) {
        if (ux === 0 && uz === 0 && y <= mushroomFloor + 3) return stem;
        if (Math.abs(ux) <= 2 && Math.abs(uz) <= 2 && y === mushroomFloor + 4) return cap;
      }
      if (y === floor + 1 && c.random < 0.12 && c.wet >= 0.25) return c.random < 0.04 ? B.SMALL_GLOW_MUSHROOM : c.random < 0.08 ? B.SMALL_WHITE_MUSHROOM : B.SMALL_FLY_AGARIC;
      const length = 3 + Math.floor(c.random * 9);
      if (c.random > 0.93 && y < c.ceiling && y >= c.ceiling - length) return y === c.ceiling - length ? B.GLOW_BERRIES : B.CAVE_VINE;
    }
    if (c.biome === 'ruined_cities') {
      const gx = Math.floor(x / 24), gz = Math.floor(z / 24), ux = x - gx * 24, uz = z - gz * 24;
      const height = 9 + Math.floor(hash(seed + 853, gx, gz) * 18);
      if (ux >= 4 && ux <= 20 && uz >= 4 && uz <= 20 && y <= floor + height) {
        const dy = y - floor;
        const wall = ux === 4 || ux === 20 || uz === 4 || uz === 20;
        const door = ((Math.abs(ux - 12) <= 1 && (uz === 4 || uz === 20)) || (Math.abs(uz - 12) <= 1 && (ux === 4 || ux === 20))) && dy <= 4;
        const window = dy % 7 >= 3 && dy % 7 <= 5 && ((wall && ux % 5 === 2) || (wall && uz % 5 === 2));
        const damage = dy > height - 4 && hash(seed + 859, x, z) < 0.4;
        if (!door && !window && !damage && (wall || (dy % 7 === 0 && ux < 18 && uz < 18 && !(ux < 8 && uz < 8)))) return stone(seed, x, y, z, B);
      }
      if (y === floor + 1 && c.random < 0.025) return B.DEEPSTONE;
    }
    const px = Math.floor(x / 41), pz = Math.floor(z / 41);
    if (hash(seed + 863, px, pz) < 0.18 && Math.hypot(x - px * 41 - 20, z - pz * 41 - 20) <= 2) return c.biome === 'lush_caves' && c.random < 0.7 ? B.MOSS : B.STONE;
    return B.AIR;
  }
  const api = { BIOME_LABELS, biomeAt, blockAt, getStructures };
  if (typeof window !== 'undefined') window.CubDep.underground3d = api;
  else globalThis.CubDepUnderground = api;
})();
