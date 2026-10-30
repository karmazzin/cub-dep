(() => {
  const Game = window.CubDep;
  // Add real promotions here once their code, reward and terms are decided.
  // expiresAt: null or an ISO timestamp with an explicit timezone.
  // type: 'chest' with slots, or 'map' with prepareMeta and initialize.
  const definitions = [];
  const normalize = (value) => String(value || '').trim().toUpperCase();
  const usageKey = (promo) => `cubdep.promo.used.${promo.id}`;

  function resolve(value, now = Date.now()) {
    if (!normalize(value)) return { promo: null };
    const promo = definitions.find((entry) => normalize(entry.code) === normalize(value));
    if (!promo) return { error: 'Такого промокода нет.' };
    if (promo.expiresAt != null) {
      const expires = Date.parse(promo.expiresAt);
      if (!Number.isFinite(expires) || now >= expires) return { error: 'Срок действия промокода истек.' };
    }
    if (promo.singleUse) {
      try {
        if (localStorage.getItem(usageKey(promo))) return { error: 'Этот промокод существует, но вы его уже использовали.' };
      } catch (error) {
        return { error: 'Не удалось прочитать данные использования промокода.' };
      }
    }
    return { promo };
  }

  function reserve(promo) {
    if (!promo || !promo.singleUse) return;
    if (localStorage.getItem(usageKey(promo))) throw new Error('Этот промокод существует, но вы его уже использовали.');
    localStorage.setItem(usageKey(promo), '1');
  }

  function release(promo) {
    if (promo && promo.singleUse) localStorage.removeItem(usageKey(promo));
  }

  function prepare(promo, meta) {
    if (!promo) return;
    if (promo.type !== 'chest' && promo.type !== 'map') throw new Error('Награда промокода пока не настроена.');
    if (promo.type === 'map') {
      if (typeof promo.prepareMeta !== 'function' || typeof promo.initialize !== 'function') throw new Error('Карта промокода пока не настроена.');
      promo.prepareMeta(meta);
    }
    meta.promoCodeId = promo.id;
  }

  function apply(promo, state) {
    if (!promo) return;
    if (promo.type === 'map') {
      promo.initialize(state);
      return;
    }
    const { getBlock3D, setBlock3D } = Game.world3d;
    const { AIR, CHEST } = Game.blocks.BLOCK;
    const px = Math.floor(state.player.x);
    const py = Math.floor(state.player.y);
    const pz = Math.floor(state.player.z);
    // Search nearby without replacing terrain or existing structures.
    for (let radius = 1; radius <= 5; radius++) {
      for (let dx = -radius; dx <= radius; dx++) {
        for (let dz = -radius; dz <= radius; dz++) {
          if (Math.max(Math.abs(dx), Math.abs(dz)) !== radius) continue;
          const x = px + dx;
          const z = pz + dz;
          if (x < 0 || z < 0 || x >= state.world.w || z >= state.world.d) continue;
          for (let y = Math.min(state.world.h - 2, py + 2); y >= Math.max(1, py - 3); y--) {
            if (getBlock3D(state, x, y, z) !== AIR || getBlock3D(state, x, y + 1, z) !== AIR || getBlock3D(state, x, y - 1, z) === AIR) continue;
            if (!setBlock3D(state, x, y, z, CHEST)) continue;
            state.world.chests[`${x},${y},${z}`] = { slots: JSON.parse(JSON.stringify(promo.slots || [])), lootGenerated: true };
            return;
          }
        }
      }
    }
    throw new Error('Не удалось разместить сундук с призами рядом с игроком.');
  }

  Game.promoCodes3d = { resolve, reserve, release, prepare, apply };
})();
