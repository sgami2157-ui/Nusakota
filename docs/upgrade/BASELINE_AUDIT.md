# NusaKota — Baseline Audit (Phase 0)

**Date**: 2026-12-27  
**Runtime**: Node `v22.24.0`, npm `10.9.9`  
**Baseline Stack**: React 19.0.1, TypeScript 7.0.2, Vite 8.4.6, Tailwind CSS 4.3.3, HTML5 Canvas 2D, Web Audio API, `localStorage`  
**Verified Target Dependencies on npm**: `phaser@4.3.0`, `pathfinding@0.4.18`, `@types/pathfinding@0.1.0` (not installed yet; scheduled for Phase 1 & Phase 3)

---

## 1. Current Architecture

Total source code: **4,127 lines** across 12 files in `src/`.

| File | Lines | Responsibility |
| --- | ---: | --- |
| `src/App.tsx` | 806 | Owns game loop (`requestAnimationFrame`), monthly simulation timer, pointer/keyboard camera input, particle/smoke emission, floating text, save/load/export/import, toasts, and all React UI state wiring. |
| `src/game/types.ts` | 388 | Shared types, `GRID_SIZE = 18`, `STORAGE_KEY = 'nusakota_save_v1'`, `MILESTONES`, `MAP_PRESETS`, `BUILDING_CATALOG`, `BUILDING_ORDER`. |
| `src/game/mapGen.ts` | 166 | Procedural generator for 3 presets (`valley`, `bay`, `island`) with deterministic starter hamlet near center-left. |
| `src/game/simulation.ts` | 504 | Authoritative simulation engine: tile lookup, 4-bit road bitmask, placement checks, `recalculateCity()`, `advanceMonth()`, upgrade requirements, random-walk `updateVehicles()`, and `localStorage` helpers. |
| `src/game/renderer.ts` | 1,111 | Immediate-mode isometric HTML5 Canvas 2D renderer (`TILE_W = 68`, `TILE_H = 34`, `LAND_ELEV = 10`). Draws terrain skirts, animated water ripples, trees, rocks, auto-tiled roads/bridges, Lv 1–3 buildings, status icons, vehicles, particles, cloud shadows, floating text, and hover previews. |
| `src/game/audio.ts` | 156 | Synthesized Web Audio API SFX (`click`, `build`, `bulldoze`, `upgrade`, `milestone`, `coin`, `error`) with mute flag. |
| `src/components/TopHud.tsx` | 237 | Top bar with brand button, treasury/net income, population, happiness, power/water counters, date, speed (`0/1/2/3x`), economy shortcut, day/night, mute. |
| `src/components/BuildToolbar.tsx` | 243 | Bottom build dock with category filters (`all`, `infra`, `zone`, `utility`, `service`), inspect/bulldoze tools, building buttons with costs, zoom & recenter controls. |
| `src/components/TileInspector.tsx` | 171 | Contextual tile inspector showing coordinates, terrain, level progress bar, utility/road/happiness statuses, stats, pollution, and demolish refund action. |
| `src/components/EconomyModal.tsx` | 244 | Modal for tax rate (`6%`, `9%`, `13%`), monthly income/upkeep breakdown, milestones, manual save, JSON export/import, and new-map creation. |
| `src/components/TitleScreen.tsx` | 96 | Title overlay floating over the live animated diorama with preset picker, Continue, and Start New City actions. |
| `src/main.tsx` | 5 | React entry point. |

### Template / Unused Dependencies Present

- `@google/genai`, `express`, `dotenv` exist in `package.json` from the initial workspace template and are unused by NusaKota. They are left untouched during Phase 0.

---

## 2. Existing Features (Preserved Baseline)

- Three procedural map presets: `valley` (*Lembah Hijau*), `bay` (*Teluk Kembar*), `island` (*Pulau Tengah*).
- `18 × 18` isometric grid with living starter hamlet (crossroads, 3 residential, 1 commercial, 1 wind turbine, 1 water tower, 1 park).
- 4-bit orthogonal road auto-tiling and automatic bridge rendering over water.
- Residential, Commercial, and Industrial zones with automatic Lv 1 → 2 → 3 growth based on road, power, water, local happiness, and civic services.
- Power (`wind_power`, `coal_power`) and Water (`water_tower`) capacity/demand simulation.
- Public services (`park`, `school`, `hospital`) with radius happiness boosts and park pollution reduction.
- Monthly economy: tax revenue (scaled by tax rate `6%`/`9%`/`13%`), building upkeep, net cashflow, calendar rollover.
- Dynamic ambient vehicles moving on connected road tiles.
- Day/night toggle with stars, lit windows, aviation beacons, and vehicle headlights.
- Particles (build dust, bulldoze dust, factory/coal smoke, upgrade sparkles) and floating feedback text.
- 6 city population milestones (`hamlet` through `capital`) with cash rewards.
- `localStorage` auto-save (`nusakota_save_v1`) and manual JSON export/import.
- Keyboard shortcuts (`WASD`/Arrows, `B`, `Space`, `Esc`, `+`/`-`), mouse wheel zoom, drag-to-build, right/middle/Shift-drag pan.
- Synthesized Web Audio feedback with mute toggle.

