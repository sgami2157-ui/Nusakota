# NusaKota — Phase 2 Report (High-Quality Isometric Graphics)

**Date**: 2026-12-27  
**Status**: Completed (native Phaser 4.3 rendering, procedural 2× supersampled asset pipeline, tests, lint, build) — live browser/mobile FPS benchmark pending manual device verification  
**Scope**: Visual rendering & asset pipeline upgrade only. No A* traffic, new economy formulas, new population mechanics, save schema v2, or map expansion introduced.

---

## 1. Visual Assets Produced (147 Textures, 2× Supersampled)

All textures are generated deterministically by `src/engine/assets/ProceduralArt.ts` at `2×` pixel density (`ART_SUPERSAMPLE = 2`) and registered in Phaser's `TextureManager` during `BootScene`.

| Category | Count | Details |
| --- | ---: | --- |
| `terrain` | 18 | 4 grass variations (clover, sunlit bands, wildflowers), 2 sand variations, 3 animated water caustic frames × day/night, stratified soil/clay/bedrock cliff skirts. |
| `nature` | 8 | Broadleaf & pine forest clusters (`forest_a`, `forest_b`) and sculpted granite rock clusters (`rock_a`, `rock_b`) × day/night. |
| `roads` | 64 | All 16 orthogonal 4-bit connectivity masks (`0..15`) × land/bridge × day/night. Includes rounded curbs, dashed centerlines, **zebra crosswalks** on T-junctions & crossroads, bridge piers/railings, and corner **streetlamps**. |
| `residential` | 12 | Lv 1 cottages (2 variants), Lv 2 town apartments w/ HVAC & accents (2 variants), Lv 3 towers w/ sky-gardens & solar panels (2 variants) × day/night. |
| `commercial` | 12 | Lv 1 cafés/shops w/ canvas awnings (2 variants), Lv 2 modern shopping plazas (2 variants), Lv 3 skyscrapers w/ glass curtain walls & spires (2 variants) × day/night. |
| `industrial` | 6 | Lv 1 workshops w/ loading bays, Lv 2 factories w/ smokestacks, Lv 3 complexes w/ silos & twin chimneys × day/night. |
| `utilities` | 7 | Sculpted wind turbine tower + separate animated `wind_rotor` blade sprite, coal power plant w/ cooling tower & striped stack, water tower w/ cross-braced stilts & cylindrical shading × day/night. |
| `public-services` | 6 | Park plaza w/ fountain & shade trees, school w/ red-white Indonesian flag, hospital w/ rooftop red-cross pad & emergency canopy × day/night. |
| `lighting` | 3 | Soft radial streetlamp `light_pool`, daytime `cloud_shadow`, vehicle `headlight_cone`. |
| `effects` | 11 | 6 isometric vehicle sprites, 3 utility warning badges (`road`, `power`, `water`), `particle_circle`, `particle_sparkle`. |
| **Total** | **147** | **13.00 MB** uncompressed RGBA texture memory (calculated across all manifest entries). |

---

## 2. Asset Licensing

- **Source**: 100% original procedural isometric artwork generated in-repo (`src/engine/assets/ProceduralArt.ts`).
- **License**: Original Procedural Artwork — NusaKota project (MIT / CC0-compatible). Zero third-party copyrighted or paid assets used.
- **Override Directory**: `public/assets/` structure documented in `public/assets/README.md` for future optional hand-painted PNG/WebP atlases.

---

## 3. Renderer Architecture Changes

Replaced Phase 1's single full-viewport `CanvasTexture` bridge with **native Phaser 4.3 display objects**:

```
src/engine/assets/
├── AssetManifest.ts    # Declarative catalog, road shape classifier, building/terrain/fx keys
├── AssetLoader.ts      # Resilient baker/loader with per-asset fallback & error reporting
├── TextureRegistry.ts  # Anchor metadata, fallback resolution, RGBA byte accounting
├── SpriteFactory.ts    # ISO_LAYER, ISO_GLOBAL_DEPTH, dirty-tile signature & sprite layout helpers
└── ProceduralArt.ts    # 2x supersampled isometric canvas painter
```

### Native Phaser Rendering Coverage (`CityScene.ts`)
- **Sky & Stars**: Screen-pinned (`scrollFactor = 0`) day/night gradient + night starfield (`ISO_GLOBAL_DEPTH.SKY` / `STARS`).
- **Terrain Layer**: 324 cached native `Phaser.GameObjects.Image` sprites; water animates cleanly across 3 caustic frames (`~1.8 Hz`).
- **Road & Bridge Layer**: Dirty-tracked per tile; adds soft golden `light_pool` halos at intersections/corners/bridges at night.
- **Building & Nature Layer**: Dirty-tracked per tile; forest canopies gently sway (`rotation`); wind turbine rotors spin independently as native FX sprites; Lv 3 commercial skyscrapers blink red aviation beacons at night; construction/upgrade spring scale uses transient `CityStateAdapter` clocks.
- **Overlays**: Allocation-free `beginPath/moveTo/lineTo/closePath` `Phaser.GameObjects.Graphics` redrawn only when hover/selection/tool changes + translucent building ghost sprite.
- **Object Pools**: Pre-allocated native Phaser pools for vehicles (`28`), headlights (`28`), particles (`MAX_PARTICLES = 180`), floating texts (`MAX_FLOATING_TEXTS = 40`), and cloud shadows (`3`).
- **GPU Camera**: Synchronized directly to `this.cameras.main` (`setZoom` + `centerOn`), eliminating full-canvas redraw on pan/zoom.

