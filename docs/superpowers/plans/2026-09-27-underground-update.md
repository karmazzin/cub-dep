# Underground update implementation plan

**Goal:** Implement the agreed sandbox underground update, local lighting and a 17-minute day cycle.
**Architecture:** Shared deterministic underground sampler used by synchronous generation, worker and map. Chunk-based structures, no entities per decorative block. A separate lighting module owns daylight and bounded, occluded local illumination; existing renderer consumes it.
**Tech stack:** Existing JavaScript IIFEs, Three.js, Web Workers; no dependencies.
**Spec:** SPEC.md and the approved conversation; update SPEC.md with implemented behavior.

## Constraints and scope
- Preserve block IDs, existing worlds, portal links, chunk saves and sequential script loading.
- Day 600 s, sunset 60 s, night 300 s, dawn 60 s; underground always dark and cloudless; covered caves do not receive direct daylight.
- Light radius: portal 3, lava 6, torch 8, lantern 12, berries 3, glow mushroom 2; primed TNT power / 2. Held torch and lantern emit light.
- Torch and lantern are craftable/placeable/creative items with Russian labels; lantern = torch + 4 stone. Use existing wood and coal for torch.
- Dense ruined-city biome, lush caves with moss/mushrooms/berries, chasms, underground lakes and volcanic depths.
- Giant Gates: two detailed stone human statues joining raised hands into a walkable arch, about 45 blocks high. Ancient Hall: large ruined amphitheatre. No quests, ritual, boss or forced progression.
- Biomes and structures on creative map; discovered areas/structures on item map. No browser gameplay verification: user performs it.
- Excluded earlier ideas: glowing crystals, ancient lamp, castle, mandatory goal, new mobs/progression.

## Tasks
- [x] 1. Add shared underground sampler and integrate worker/synchronous terrain. Test deterministic biome coverage, structure silhouettes/open passages, chunk-order independence, worker equality and portal precedence.
- [x] 2. Add light items, recipes, labels and map integration. Test inventory recipes/placeability and map discovery/dimension filtering.
- [x] 3. Add lighting and day cycle, renderer integration and saved clock. Test phase boundaries, roof/wall occlusion, falloff, held light, TNT radius, incremental work bounds and dimension reset.
- [x] 4. Review integration, run all smoke tests and syntax checks, update SPEC.md and describe manual checks.

## Review focus
- Existing modified chunks must not be overwritten by regeneration.
- Portal arrival chambers remain traversable with all biomes/structures.
- Light disappears after removal and dimension changes, without reintroducing ambient cave light.
- Worker and fallback generation produce identical blocks, including at chunk boundaries.
- Map markers derive from the same seeded layout as actual structures, without requiring chunk loads.

## Execution ledger
- User explicitly authorized implementation with "пиши" after design discussion. Continue without another approval gate; work in the provided shared workspace, no publishing or commits requested.
- Use parallel implementation only for independent file ownership (shared generation; item/map wiring); parent handles lighting and final integration.

- User corrections: ash lava reduced to sparse shallow pools; all new structures in every biome contain no moss or wood. Regression tests added.
- Lighting review corrected vendored Three.js opaque_fragment integration, radius overlap, shader uniforms after dimension reset, cached surfaces and mushroom mining. Browser gameplay remains user-owned.

- Verification: 26/26 smoke files passed; all src JavaScript syntax checks passed. After the final all-structure stone-only correction, underground generation and lighting integration checks passed again. No browser verification performed.