---

## 3. Baseline Verification Results

| Check | Command | Result | Notes |
| --- | --- | --- | --- |
| Lint / Typecheck | `npm run lint` (`tsc --noEmit`) | **PASS** (0 errors) | `strict: true` is **not** enabled in `tsconfig.json`. |
| Production Build | `npm run build` (`vite build`) | **PASS** (661 ms) | Warnings: (1) `vite.config.ts:22` uses `__dirname` under native config loader; (2) JS bundle `515.78 kB` (`155.55 kB` gzip) exceeds 500 kB chunk warning. |
| Baseline Unit Tests | `npm test` (`tsx --test tests/*.test.ts`) | **PASS** (7/7 tests) | Covers map gen, placement, road mask/adjacency, power/water, economy & pop, save/load, JSON round-trip. |

### Baseline Test Suite (`tests/baseline.test.ts`)

1. Generates valid 18×18 maps for `valley`, `bay`, and `island` presets with starter hamlet.
2. Enforces building placement rules (bounds, water/bridge, occupied, rock, insufficient funds).
3. Computes orthogonal road adjacency and 4-bit bitmask.
4. Allocates power/water capacity and flags shortages when supply is removed.
5. Computes deterministic population (`59` on starter valley) and tax/economy/calendar rollover behavior.
6. Saves and loads v1 city state via `localStorage` (`nusakota_save_v1`).
7. Round-trips JSON export/import preserving city metrics.

---

## 4. Rendering & Input Contracts

### Rendering Contract (`src/game/renderer.ts`)

- Inputs: `CanvasRenderingContext2D`, CSS `width`/`height`, `RenderContextState` (`city`, `camera`, `hoverTile`, `selectedTile`, `activeTool`, `vehicles`, `particles`, `floatingTexts`, `time`, `nowMs`).
- Coordinate helpers: `gridToIso(gx, gy)` and `screenToGrid(screenX, screenY, canvasW, canvasH, camera, size)`.
- Camera model: `{ x: number; y: number; zoom: number }` relative to canvas center and island midpoint.

### Input Contract (`src/App.tsx`)

- Primary click/drag (`button === 0`): applies `activeTool` (`select`, `bulldoze`, or building placement) with per-tile deduplication (`lastPaintKeyRef`).
- Right/middle/Shift-drag or clicking off-island: camera pan.
- Wheel: zoom clamped `[0.5, 1.75]`.
- Keyboard: `WASD`/Arrows pan, `Space` pause/resume, `B` bulldoze, `Esc` close modal / deselect, `+`/`-` zoom.

---

## 5. Known Bugs & Technical Gaps

1. **Tight coupling in `App.tsx`**: Game loop, smoke timer, particle physics, pointer/keyboard controllers, toast timers, and save/import logic are all embedded inside the root React component (806 lines).
2. **Hardcoded `GRID_SIZE` in loader**: `loadCityFromStorage()` rejects any save where `parsed.size !== GRID_SIZE` (line 488), blocking future map expansion.
3. **Shallow save/JSON validation & silent error swallowing**:
   - `saveCityToStorage()` / `loadCityFromStorage()` / `hasSavedCity()` use empty `catch` blocks without diagnostics.
   - `handleImportJson()` checks only `Array.isArray(parsed.tiles) && typeof parsed.money === 'number'`, omitting tile schema, building enum, `size`, and `version` checks.
   - No backup key is created before overwriting or migrating saves.
