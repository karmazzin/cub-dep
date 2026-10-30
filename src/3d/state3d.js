(() => {
  const Game = window.CubDep;
  const { WORLD_W, WORLD_H, WORLD_D } = Game.constants3d;
  const { BLOCK } = Game.blocks;
  const { createWorld3D } = Game.world3d;
  const DEFAULT_PLAYER_SKIN = 'explorer';

  function normalizePlayerSkin(value) {
    return value === 'explorer_female' ? 'explorer_female' : DEFAULT_PLAYER_SKIN;
  }

  function cloneSlot(slot) {
    if (!slot) return null;
    const copy = { id: slot.id, count: slot.count };
    if (slot.data) {
      try {
        copy.data = JSON.parse(JSON.stringify(slot.data));
      } catch (error) {
        copy.data = null;
      }
    }
    return copy;
  }

  function getCavernFallAxis(worldMeta) {
    const cavernFall = worldMeta && worldMeta.easterEgg === 'cavern_fall';
    return cavernFall && (worldMeta.cavernFallAxis === 'x' || worldMeta.cavernFallAxis === 'z')
      ? worldMeta.cavernFallAxis
      : '';
  }

  function getWorldDimensions3D(worldMeta = null, dimension = null) {
    const axis = getCavernFallAxis(worldMeta);
    const activeDimension = dimension || (worldMeta && worldMeta.currentDimension) || 'overworld';
    const narrowAxis = activeDimension === 'underground' ? '' : axis;
    return {
      w: narrowAxis === 'x' ? 1 : WORLD_W,
      h: WORLD_H,
      d: narrowAxis === 'z' ? 1 : WORLD_D,
    };
  }

  function createGameState3D(worldMeta = null) {
    const cavernFallAxis = getCavernFallAxis(worldMeta);
    const dimensions = getWorldDimensions3D(worldMeta);
    const pets = worldMeta && Array.isArray(worldMeta.pets)
      ? worldMeta.pets.map((pet) => ({ ...pet }))
      : [];
    return {
      worldMeta: {
        id: worldMeta && worldMeta.id ? worldMeta.id : null,
        name: worldMeta && worldMeta.name ? worldMeta.name : 'Новый 3D мир',
        seed: worldMeta && worldMeta.seed ? worldMeta.seed : '',
        mode: worldMeta && (worldMeta.worldType === 'structure' || worldMeta.expandedBlockAssortment || worldMeta.explosionPackEnabled) ? 'creative' : (worldMeta && worldMeta.mode ? worldMeta.mode : 'survival'),
        shadersEnabled: !!(worldMeta && worldMeta.shadersEnabled),
        dynamicLightingEnabled: false,
        expandedBlockAssortment: !!(worldMeta && worldMeta.expandedBlockAssortment),
        explosionPackEnabled: !!(worldMeta && worldMeta.explosionPackEnabled),
        playerSkin: normalizePlayerSkin(worldMeta && worldMeta.playerSkin),
        chunkRenderDistance: Game.constants3d.normalizeChunkRenderDistance(worldMeta && worldMeta.chunkRenderDistance),
        spawnBiome: worldMeta && worldMeta.spawnBiome ? worldMeta.spawnBiome : 'any',
        kind: '3d',
        worldType: worldMeta && worldMeta.worldType ? worldMeta.worldType : 'normal',
        singleBiome: worldMeta && worldMeta.singleBiome ? worldMeta.singleBiome : 'forest',
        cavernBiome: worldMeta && worldMeta.cavernBiome ? worldMeta.cavernBiome : 'mix',
        easterEgg: cavernFallAxis ? 'cavern_fall' : '',
        cavernFallAxis,
        botsEnabled: !!(worldMeta && worldMeta.botsEnabled),
        currentDimension: worldMeta && worldMeta.currentDimension ? worldMeta.currentDimension : 'overworld',
        dayTime: worldMeta && Number.isFinite(worldMeta.dayTime) ? ((worldMeta.dayTime % 1020) + 1020) % 1020 : 0,
        portalLinks: worldMeta && Array.isArray(worldMeta.portalLinks) ? worldMeta.portalLinks.map((link) => ({ ...link })) : [],
        dimensionPlayers: worldMeta && worldMeta.dimensionPlayers ? { ...worldMeta.dimensionPlayers } : {},
        volcanoFirstEruptions: worldMeta && worldMeta.volcanoFirstEruptions ? { ...worldMeta.volcanoFirstEruptions } : {},
        education: worldMeta && worldMeta.education ? { ...worldMeta.education } : null,
        customLessonEditor: worldMeta && worldMeta.customLessonEditor ? { ...worldMeta.customLessonEditor } : null,
        customLessonPlay: worldMeta && worldMeta.customLessonPlay ? { ...worldMeta.customLessonPlay } : null,
        createdAt: worldMeta && worldMeta.createdAt ? worldMeta.createdAt : Date.now(),
        updatedAt: worldMeta && worldMeta.updatedAt ? worldMeta.updatedAt : Date.now(),
        player: worldMeta && worldMeta.player ? { ...worldMeta.player } : null,
        pets,
      },
      world: createWorld3D(dimensions.w, dimensions.h, dimensions.d),
      player: {
        x: dimensions.w / 2,
        y: dimensions.h,
        z: dimensions.d / 2,
        vx: 0,
        vy: 0,
        vz: 0,
        yaw: Math.PI,
        pitch: -0.42,
        onGround: false,
        selectedHotbarIndex: 0,
        selectedBlock: BLOCK.AIR,
        scale: worldMeta && worldMeta.player && Number.isFinite(worldMeta.player.scale)
          ? worldMeta.player.scale
          : 1,
        targetScale: worldMeta && worldMeta.player && Number.isFinite(worldMeta.player.targetScale)
          ? worldMeta.player.targetScale
          : (worldMeta && worldMeta.player && Number.isFinite(worldMeta.player.scale) ? worldMeta.player.scale : 1),
        maxHealth: worldMeta && worldMeta.player && Number.isFinite(worldMeta.player.maxHealth)
          ? Math.max(1, worldMeta.player.maxHealth)
          : 100,
        health: worldMeta && worldMeta.player && Number.isFinite(worldMeta.player.health)
          ? Math.max(1, Math.min(worldMeta.player.maxHealth || 100, worldMeta.player.health))
          : 100,
        damageCooldown: 0,
        damageFlash: 0,
        hazardTimer: 0,
        fallSpeed: 0,
        inventory: worldMeta && worldMeta.player && Array.isArray(worldMeta.player.inventory)
          ? worldMeta.player.inventory.map(cloneSlot)
          : [],
        hotbar: worldMeta && worldMeta.player && Array.isArray(worldMeta.player.hotbar)
          ? worldMeta.player.hotbar.map(cloneSlot)
          : [],
      },
      ui: {
        fps: 0,
        fpsFrames: 0,
        fpsAccum: 0,
        noticeText: '',
        noticeTimer: 0,
        pointerLocked: false,
        targetBlock: null,
        mineTarget: null,
        mineProgress: 0,
        mineBlock: BLOCK.AIR,
        minePulse: 0,
        mineSoundTimer: 0,
        mobileMoveX: 0,
        mobileMoveY: 0,
        mobileHotbarPage: 0,
        mapZoom: 1,
        mapCenterX: dimensions.w / 2,
        mapCenterZ: dimensions.d / 2,
        mapBitmap: null,
        mapBitmapKey: '',
        mapWaypoint: null,
        mapRevealTimer: 0,
        openItemMapStack: null,
        noteOpen: false,
        cameraMode: 'first',
      },
      entities: {
        sheep: [],
        bots: [],
        villagers: [],
        pets,
      },
      pause: {
        open: false,
      },
    };
  }

  Game.state3d = { createGameState3D, getWorldDimensions3D, normalizePlayerSkin, DEFAULT_PLAYER_SKIN };
})();
