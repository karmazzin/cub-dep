// Reuse the deterministic terrain and road planners outside the render thread.
self.window = self;
self.CubDep = {};
importScripts('../world/blocks.js', 'constants3d.js', 'world3d.js', 'villages3d.js', 'villageRoads3d.js', 'generation3d.js');
self.onmessage = (event) => {
  const G = self.CubDep, input = event.data;
  const state = { world: G.world3d.createWorld3D(input.world.w, input.world.h, input.world.d), worldMeta: input.worldMeta };
  state.world.roadPlanningInline = true;
  const roads = G.generation3d.getVillageRoadLinks3D(state, Infinity);
  self.postMessage({ roads, columns: state.world.villageRoadColumns || new Map(), error: state.world.lastGenerationError });
};
