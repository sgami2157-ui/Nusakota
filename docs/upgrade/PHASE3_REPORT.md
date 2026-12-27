# NusaKota — Phase 3 Report (Living City & Traffic Simulation)

**Current Subphase**: **3A — Road Network & Connectivity (Completed, 2026-12-27)**  
**Remaining Subphases**: 3B (A* Route Planning), 3C (Vehicle Route Following), 3D (Traffic & Intersections), 3E (Traffic Lights), 3F (Pedestrian Foundations), 3G (Performance & Final Verification)

---

## Phase 3A — Road Network Audit & Implementation

### 1. Audited Bitmask Contract (`src/game/simulation.ts`)
Confirmed existing orthogonal road bitmasks (preserved with zero changes):
- `N = 1` → `(x, y - 1)` (opposite `S = 4`)
- `E = 2` → `(x + 1, y)` (opposite `W = 8`)
- `S = 4` → `(x, y + 1)` (opposite `N = 1`)
- `W = 8` → `(x - 1, y)` (opposite `E = 2`)
- Valid road node: `tile.building === 'road'`.
- Valid bridge node: `tile.building === 'road' && tile.terrain === 'water'`.
- Non-road terrain (empty grass, water without bridge, sand, forest, rock, zones/services/utilities) excluded from navigable graph.

### 2. Modules Created (`src/game/traffic/`)
- `TrafficConfig.ts` — shared bitmask constants (`ROAD_MASK`, `ROAD_DIRECTIONS`) and configurable limits for upcoming subphases (`fixedStepSec = 1/20`, `maxVehicles = 50`, `maxPedestrians = 36`, `maxRouteCacheEntries = 256`, signal durations).
- `RoadGraph.ts` — pure data types (`RoadNode`, `RoadEdge`, `RoadComponent`, `InvalidRoadConnection`, `RoadGraph`, `roadNodeKey`).
- `RoadConnectivity.ts` — deterministic `computeRoadLayoutSignature()` and `buildRoadGraph()`:
  - Enforces **reciprocal connection validation** (edge `A → B` valid only if `A` sets `dir.bit` AND `B` sets `dir.oppositeBit`).
  - Records non-reciprocal, missing-neighbor, and out-of-bounds declarations in `invalidConnections` instead of allowing vehicles to cross invalid boundaries.
  - Classifies `isolated` (`degree === 0`), `deadEnd` (`degree === 1`), `intersection` (`degree >= 3`), and `bridge` nodes/edges.
  - Detects connected components via BFS over validated reciprocal edges only.
- `RoadNetwork.ts` — cached topology manager with:
  - Monotonic `version` counter incrementing **only** when road layout signature changes (or forced).
  - `areConnected(ax, ay, bx, by)` O(1) component check.
  - `getAdjacentRoadNodes(x, y)` helper for Phase 3B/3C origin/destination lookup.
  - `getDiagnostics()` exposing node, edge, component, isolated, dead-end, intersection, bridge, and invalid-connection counts.

### 3. Integration (`src/engine/adapters/CityStateAdapter.ts`)
- Attached `public readonly roadNetwork = new RoadNetwork()`.
- Syncs automatically on constructor boot, `replaceCity()`, road placement, road bulldoze (`wasRoad` guard), and road demolish.
- Zero changes to monthly economy, tax, population, `nusakota_save_v1`, or existing random-walk vehicle visuals (replaced in Phase 3C).

### 4. Verification Results
- **`npm test`**: **28/28 PASS** (7 Phase 0 + 8 Phase 1 + 8 Phase 2 + 5 Phase 3A in `tests/phase3a.test.ts`).
  - Starter hamlet reciprocal topology (8 nodes, 7 edges, 1 component, 4 dead ends, 1 intersection, 0 invalid connections) & idempotent sync version check.
  - Non-reciprocal one-way & dangling edge rejection (`invalidConnections`).
  - Isolated nodes, dead ends, disconnected components, and exclusion of non-road buildings/water.
  - Valid bridges over water (`isBridge`, `isBridgeEdge`, `component.hasBridge`).
  - Road demolition splitting components & incrementing `version`.
- **`npm run lint`**: PASS (0 errors).
- **`npm run build`**: PASS (`1.46s`).

### 5. Rollback (Phase 3A)
1. Remove `src/game/traffic/` and `tests/phase3a.test.ts`.
2. Remove the `roadNetwork` import/field/`syncWithCity` calls from `src/engine/adapters/CityStateAdapter.ts`.
3. `nusakota_save_v1` and all simulation calculations remain unaffected.

---

## Next Step: Phase 3B — A* Route Planning (`pathfinding@0.4.18`)
Install `pathfinding@0.4.18` + `@types/pathfinding@0.1.0`, build topology-preserving routing adapter (subdivided grid corridors so non-reciprocal edges can never be crossed inside `AStarFinder`), safe grid cloning, route cache keyed by `roadNetwork.getVersion()`, and tests.
