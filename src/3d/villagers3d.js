(() => {
  const Game = window.CubDep;
  const V = Game.villages3d;
  const W = Game.world3d;
  const B = Game.blocks.BLOCK;
  const LABELS = { elder: 'Староста', guard: 'Стражник', animal_farmer: 'Животновод', crop_farmer: 'Растениевод', merchant: 'Торговец', mason: 'Каменщик', builder: 'Строитель', lumberjack: 'Лесоруб' };

  function active(state, x, z) {
    if (!state.player) return false;
    const radius = (Game.constants3d.getChunkRenderDistanceValue(state.worldMeta) + 1) * 16;
    return Math.hypot(x - state.player.x, z - state.player.z) <= radius;
  }

  function safe(state, x, y, z) {
    x = Math.floor(x); z = Math.floor(z); y = Math.round(y);
    for (let dy = -1; dy <= 1; dy++) if (!W.isBlockChunkLoaded3D(state.world, x, y + dy, z)) return false;
    const floor = W.getBlock3D(state, x, y - 1, z);
    if (!W.isSolidBlock3D(floor)) return false;
    for (let dy = 0; dy <= 1; dy++) {
      const b = W.getBlock3D(state, x, y + dy, z);
      if (W.isSolidBlock3D(b) || b === B.WATER || b === B.HOT_WATER || b === B.LAVA || b === B.VOLCANIC_LAVA) return false;
    }
    return true;
  }

  function homePoint(village, home) {
    return { x: village.x + home.doorX + 0.5, y: home.y + 1,
      z: village.z + home.doorZ + (home.door === 'south' ? -1 : 1) + 0.5 };
  }

  function ready(state, village, home) {
    // All roof and floor cells must exist; a single completed column is not a house.
    for (let dz = 0; dz < home.d; dz++) for (let dx = 0; dx < home.w; dx++) {
      const x = village.x + home.x + dx, z = village.z + home.z + dz;
      if (!W.isBlockChunkLoaded3D(state.world, x, home.y + 7, z)) return false;
      if (!W.isSolidBlock3D(W.getBlock3D(state, x, home.y, z))) return false;
      let roof = false;
      for (let y = home.y + 4; y <= home.y + 7; y++) if (W.isSolidBlock3D(W.getBlock3D(state, x, y, z))) roof = true;
      if (!roof) return false;
    }
    const point = homePoint(village, home);
    return safe(state, point.x, point.y, point.z);
  }

  function navY(village, x, z) {
    const cell = V.getCell(village, x, z);
    if (cell && cell.kind === 'roof') return cell.walkY === null ? null : cell.walkY + 1;
    if (!cell || !['home', 'path', 'plaza', 'porch', 'gate'].includes(cell.kind)) return null;
    return cell.y + 1;
  }

  function route(state, village, resident, target) {
    const sx = Math.floor(resident.x), sz = Math.floor(resident.z);
    const tx = Math.floor(target.x), tz = Math.floor(target.z);
    const start = `${sx},${sz}`, goal = `${tx},${tz}`;
    const queue = [{ x: sx, z: sz, y: resident.y }], seen = new Map([[start, null]]);
    let found = false;
    for (let i = 0; i < queue.length && i < 5000; i++) {
      const cur = queue[i], ck = `${cur.x},${cur.z}`;
      if (ck === goal) { found = true; break; }
      for (const [dx, dz] of [[1, 0], [0, 1], [-1, 0], [0, -1]]) {
        const x = cur.x + dx, z = cur.z + dz, key = `${x},${z}`;
        if (seen.has(key)) continue;
        const y = navY(village, x, z);
        if (y === null || Math.abs(y - cur.y) > 1 || !safe(state, x, y, z)) continue;
        seen.set(key, cur); queue.push({ x, z, y });
      }
    }
    if (!found) return [];
    const result = [];
    let p = { x: tx, z: tz, y: target.y };
    while (`${p.x},${p.z}` !== start) {
      result.push({ x: p.x + 0.5, z: p.z + 0.5, y: navY(village, p.x, p.z) });
      p = seen.get(`${p.x},${p.z}`);
    }
    return result.reverse();
  }

  function updateVillagers3D(state, dt) {
    if (!state || !state.world || !state.worldMeta || state.worldMeta.currentDimension === 'underground') return;
    if (state.world.w === 1 || state.world.d === 1) return;
    if (!state.entities) state.entities = {};
    if (!Array.isArray(state.entities.villagers)) state.entities.villagers = [];
    const residents = state.entities.villagers;
    const villages = Game.generation3d.getVillages3D(state);
    state.world.villagerSpawnTimer = (state.world.villagerSpawnTimer || 0) - dt;
    if (state.world.villagerSpawnTimer <= 0) {
      state.world.villagerSpawnTimer = 0.5;
      const live = new Set(residents.map(r => r.id));
      for (const village of villages) for (const [i, person] of village.residents.entries()) {
        const id = `villager-${village.id}-${person.id}`;
        if (live.has(id)) continue;
        const home = village.homes && village.homes.find(h => h.ownerId === person.id);
        if (!home) continue;
        const point = homePoint(village, home);
        if (!active(state, point.x, point.z) || !ready(state, village, home)) continue;
        residents.push({ ...point, id, homeId: home.id, villageId: village.id,
          profession: person.profession, name: LABELS[person.profession], roleLabel: 'Житель',
          color: person.color, villageColor: village.color, route: [], pause: 0.5 + i * 0.1,
          stage: 0, sleeping: false, night: false, vx: 0, vz: 0, yaw: 0 });
        live.add(id);
      }
    }
    const night = state.worldMeta.dayTime >= 660 && state.worldMeta.dayTime < 960;
    const step = Math.max(0, Math.min(0.05, dt));
    for (const resident of residents) {
      resident.vx = 0; resident.vz = 0;
      if (!active(state, resident.x, resident.z) || !safe(state, resident.x, resident.y, resident.z)) continue;
      const village = villages.find(v => v.id === resident.villageId);
      const home = village && village.homes.find(h => h.id === resident.homeId);
      if (!home) continue;
      const homeTarget = homePoint(village, home);
      const workTarget = { x: village.x + home.workX + 0.5, z: village.z + home.workStandZ + 0.5, y: home.workY + 1 };
      resident.working = !night && Math.hypot(resident.x - workTarget.x, resident.z - workTarget.z) < 0.15;
      if (resident.night !== night) { resident.night = night; resident.route = []; resident.pause = 0; resident.sleeping = false; }
      if (night && Math.hypot(resident.x - homeTarget.x, resident.z - homeTarget.z) < 0.1) { resident.sleeping = true; continue; }
      resident.pause -= step;
      if (!resident.route.length && resident.pause <= 0) {
        const targets = [
          { x: village.x + 0.5, z: village.z + 0.5, y: village.centerY + 1 },
          workTarget,
          homeTarget,
        ];
        if (resident.profession === 'guard') {
          targets[1] = { x: village.x - 48 + 0.5, z: village.z + 0.5, y: navY(village, village.x - 48, village.z) };
        }
        const target = night ? homeTarget : targets[(resident.stage++) % targets.length];
        resident.route = route(state, village, resident, target);
        resident.pause = resident.route.length ? 0 : 1;
      }
      const next = resident.route[0];
      if (!next) continue;
      if (!safe(state, next.x, next.y, next.z) || Math.abs(next.y - resident.y) > 1) { resident.route = []; resident.pause = 0.8; continue; }
      const dx = next.x - resident.x, dz = next.z - resident.z, distance = Math.hypot(dx, dz);
      const speed = 1.25, move = Math.min(distance, speed * step);
      if (distance > 0) {
        const nx = resident.x + dx / distance * move, nz = resident.z + dz / distance * move;
        const y = navY(village, Math.floor(nx), Math.floor(nz));
        if (y === null || !safe(state, nx, y, nz)) { resident.route = []; resident.pause = 0.8; continue; }
        resident.vx = dx / distance * speed; resident.vz = dz / distance * speed;
        resident.x = nx; resident.z = nz; resident.y = y;
        resident.yaw = Math.atan2(dz, dx);
      }
      if (distance <= speed * step + 0.001) {
        resident.x = next.x; resident.z = next.z; resident.y = next.y;
        resident.route.shift();
        if (!resident.route.length) resident.pause = 2;
      }
    }
  }

  Game.villagers3d = { updateVillagers3D };
})();
