(() => {
  const Game = window.CubDep;
  const V = Game.villages3d;
  const B = Game.blocks.BLOCK;
  const STEP = 16;

  // Binary heap keeps world-wide coarse routing bounded without sorting the
  // entire open set for every terrain sample.
  function push(heap, node) {
    heap.push(node);
    let i = heap.length - 1;
    while (i > 0) {
      const parent = (i - 1) >> 1;
      if (heap[parent].f <= node.f) break;
      heap[i] = heap[parent]; i = parent;
    }
    heap[i] = node;
  }
  function pop(heap) {
    const top = heap[0], last = heap.pop();
    if (heap.length) {
      let i = 0;
      while (i * 2 + 1 < heap.length) {
        let child = i * 2 + 1;
        if (child + 1 < heap.length && heap[child + 1].f < heap[child].f) child++;
        if (heap[child].f >= last.f) break;
        heap[i] = heap[child]; i = child;
      }
      heap[i] = last;
    }
    return top;
  }

  function* buildRoads(state, links, height, biome, seed, surfaceInfo = null) {
    const world = state.world;
    if (world.villageRoads) return world.villageRoads;
    const samples = new Map();
    const sample = (x, z) => {
      const key = `${x},${z}`;
      if (!samples.has(key)) {
        if (surfaceInfo) samples.set(key, surfaceInfo(x, z));
        else {
          const y = height(x, z), type = biome(x, z);
          samples.set(key, { y, waterY: 14, wet: type === 'lake', danger: type === 'volcanic' || type === 'geysers' });
        }
      }
      return samples.get(key);
    };
    const roads = [];
    world.villageRoads = roads;
    world.villageRoadColumns = new Map();
    for (const link of links) {
      const side = link.toX >= link.fromX ? 1 : -1;
      const start = { x: link.fromX + side * 50, z: link.fromZ };
      const end = { x: link.toX - side * 50, z: link.toZ };
      const gridX = (x, direction) => (direction > 0 ? Math.ceil((x + 2) / STEP) : Math.floor((x - 2) / STEP)) * STEP;
      const sx = gridX(start.x, side), sz = Math.round(start.z / STEP) * STEP;
      const tx = gridX(end.x, -side), tz = Math.round(end.z / STEP) * STEP;
      // Roads can cross water; a bounded corridor avoids exploring the entire
      // world to save a few terrain-cost units on a distant detour.
      const margin = 192 + Math.ceil(Math.hypot(tx - sx, tz - sz) * 0.15 / STEP) * STEP;
      const id = (x, z) => `${x},${z}`;
      const goal = id(tx, tz);
      const open = [], best = new Map(), parent = new Map(), closed = new Set();
      const heuristic = (x, z) => 4 * (Math.abs(x - tx) + Math.abs(z - tz));
      push(open, { x: sx, z: sz, g: 0, f: heuristic(sx, sz) });
      best.set(id(sx, sz), 0);
      let visits = 0;
      while (open.length) {
        if ((visits++ & 1) === 0) yield;
        const cur = pop(open), ck = id(cur.x, cur.z);
        if (closed.has(ck)) continue;
        closed.add(ck);
        if (ck === goal) break;
        const a = sample(cur.x, cur.z);
        yield;
        for (const [dx, dz] of [[STEP, 0], [0, STEP], [-STEP, 0], [0, -STEP]]) {
          const x = cur.x + dx, z = cur.z + dz, nk = id(x, z);
          if (x < 16 || z < 16 || x > world.w - 16 || z > world.d - 16 || closed.has(nk)) continue;
          if (x < Math.min(sx, tx) - margin || x > Math.max(sx, tx) + margin
            || z < Math.min(sz, tz) - margin || z > Math.max(sz, tz) + margin) continue;
          const b = sample(x, z);
          // Large lakes become expensive; narrow crossings remain usable.
          let cost = STEP + Math.abs(a.y - b.y) * 10 + (b.danger ? 2000 : 0) + (b.wet ? 250 : 0);
          const middle = sample(cur.x + dx / 2, cur.z + dz / 2);
          yield;
          if (middle.wet) cost += 120;
          if (middle.danger) cost += 2000;
          const villages = world.villages || [];
          if (villages.some(v => Math.abs(x - v.x) < 52 && Math.abs(z - v.z) < 52)) cost += 4000;
          const g = cur.g + cost;
          if (g >= (best.get(nk) ?? Infinity)) continue;
          best.set(nk, g); parent.set(nk, cur);
          push(open, { x, z, g, f: g + heuristic(x, z) });
        }
      }
      if (!closed.has(goal)) {
        world.lastGenerationError = { type: 'village-road', message: `No route ${link.from} -> ${link.to}` };
        continue;
      }
      const coarse = [{ x: tx, z: tz }];
      let cursor = goal;
      while (parent.has(cursor)) { const p = parent.get(cursor); coarse.push({ x: p.x, z: p.z }); cursor = id(p.x, p.z); }
      coarse.reverse();
      // Connect outside each village before turning toward the coarse route.
      const waypoints = [start, { x: sx, z: start.z }, ...coarse, { x: tx, z: end.z }, end];
      const points = [];
      const add = (x, z) => {
        const s = sample(x, z);
        points.push({ x, z, ground: s.y, y: s.wet ? s.waterY + 1 : s.y, bridge: s.wet });
      };
      add(start.x, start.z);
      for (const dest of waypoints.slice(1)) {
        let p = points[points.length - 1];
        while (p.x !== dest.x) { add(p.x + Math.sign(dest.x - p.x), p.z); p = points[points.length - 1]; yield; }
        while (p.z !== dest.z) { add(p.x, p.z + Math.sign(dest.z - p.z)); p = points[points.length - 1]; yield; }
      }
      if (Number.isFinite(link.fromY)) points[0].y = link.fromY;
      if (Number.isFinite(link.toY)) points[points.length - 1].y = link.toY;
      for (let i = 1; i < points.length; i++) points[i].y = Math.max(points[i].y, points[i - 1].y - 1);
      for (let i = points.length - 2; i >= 0; i--) points[i].y = Math.max(points[i].y, points[i + 1].y - 1);
      const fromY = Number.isFinite(link.fromY) ? link.fromY : points[0].y;
      const toY = Number.isFinite(link.toY) ? link.toY : points[points.length - 1].y;
      for (let i = 0; i < points.length; i++) points[i].y = Math.min(points[i].y, fromY + i, toY + points.length - 1 - i);
      const road = { ...link, fromX: start.x, fromZ: start.z, toX: end.x, toZ: end.z, points, planned: false };
      roads.push(road);
      for (let i = 0; i < points.length; i++) {
        yield;
        const p = points[i];
        for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
          const x = p.x + dx, z = p.z + dz, s = sample(x, z);
          yield;
          const columnKey = `${Math.floor(x / 16)},${Math.floor(z / 16)}`;
          if (!world.villageRoadColumns.has(columnKey)) world.villageRoadColumns.set(columnKey, new Map());
          if (world.decoratedColumns) world.decoratedColumns.delete(columnKey);
          const column = world.villageRoadColumns.get(columnKey), cellKey = `${x},${z}`;
          const old = column.get(cellKey);
          const distance = Math.abs(dx) + Math.abs(dz);
          if (!old || distance < old.distance) column.set(cellKey, { x, z, y: p.y, ground: s.y, distance, bridge: s.wet || p.bridge, support: i % 4 === 0 && dx === 0 && dz === 0 });
        }
      }
    }
    world.villageRoads = roads;
    return roads;
  }

  function ensureRoads3D(state, links, height, biome, seed, budgetMs = 2, surfaceInfo = null) {
    const world = state.world;
    if (!world.villageRoadJob && !world.villageRoads) world.villageRoadJob = buildRoads(state, links, height, biome, seed, surfaceInfo);
    const started = performance.now();
    while (world.villageRoadJob && performance.now() - started < budgetMs) {
      if (world.villageRoadJob.next().done) world.villageRoadJob = null;
    }
    return world.villageRoads || [];
  }

  function getRoadCell(state, x, z) {
    const column = state.world.villageRoadColumns && state.world.villageRoadColumns.get(`${Math.floor(x / 16)},${Math.floor(z / 16)}`);
    return column && column.get(`${x},${z}`);
  }

  function decorateRoadCell(state, x, z) {
    const cell = getRoadCell(state, x, z);
    if (!cell) return true;
    const low = Math.min(cell.ground, cell.y), high = Math.max(cell.y + 3, cell.ground + 3);
    if (!V.volumeReady(state, x, z, low, high)) {
      if (Game.generation3d && Game.generation3d.queueStructureColumn3D) Game.generation3d.queueStructureColumn3D(state, x, z, low, high);
      return false;
    }
    const player = state.player;
    if (!state.world.preparingColumn && player && Math.hypot(player.x - x - 0.5, player.z - z - 0.5) < 2 && player.y >= low - 2 && player.y <= high + 2) return false;
    state.world.suppressChunkModification = (state.world.suppressChunkModification || 0) + 1;
    try {
      if (cell.bridge) {
        V.write(state, x, cell.y, z, B.PLANK);
        for (let y = cell.y + 1; y <= high; y++) V.write(state, x, y, z, B.AIR);
        if (cell.support) for (let y = cell.ground; y < cell.y; y++) V.write(state, x, y, z, B.WOOD);
      } else V.surface(state, x, z, cell.y, B.PATH, cell.ground, 3);
    } finally { state.world.suppressChunkModification -= 1; }
    return true;
  }

  Game.villageRoads3d = { ensureRoads3D, getRoadCell, decorateRoadCell };
})();