4. **Session-relative timestamps persisted**: `tile.builtAt` and `tile.upgradeAnimAt` store `performance.now()` values directly inside the saved city JSON, which become invalid across browser reloads.
5. **Water tile pick elevation mismatch**: `screenToGrid()` always assumes `LAND_ELEV` (`10px`) offset, causing a slight vertical pick offset on water tiles (`elevation = 0`).
6. **Random-walk traffic & O(N²) scan per frame**: `updateVehicles()` rebuilds the `roadTiles` array across the entire grid every animation frame and chooses random neighboring turns with no A* pathfinding, destinations, traffic lights, or congestion logic.
7. **Mobile gesture collision risk**: Single-finger touch drags immediately paint/build rather than distinguishing pan vs. build or handling two-finger pinch-to-zoom.
8. **Missing visibility pause & WebGL recovery**: Simulation continues running when the browser tab is hidden unless manually paused; no GPU context-loss handler exists (relevant for Phaser 4).
9. **Uncapped particles**: Smoke emission pushes new particles without a hard maximum pool size.
10. **Uncleaned toast timeouts**: `window.setTimeout` handles in `pushToast()` are not cleared on component unmount.
11. **Global utility allocation without network topology**: Power/water pools allocate globally in priority+scan order rather than following connected infrastructure networks.
12. **TypeScript strictness off**: `tsconfig.json` does not yet enable `"strict": true`.
13. **Minor Vite warning**: `vite.config.ts` uses `__dirname` instead of `import.meta.dirname`.
14. **Starter milestone triggers on month 1**: Starter valley begins with population `59`, which already exceeds the first milestone (`hamlet`, 40 pop), awarding `$2,500` automatically on the first monthly tick.

---

## 6. Performance Risks

- **Immediate-mode per-frame redraw**: Rebuilding hundreds of Canvas 2D vector paths (windows, roofs, trees, ripples, hairlines) every frame will bottleneck on mid/low-range mobile devices and when maps grow beyond 18×18.
- **Unchunked rendering**: No spatial chunking or offscreen texture caching / sprite atlases yet.
- **Per-frame allocations**: `updateVehicles()` allocates a new `roadTiles` array and neighbor arrays every frame; `recalculateCity()` creates sorted arrays and closures on each call.
- **React re-render scope**: `setUiTick()` re-renders all of `App` and HUD components on every drag-paint tile and monthly tick.
- **Bundle growth**: Current bundle is already `515.78 kB` (`155.55 kB` gzip). Adding `phaser@4.3.0` and `pathfinding@0.4.18` requires proper Vite code-splitting (`manualChunks` / dynamic import) so initial load stays fast on mobile.

---

## 7. Save Compatibility Risks

- Current key: `nusakota_save_v1` with `version: 1`, `size: 18`.
- Moving to a versioned schema (v2+) must:
  - Keep reading `nusakota_save_v1` seamlessly.
  - Store a verbatim backup (`nusakota_save_v1_backup`) before running any migration.
  - Validate imported JSON strictly without discarding valid legacy v1 exports.
  - Avoid persisting runtime-only fields (`performance.now()` timestamps, transient animation flags).

---

## 8. Recommended Implementation Sequence

1. **Phase 1 — Phaser 4 Engine Integration**: Install `phaser@4.3.0`, scaffold `src/game/engine/` (`GameHost.tsx`, `GameConfig.ts`, `BootScene.ts`, `CityScene.ts`, `CameraController.ts`, `InputController.ts`), keep existing Canvas 2D renderer behind a fallback toggle, verify mobile touch/pan/zoom/resize/visibility pause, and add Vite chunk splitting.
2. **Phase 2 — High-Quality Isometric Graphics**: Build procedural sprite/texture atlases inside Phaser `BootScene`, upgrade Lv 1–3 buildings, animated water, directional shadows, night lighting, tree sway, and construction/upgrade tweens while capping particle pools.
3. **Phase 3 — Living City & Traffic**: Install `pathfinding@0.4.18`, build cached road graph & connected component detection, replace random walk with A* route following, congestion & dead-end handling, street/traffic lights, and optional pedestrians.
4. **Phase 4 — Save System v2 + Advanced Simulation**: Introduce versioned save migration with backup & strict validation; incrementally add RCI demand, land value, employment/education/healthcare/safety coverage, air/noise pollution, and detailed financial reports while keeping v1 saves working.
5. **Phase 5 — Map Expansion Foundations**: Refactor `GRID_SIZE` constraints for configurable dimensions, chunked rendering, coastline expansion, and prepare data contracts for future transit/landmark categories.
6. **Phase 6 — Mobile Performance & Verification**: Enable `strict: true` incrementally, optimize draw calls & React memoization, test on mobile viewports, document real FPS/memory measurements.
