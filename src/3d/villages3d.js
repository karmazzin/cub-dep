(() => {
  const Game = window.CubDep;
  const B = Game.blocks.BLOCK;
  const W = Game.world3d;
  const SIZE = Game.constants3d.CHUNK_SIZE;
  const HALF = 50;
  const HOUSE_TEMPLATES = {};
  const PROFESSIONS = ['elder', 'guard', 'animal_farmer', 'crop_farmer', 'merchant', 'mason', 'builder', 'lumberjack'];
  const COLORS = [0xb88947, 0x687c94, 0x7c9b50, 0x529753, 0x9671b0, 0x8c8a82, 0xcb884b, 0x926a43];
  // Structural variants shared by the profession catalogs; work yards and
  // interior fittings identify the profession independently of the variant.
  const SHAPES = [
    [7, 7, 'gable', 0, 2], [9, 7, 'gable', 1, 3],
    [7, 9, 'hip', 0, 2], [9, 9, 'hip', 1, 3],
    [11, 7, 'gable', 2, 2], [7, 8, 'flat', 1, 3],
    [8, 7, 'hip', 2, 2], [10, 8, 'gable', 0, 3],
    [8, 9, 'flat', 2, 3], [11, 9, 'hip', 1, 2],
  ];
  PROFESSIONS.forEach((profession, p) => {
    HOUSE_TEMPLATES[profession] = SHAPES.map((shape, index) => ({
      id: `${profession}-${index}`, profession, variantIndex: index,
      w: shape[0], d: shape[1], roof: shape[2], porch: shape[3], windows: shape[4],
      wall: p === 1 || p === 5 ? B.STONE : (p === 7 ? B.WOOD : B.PLANK),
      roofBlock: p === 5 ? B.STONE : (p === 7 ? B.SPRUCE_WOOD : B.PLANK),
    }));
  });

  function roll(seed, text) {
    let h = (seed ^ 2166136261) >>> 0;
    for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619) >>> 0;
    return h >>> 0;
  }

  function key(x, z) { return `${x},${z}`; }

  function planVillage(seed, village, height) {
    if (village.homes) return village;
    const rawHeight = height, heightCache = new Map();
    height = (x, z) => {
      const k = key(x, z);
      if (!heightCache.has(k)) heightCache.set(k, rawHeight(x, z));
      return heightCache.get(k);
    };
    village.heightAt = height;
    village.radius = 76;
    village.half = HALF;
    village.centerY = height(village.x, village.z);
    village.paths = new Map();
    village.gates = [-1, 1].map(side => ({ x: village.x + side * HALF, z: village.z, side }));
    const street = [];
    for (let x = -HALF; x <= HALF; x++) street.push({ x, y: height(village.x + x, village.z) });
    // Raise dips toward adjacent high ground, producing supported one-block steps.
    for (let i = 1; i < street.length; i++) street[i].y = Math.max(street[i].y, street[i - 1].y - 1);
    for (let i = street.length - 2; i >= 0; i--) street[i].y = Math.max(street[i].y, street[i + 1].y - 1);
    for (const point of street) if (Math.abs(point.x) <= 6) point.y = village.centerY;
    for (let i = 1; i < street.length; i++) street[i].y = Math.max(street[i].y, street[i - 1].y - 1);
    for (let i = street.length - 2; i >= 0; i--) street[i].y = Math.max(street[i].y, street[i + 1].y - 1);
    village.centerY = Math.max(...street.filter(p => Math.abs(p.x) <= 6).map(p => p.y));
    for (const point of street) if (Math.abs(point.x) <= 6) point.y = village.centerY;
    for (let i = 1; i < street.length; i++) street[i].y = Math.max(street[i].y, street[i - 1].y - 1);
    for (let i = street.length - 2; i >= 0; i--) street[i].y = Math.max(street[i].y, street[i + 1].y - 1);
    for (const point of street) for (let dz = 0; dz < 2; dz++) village.paths.set(key(point.x, dz), { kind: 'path', y: point.y });
    const perimeter = [];
    for (let x = -HALF; x < HALF; x++) perimeter.push({ x, z: -HALF });
    for (let z = -HALF; z < HALF; z++) perimeter.push({ x: HALF, z });
    for (let x = HALF; x > -HALF; x--) perimeter.push({ x, z: HALF });
    for (let z = HALF; z > -HALF; z--) perimeter.push({ x: -HALF, z });
    const anchors = [];
    perimeter.forEach((p, i) => {
      p.y = height(village.x + p.x, village.z + p.z);
      if (Math.abs(p.x) === HALF && Math.abs(p.z) <= 2) {
        p.y = village.paths.get(key(p.x, 0)).y; anchors.push({ i, y: p.y });
      }
    });
    const count = perimeter.length;
    for (let i = 0; i < count * 2; i++) { const p = perimeter[i % count]; p.y = Math.max(p.y, perimeter[(i + count - 1) % count].y - 1); }
    for (let i = count * 2 - 1; i >= 0; i--) { const p = perimeter[i % count]; p.y = Math.max(p.y, perimeter[(i + 1) % count].y - 1); }
    village.fenceHeights = new Map();
    perimeter.forEach((p, i) => {
      const ceiling = Math.min(...anchors.map(a => a.y + Math.min(Math.abs(i - a.i), count - Math.abs(i - a.i))));
      village.fenceHeights.set(key(p.x, p.z), Math.min(p.y, ceiling));
    });
    village.homes = village.residents.slice(0, 10).map((resident, i) => {
      const profession = HOUSE_TEMPLATES[resident.profession] ? resident.profession : 'builder';
      const variant = roll(seed, `${village.id}:${resident.id}`) % 10;
      const home = { ...HOUSE_TEMPLATES[profession][variant], id: `home-${resident.id}`, ownerId: resident.id,
        x: -40 + (i % 5) * 18, z: i < 5 ? -30 : 22, door: i < 5 ? 'south' : 'north' };
      home.y = 2;
      for (let dz = 0; dz < home.d; dz++) for (let dx = 0; dx < home.w; dx++) home.y = Math.max(home.y, height(village.x + home.x + dx, village.z + home.z + dz));
      home.doorX = home.x + Math.floor(home.w / 2);
      home.doorZ = home.door === 'south' ? home.z + home.d - 1 : home.z;
      const nearSquare = Math.abs(home.doorX) <= 6;
      const targetY = nearSquare ? village.centerY : village.paths.get(key(home.doorX, 0)).y;
      const startZ = home.doorZ + (home.door === 'south' ? 1 : -1) * Math.max(1, home.porch);
      const endDistance = nearSquare ? 7 : 0;
      const firstZ = home.doorZ + (home.door === 'south' ? 1 : -1);
      for (let z = Math.min(0, firstZ); z <= Math.max(0, firstZ); z++) {
        const t = Math.max(0, Math.min(1, (Math.abs(z) - endDistance) / Math.max(1, Math.abs(startZ) - endDistance)));
        const y = Math.round(targetY + (home.y - targetY) * t);
        for (let dx = 0; dx < 2; dx++) village.paths.set(key(home.doorX + dx, z), { kind: 'path', y });
      }
      resident.homeId = home.id;
      resident.variantIndex = variant;
      resident.color = COLORS[PROFESSIONS.indexOf(profession)];
      home.workX = home.x + 3;
      home.workZ = i < 5 ? -39 : 39;
      home.workStandZ = home.workZ + (i < 5 ? -4 : 4);
      home.workY = height(village.x + home.workX, village.z + home.workStandZ);
      const sideX = home.x - 2;
      const frontZ = startZ + (home.door === 'south' ? 1 : -1);
      const frontY = village.paths.get(key(home.doorX, frontZ)).y;
      for (let x = sideX; x <= home.doorX; x++) for (let lane = 0; lane < 2; lane++) village.paths.set(key(x, frontZ + lane * (home.door === 'south' ? 1 : -1)), { kind: 'path', y: frontY });
      for (let z = Math.min(frontZ, home.workStandZ); z <= Math.max(frontZ, home.workStandZ); z++) {
        const t = Math.abs(z - frontZ) / Math.abs(home.workStandZ - frontZ);
        for (let lane = 0; lane < 2; lane++) village.paths.set(key(sideX + lane, z), { kind: 'path', y: Math.round(frontY + (home.workY - frontY) * t) });
      }
      for (let x = sideX; x <= home.workX; x++) for (let lane = 0; lane < 2; lane++) village.paths.set(key(x, home.workStandZ + lane * (i < 5 ? -1 : 1)), { kind: 'path', y: home.workY });
      return home;
    });
    const storage = { ...HOUSE_TEMPLATES.merchant[0], id: 'storage', ownerId: null, x: 24, z: -14, door: 'south', doorX: 27, doorZ: -8, y: 2 };
    for (let dz = 0; dz < storage.d; dz++) for (let dx = 0; dx < storage.w; dx++) storage.y = Math.max(storage.y, height(village.x + storage.x + dx, village.z + storage.z + dz));
    village.storage = storage;
    village.buildings = village.homes.concat(storage);
    const streetY = village.paths.get(key(storage.doorX, 0)).y;
    for (let z = -7; z <= 0; z++) for (let dx = 0; dx < 2; dx++) village.paths.set(key(storage.doorX + dx, z), { kind: 'path', y: Math.round(streetY + (storage.y - streetY) * Math.abs(z) / 7) });
    return village;
  }

  function roofY(home, dx, dz) {
    const edge = Math.max(0, Math.min(dx, home.w - 1 - dx, dz, home.d - 1 - dz));
    if (home.roof === 'flat') return home.y + 4;
    if (home.roof === 'hip') return home.y + 4 + Math.min(3, edge);
    const side = Math.max(0, Math.min(dz, home.d - 1 - dz));
    return home.y + 4 + Math.min(3, side);
  }

  function getCell(village, x, z) {
    const lx = x - village.x, lz = z - village.z;
    if (Math.abs(lx) > HALF || Math.abs(lz) > HALF) return null;
    for (const home of village.buildings || village.homes || []) {
      const dx = lx - home.x, dz = lz - home.z;
      if (dx >= 0 && dx < home.w && dz >= 0 && dz < home.d) return { kind: 'home', home, dx, dz, y: home.y };
      if (dx >= -1 && dx <= home.w && dz >= -1 && dz <= home.d) {
        const path = village.paths.get(key(lx, lz));
        return { kind: 'roof', home, dx, dz, y: home.y, walkY: path ? path.y : null };
      }
      const porchZ = home.door === 'south' ? home.doorZ + 1 : home.doorZ - 1;
      if (home.porch && Math.abs(lx - home.doorX) <= 2 && Math.abs(lz - porchZ) < home.porch) return { kind: 'porch', home, y: home.y };
      if (lx >= home.x && lx < home.x + home.w && Math.abs(lz - home.workZ) <= 3) return { kind: 'work', home, y: village.heightAt(x, z), lx, lz };
    }
    if (Math.abs(lx) === HALF && Math.abs(lz) <= 2) return { kind: 'gate', y: village.paths.get(key(lx, 0)).y, lx, lz };
    if (Math.abs(lx) === HALF || Math.abs(lz) === HALF) return { kind: 'fence', y: village.fenceHeights.get(key(lx, lz)), lx, lz };
    if (Math.abs(lx) <= 6 && Math.abs(lz) <= 6) return { kind: 'plaza', y: village.centerY };
    return village.paths.get(key(lx, lz)) || null;
  }

  function projectedXZ(world, x, z) {
    return { x: x - (world.cavernFallProjectionX || 0), z: z - (world.cavernFallProjectionZ || 0) };
  }

  function protectedCell(world, x, y, z) {
    const p = projectedXZ(world, x, z);
    const ck = `${Math.floor(p.x / SIZE)},${Math.floor(y / SIZE)},${Math.floor(p.z / SIZE)}`;
    return !!((world.modifiedChunks && world.modifiedChunks.has(ck)) || (world.savedChunks && world.savedChunks.has(ck)));
  }

  function write(state, x, y, z, block) {
    if (protectedCell(state.world, x, y, z)) return;
    W.setBlock3D(state, x, y, z, block);
  }

  function volumeReady(state, x, z, low, high) {
    const p = projectedXZ(state.world, x, z);
    for (let y = Math.max(1, low); y <= Math.min(state.world.h - 2, high); y += 1) {
      if (!W.isBlockChunkLoaded3D(state.world, p.x, y, p.z)) return false;
    }
    return true;
  }

  function surface(state, x, z, y, block, ground, clearHeight) {
    for (let fy = Math.max(1, ground); fy < y; fy++) write(state, x, fy, z, B.DIRT);
    write(state, x, y, z, block);
    for (let fy = y + 1; fy <= Math.min(state.world.h - 2, Math.max(y + clearHeight, ground + 3)); fy++) write(state, x, fy, z, B.AIR);
  }

  function decorateCell(state, village, x, z) {
    const cell = getCell(village, x, z);
    if (!cell) return true;
    const ground = village.heightAt(x, z);
    let low = Math.min(ground, cell.y), high = Math.max(ground + 3, cell.y + 8);
    if (cell.kind === 'roof') {
      high = roofY(cell.home, cell.dx, cell.dz);
      low = cell.walkY === null ? high : Math.min(ground, cell.walkY);
    }
    if (!volumeReady(state, x, z, low, high)) {
      if (Game.generation3d && Game.generation3d.queueStructureColumn3D) Game.generation3d.queueStructureColumn3D(state, x, z, low, high);
      return false;
    }
    const p = projectedXZ(state.world, x, z);
    const player = state.player;
    if (!state.world.preparingColumn && player && Math.hypot(player.x - (p.x + 0.5), player.z - (p.z + 0.5)) < 3 && player.y >= low - 2 && player.y <= high + 2) return false;
    state.world.suppressChunkModification = (state.world.suppressChunkModification || 0) + 1;
    try {
      if (cell.kind === 'roof') {
        if (cell.walkY !== null) surface(state, x, z, cell.walkY, B.PATH, ground, 3);
        write(state, x, high, z, cell.home.roofBlock);
      } else if (cell.kind === 'home') {
        const { home, dx, dz } = cell;
        surface(state, x, z, home.y, B.PLANK, ground, 8);
        const edge = dx === 0 || dx === home.w - 1 || dz === 0 || dz === home.d - 1;
        const door = dx === Math.floor(home.w / 2) && dz === (home.door === 'south' ? home.d - 1 : 0);
        if (edge) {
          for (let dy = 1; dy <= 3; dy++) {
            const window = !door && dy === 2 && ((dx > 0 && dx < home.w - 1 && dx % home.windows === 0) || (dz > 0 && dz < home.d - 1 && dz % home.windows === 0));
            write(state, x, home.y + dy, z, (door && dy <= 2) || window ? B.AIR : home.wall);
          }
        } else {
          if (home.ownerId && dx === 2 && dz === 2) write(state, x, home.y + 1, z, B.PILLOW);
          if (dx === home.w - 3 && dz === home.d - 3) write(state, x, home.y + 1, z, B.CHEST);
        }
        write(state, x, roofY(home, dx, dz), z, home.roofBlock);
      } else if (cell.kind === 'gate') {
        surface(state, x, z, cell.y, B.PATH, ground, 4);
        if (Math.abs(cell.lz) === 2) for (let dy = 1; dy <= 3; dy++) write(state, x, cell.y + dy, z, B.WOOD);
        write(state, x, cell.y + 4, z, B.WOOD);
      } else if (cell.kind === 'fence') {
        surface(state, x, z, cell.y, B.DIRT, ground, 3);
        write(state, x, cell.y + 1, z, B.WOOD);
        write(state, x, cell.y + 2, z, (cell.lx + cell.lz) % 4 === 0 ? B.WOOD : B.PLANK);
      } else if (cell.kind === 'work') {
        const profession = cell.home.profession;
        surface(state, x, z, cell.y, profession === 'mason' ? B.STONE : B.DIRT, ground, 3);
        const dx = cell.lx - cell.home.x, dz = cell.lz - cell.home.workZ;
        if (profession === 'crop_farmer' && dx % 3 !== 0 && dz % 2 === 0) write(state, x, cell.y + 1, z, B.MOSS);
        if (profession === 'animal_farmer' && (dx === 0 || dx === cell.home.w - 1 || Math.abs(dz) === 3) && !(dx === 3 && dz === (cell.home.door === 'south' ? 3 : -3))) write(state, x, cell.y + 1, z, B.WOOD);
        if (profession === 'lumberjack' && dx % 3 === 0 && Math.abs(dz) <= 1) for (let dy = 1; dy <= 2; dy++) write(state, x, cell.y + dy, z, B.WOOD);
        if (profession === 'merchant' && dz === 0 && dx > 1 && dx < cell.home.w - 2) write(state, x, cell.y + 1, z, dx === 3 ? B.CHEST : B.PLANK);
        if ((profession === 'guard' || profession === 'builder' || profession === 'elder') && (dx === 0 || dx === cell.home.w - 1) && Math.abs(dz) === 2) for (let dy = 1; dy <= 3; dy++) write(state, x, cell.y + dy, z, B.WOOD);
      } else {
        surface(state, x, z, cell.y, cell.kind === 'porch' ? B.PLANK : B.PATH, ground, 3);
      }
    } finally { state.world.suppressChunkModification -= 1; }
    return true;
  }

  Game.villages3d = { HOUSE_TEMPLATES, PROFESSIONS, planVillage, getCell, decorateCell, volumeReady, protectedCell, write, surface };
})();
