(() => {
  const Game = window.CubDep;
  const { BLOCK } = Game.blocks;
  const { CHUNK_SIZE } = Game.constants3d;
  const names = new Map(Object.entries(BLOCK).map(([name, id]) => [id, name]));

  async function exportStructure3D(state) {
    if (!state || !state.worldMeta || state.worldMeta.worldType !== 'structure') throw new Error('Not a structure world');
    const world = state.world;
    const keys = new Set([...world.modifiedChunks, ...world.savedChunks]);
    const snapshots = [];
    // Capture live arrays before awaiting storage, so one file represents one moment.
    for (const key of keys) {
      const snapshot = Game.world3d.getChunkSnapshot3D(state, key);
      snapshots.push({ key, snapshot: snapshot ? {
        ...snapshot,
        blocks: snapshot.blocks.slice(),
        fluidLevel: snapshot.fluidLevel.slice(),
        chests: JSON.parse(JSON.stringify(snapshot.chests)),
        blockData: JSON.parse(JSON.stringify(snapshot.blockData)),
      } : null });
    }
    const blocks = [];
    const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
    for (const entry of snapshots) {
      const snapshot = entry.snapshot || (Game.storage3d && await Game.storage3d.loadChunkSnapshot(state.worldMeta.id, entry.key));
      if (!snapshot) throw new Error(`Missing structure chunk: ${entry.key}`);
      const waterSources = new Set(snapshot.waterSources || []);
      const lavaSources = new Set(snapshot.lavaSources || []);
      for (let i = 0; i < snapshot.blocks.length; i++) {
        const id = snapshot.blocks[i];
        if (id === BLOCK.AIR) continue;
        const x = snapshot.cx * CHUNK_SIZE + i % CHUNK_SIZE;
        const y = snapshot.cy * CHUNK_SIZE + Math.floor(i / (CHUNK_SIZE * CHUNK_SIZE));
        const z = snapshot.cz * CHUNK_SIZE + Math.floor(i / CHUNK_SIZE) % CHUNK_SIZE;
        if (y === 0) continue;
        const key = `${x},${y},${z}`;
        const block = { x, y, z, block: names.get(id) };
        if (!block.block) throw new Error(`Unknown structure block: ${id}`);
        if (snapshot.blockData && snapshot.blockData[key]) block.data = snapshot.blockData[key];
        if (snapshot.chests && snapshot.chests[key]) block.chest = snapshot.chests[key];
        if (snapshot.fluidLevel[i] !== 255) {
          block.fluidLevel = snapshot.fluidLevel[i];
          block.fluidSource = waterSources.has(key) || lavaSources.has(key);
        }
        blocks.push(block);
        [x, y, z].forEach((value, axis) => {
          min[axis] = Math.min(min[axis], value);
          max[axis] = Math.max(max[axis], value);
        });
      }
    }
    for (const block of blocks) {
      block.x -= min[0];
      block.y -= min[1];
      block.z -= min[2];
    }
    blocks.sort((a, b) => a.y - b.y || a.z - b.z || a.x - b.x);
    return {
      format: 'cubdep-structure',
      version: 1,
      name: state.worldMeta.name || 'Structure',
      size: blocks.length ? max.map((value, axis) => value - min[axis] + 1) : [0, 0, 0],
      blocks,
    };
  }

  Game.structures3d = { exportStructure3D };
})();
