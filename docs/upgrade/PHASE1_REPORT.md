# NusaKota — Phase 1 Report (Phaser 4.3.0 Engine Integration)

**Date**: 2026-12-27  
**Status**: Completed (code, automated tests, lint, build) — physical mobile browser verification pending  
**Scope**: Engine integration & architecture separation only. No Phase 2 visual redesign, A* traffic, or save schema v2 migration performed.

---

## 1. Architecture Changes

Separated the game engine lifecycle from React while preserving the existing TypeScript simulation as the single source of truth and keeping `src/game/renderer.ts` intact as a fallback renderer.

```
src/
├── engine/
│   ├── adapters/
│   │   └── CityStateAdapter.ts   # Single source of truth, transient anim clocks, capped entity pools
│   ├── camera/
│   │   └── CameraController.ts   # Isometric bounds, zoom clamping, DPR & water-aware screenToGrid
│   ├── input/
│   │   └── InputController.ts    # Tap vs. drag-pan vs. two-finger pinch-zoom state machine
│   ├── scenes/
│   │   ├── BootScene.ts          # Phaser 4.3 boot scene
│   │   └── CityScene.ts          # Phaser 4.3 CanvasTexture scene bridge (single GPU Image quad)
│   ├── GameConfig.ts             # Phaser 4.3 GameConfig factory with preBoot registry hook
│   └── GameHost.ts               # Independent lifecycle, visibility pause, resize, WebGL fallback
├── components/
│   └── EngineDiagnosticsHud.tsx  # Dev-only diagnostics (FPS, frame time, scene, renderer switch)
└── App.tsx                       # Thin React UI shell mounting GameHost once
```

### Key Architectural Guarantees

- **Single source of truth**: `CityStateAdapter.getCity()` returns the exact `CityState` reference — never cloned or duplicated inside Phaser.
- **Single simulation loop**: Whichever renderer is active (`CityScene` in Phaser 4 or the Canvas 2D fallback loop in `GameHost`) calls `adapter.stepSimulation(dt, nowMs, true)` once per frame.
- **StrictMode / remount safety**: `GameHost.mount()` ignores duplicate mounts and `mountToken` cancels stale async `import('phaser')` completions if unmounted mid-boot.
- **Tab visibility handling**: `document.visibilitychange` sleeps the Phaser loop (or cancels fallback RAF), marks status `hidden`, and preserves `monthTimerSec` without burning background CPU. Explicit user `pause()` remains respected when returning to the tab.
- **Transient animation clocks**: `builtAnimMap` and `upgradeAnimMap` live inside `CityStateAdapter` outside persisted JSON. Note: existing `tile.builtAt` is still updated only for visual parity with `renderer.ts` during Phase 1; removing `builtAt` from persisted v1 JSON is deferred to Phase 4's versioned save migration so `nusakota_save_v1` stays 100% compatible.
- **Capped entity pools**: Particles capped at `MAX_PARTICLES = 180` and floating texts capped at `MAX_FLOATING_TEXTS = 40`.
- **Fallback without duplicate rendering**: If Phaser initialization throws, `GameHost` tears down any partial instance and mounts a dedicated Canvas 2D fallback canvas using the existing `renderCityCanvas()` function.

---

## 2. New Dependencies

| Package | Version | Purpose |
| --- | --- | --- |
| `phaser` | `4.3.0` | Primary 2D WebGL/Canvas game engine (loaded lazily via dynamic `import('phaser')`). |

- PixiJS: **Not installed**.
- PathFinding.js: **Not installed** (scheduled for Phase 3).

---

## 3. Files Created & Modified

### Created
- `src/engine/adapters/CityStateAdapter.ts`
- `src/engine/camera/CameraController.ts`
- `src/engine/input/InputController.ts`
- `src/engine/GameConfig.ts`
- `src/engine/scenes/BootScene.ts`
- `src/engine/scenes/CityScene.ts`
- `src/engine/GameHost.ts`
- `src/components/EngineDiagnosticsHud.tsx`
- `tests/phase1.test.ts`
- `docs/upgrade/PHASE1_REPORT.md`

### Modified
- `package.json` / `bun.lock` — added `phaser@4.3.0`
- `src/App.tsx` — removed embedded `requestAnimationFrame` loop, smoke timer, and pointer handlers; mounts `GameHost`, wires `CityStateAdapter` events, cleans up toast timers on unmount, includes dev-only `EngineDiagnosticsHud`.
- `docs/upgrade/PHASE_PROGRESS.md` — updated Phase 1 status.