### Features Still Using Canvas Fallback
- `src/game/renderer.ts` remains **100% intact** as the automatic/manual Canvas 2D fallback renderer when WebGL/Phaser fails or when toggled in `EngineDiagnosticsHud`.

---

## 4. Performance Before vs. After (Measured Build & Static Metrics)

| Metric | Phase 1 (CanvasTexture Bridge) | Phase 2 (Native Phaser 4.3) |
| --- | --- | --- |
| Full-canvas redraw on pan/zoom | Yes (100% screen redrawn every frame) | **No** (GPU camera transform over cached sprites) |
| Static terrain/building redraw | Re-stroked every frame | **Dirty-tracked** (rebuilt only on tile change / water frame) |
| Particle/text frame allocation | Drawn via Canvas 2D paths | **Pre-allocated object pools** (`180` / `40`) |
| Registered Textures | 1 full-screen dynamic texture | 147 cached `2x` supersampled textures (`13.00 MB` RGBA) |
| Production Bundle (`BootScene` + `GameConfig`) | `3.26 kB` (`1.55 kB` gzip) | `39.37 kB` (`13.35 kB` gzip) — lazy-loaded |
| Main App Chunk (`index`) | `536.67 kB` (`160.51 kB` gzip) | `537.91 kB` (`160.83 kB` gzip) |
| Phaser Chunk (`phaser.esm`) | `1,548.33 kB` (`412.85 kB` gzip) | `1,548.33 kB` (`412.85 kB` gzip) |
| Production Build Time | `1.25s` | `1.29s` |

> **Honest FPS Note**: Dev-mode `EngineDiagnosticsHud` now reports live runtime `FPS`, `Frame ms`, `Sprites`, `Textures`, `TexMem MB`, and `Bake ms`. Actual device FPS / WebGL draw-call profiling on physical low- and mid-range phones has **not** been run in this headless environment — do not assume 60 FPS on target low-end phones until measured on real devices.

---

## 5. Verification Results

- **Automated Tests (`npm test`)**: **23/23 PASS**
  - Phase 0 Baseline (`tests/baseline.test.ts`): **7/7 pass**
  - Phase 1 Engine Integration (`tests/phase1.test.ts`): **8/8 pass**
  - Phase 2 Graphics & Asset Pipeline (`tests/phase2.test.ts`): **8/8 pass** (manifest integrity, Lv 1–3 distinct keys, 16 road bitmasks × land/bridge, terrain & water frames, memory accounting & missing-key fallback, partial load error recovery, strict isometric depth sorting, dirty signatures).
- **Lint (`npm run lint`)**: **PASS** (0 errors).
- **Production Build (`npm run build`)**: **PASS** (`1.29s`).
- **Save Compatibility**: `nusakota_save_v1` unchanged and passing all round-trip & renderer-switch tests.

---

## 6. Known Limitations

- Sunset atmosphere mode is not wired to a separate UI button yet (existing day/night toggle preserved cleanly without altering HUD controls).
- Individual procedural textures are stored as separate `CanvasTexture` entries (`147` textures, `13.00 MB`) rather than packed into 1–2 consolidated sprite atlases; packing into a mega-atlas in a future optimization pass will reduce WebGL texture binds even further on low-end GPUs.
- Camera frustum culling (`setVisible(false)` for off-screen sprites) is ready as a follow-up optimization once maps expand beyond `18×18` in Phase 5.
- Live visual & touch verification on real mobile browsers remains a manual step.
- `vite.config.ts` `__dirname` notice and `500 kB` chunk size warning remain non-blocking.

---

## 7. Rollback Instructions

1. Remove `src/engine/assets/` and `tests/phase2.test.ts`.
2. Revert `src/engine/scenes/BootScene.ts` and `src/engine/scenes/CityScene.ts` to the Phase 1 `CanvasTexture` bridge (which calls `src/game/renderer.ts`, still preserved untouched).
3. Remove `activeSprites`/`textureCount`/`textureMemoryMB`/`assetLoadMs`/`assetErrors` fields from `EngineDiagnostics` in `CityStateAdapter.ts`, `GameHost.ts`, and `EngineDiagnosticsHud.tsx`.
4. Existing `localStorage` data under `nusakota_save_v1` is completely unaffected.
