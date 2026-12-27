/**
 * Shared traffic & road topology constants.
 * Bitmask values strictly mirror src/game/simulation.ts getRoadMask():
 *   N = 1 (x, y - 1)
 *   E = 2 (x + 1, y)
 *   S = 4 (x, y + 1)
 *   W = 8 (x - 1, y)
 */
export const ROAD_MASK = {
  N: 1,
  E: 2,
  S: 4,
  W: 8,
} as const;

export type RoadDirection = 'N' | 'E' | 'S' | 'W';

export interface DirectionDef {
  dir: RoadDirection;
  bit: number;
  oppositeDir: RoadDirection;
  oppositeBit: number;
  dx: number;
  dy: number;
}

export const ROAD_DIRECTIONS: readonly DirectionDef[] = [
  { dir: 'N', bit: ROAD_MASK.N, oppositeDir: 'S', oppositeBit: ROAD_MASK.S, dx: 0, dy: -1 },
  { dir: 'E', bit: ROAD_MASK.E, oppositeDir: 'W', oppositeBit: ROAD_MASK.W, dx: 1, dy: 0 },
  { dir: 'S', bit: ROAD_MASK.S, oppositeDir: 'N', oppositeBit: ROAD_MASK.N, dx: 0, dy: 1 },
  { dir: 'W', bit: ROAD_MASK.W, oppositeDir: 'E', oppositeBit: ROAD_MASK.E, dx: -1, dy: 0 },
] as const;

export const TRAFFIC_CONFIG = {
  fixedStepSec: 1 / 20, // 20 Hz deterministic traffic simulation tick (Phase 3D)
  maxVehicles: 50,
  maxDefaultVehicles: 28,
  maxPedestrians: 36,
  maxRouteCacheEntries: 256,
  defaultSignalGreenSec: 6.0,
  defaultSignalYellowSec: 1.5,
  defaultSignalAllRedSec: 0.5,
} as const;