### Preserved Untouched
- `src/game/types.ts`
- `src/game/mapGen.ts`
- `src/game/simulation.ts`
- `src/game/renderer.ts`
- `src/game/audio.ts`
- `src/components/TopHud.tsx`, `BuildToolbar.tsx`, `TileInspector.tsx`, `EconomyModal.tsx`, `TitleScreen.tsx`
- `tests/baseline.test.ts`

---

## 4. Verification Results

### Automated Tests (`npm test`) — **15/15 PASS**
- Phase 0 Baseline Suite (`tests/baseline.test.ts`): **7/7 pass**
- Phase 1 Engine Integration Suite (`tests/phase1.test.ts`): **8/8 pass**
  1. Phaser initialization once, duplicate mount prevention, clean destroy.
  2. React StrictMode remount cycle without duplicate active instances or state loss.
  3. Automatic Canvas 2D fallback when Phaser init throws (no duplicate rendering).
  4. `CityStateAdapter` single-source-of-truth, transient animation clocks, and particle/text caps.
  5. Pause/resume & tab visibility change preserving `monthTimerSec`.
  6. Mobile input gesture separation (touch tap = build, touch drag = pan without building, two-finger pinch = zoom without building).
  7. Elevation-aware `screenToGrid()` picking for both land (`+10px`) and water (`0px`) tiles.
  8. `nusakota_save_v1` save compatibility across Phaser ↔ Canvas fallback renderer switches.

### Lint (`npm run lint`) — **PASS** (0 errors)

### Production Build (`npm run build`) — **PASS** (`1.25s`)
Code-splitting via dynamic `import('phaser')`:
- `dist/index.html` — `1.38 kB` (`0.70 kB` gzip)
- `dist/assets/index-DV0YMRd7.js` — `536.67 kB` (`160.51 kB` gzip)
- `dist/assets/BootScene-Dew4v86G.js` — `0.21 kB` (`0.18 kB` gzip)
- `dist/assets/GameConfig-jpkHyG1P.js` — `3.05 kB` (`1.37 kB` gzip)
- `dist/assets/phaser.esm-CH7miicl.js` — `1,548.33 kB` (`412.85 kB` gzip)

*(Existing non-blocking warnings remain: `vite.config.ts` `__dirname` warning and chunk > 500 kB warning.)*

---

## 5. Honest Verification Boundaries

- **Mobile & Touch Verification**: Gesture state machine logic (`tap`, `drag-pan`, `pinch-zoom`) is verified in unit tests (`tests/phase1.test.ts`). **Physical mobile browser / touch-screen testing has NOT been automated in this environment** — test touch pan, pinch zoom, and safe-area layout manually in the preview app on a phone/tablet before declaring mobile FPS/UX finalized.
- **Renderer Fallback Verification**: Tested automatically with a simulated Phaser init rejection and renderer switching (`phaser ↔ canvas-fallback`). Also interactively toggleable in dev mode via the bottom-left `EngineDiagnosticsHud` button.
- **Save Compatibility**: Storage key remains `nusakota_save_v1` (`version: 1`, `size: 18`), verified across load/save/JSON round-trip and renderer switching.

---

## 6. Remaining Limitations

- `CityScene` currently composites the existing Canvas 2D renderer through a single DPR-scaled Phaser `CanvasTexture` to guarantee Phase 1 parity; native Phaser sprite atlases, shadows, and layered batching are scheduled for Phase 2.
- `tile.builtAt` is still persisted in v1 saves until Phase 4 introduces versioned save migration (`v1 → v2`).
- `tsconfig.json` still lacks `"strict": true`.
- `src/game/simulation.ts` still uses random-walk vehicles (A* via `pathfinding@0.4.18` is Phase 3).
- `vite.config.ts` uses `__dirname` (minor Vite 8 notice).

---

## 7. Rollback Procedure

1. Remove `src/engine/`, `src/components/EngineDiagnosticsHud.tsx`, and `tests/phase1.test.ts`.
2. Restore the previous `src/App.tsx` Canvas 2D loop calling `renderCityCanvas()` directly (preserved untouched in `src/game/renderer.ts`).
3. Uninstall `phaser` from `package.json` (`npm uninstall phaser`).
4. Existing `localStorage` data under `nusakota_save_v1` remains completely unaffected.
