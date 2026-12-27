import { BUILDING_ORDER, BuildingType, TerrainType } from '../../game/types';

export type LightingMode = 'day' | 'night';

export type RoadShape = 'isolated' | 'dead_end' | 'straight' | 'corner' | 't_junction' | 'crossroads';

export interface AssetEntry {
  key: string;
  category:
    | 'terrain'
    | 'roads'
    | 'residential'
    | 'commercial'
    | 'industrial'
    | 'utilities'
    | 'public-services'
    | 'nature'
    | 'effects'
    | 'lighting';
  width: number;
  height: number;
  anchorX: number;
  anchorY: number;
  supersample: number; // e.g. 2x pixel density for crisp high-DPI mobile screens
  license: string;
  source: 'procedural';
  meta?: Record<string, string | number | boolean>;
}

// Logical isometric tile footprint (matches Phase 0/1 coordinate contract)
export const LOGICAL_TILE_W = 68;
export const LOGICAL_TILE_H = 34;
export const ART_SUPERSAMPLE = 2;

export const TERRAIN_CELL_W = 72;
export const TERRAIN_CELL_H = 68; // includes diamond top + cliff skirt height
export const BUILDING_CELL_W = 78;
export const BUILDING_CELL_H = 128; // tall enough for Lv3 skyscraper + spire + shadow

export const TERRAIN_TYPES: TerrainType[] = ['grass', 'water', 'sand', 'forest', 'rock'];

export function classifyRoadShape(mask: number): RoadShape {
  const n = (mask & 1) !== 0;
  const e = (mask & 2) !== 0;
  const s = (mask & 4) !== 0;
  const w = (mask & 8) !== 0;
  const count = (n ? 1 : 0) + (e ? 1 : 0) + (s ? 1 : 0) + (w ? 1 : 0);
  if (count === 0) return 'isolated';
  if (count === 1) return 'dead_end';
  if (count === 2) {
    if ((n && s) || (e && w)) return 'straight';
    return 'corner';
  }
  if (count === 3) return 't_junction';
  return 'crossroads';
}

export function getRoadTextureKey(mask: number, isBridge: boolean, mode: LightingMode): string {
  const safeMask = Math.max(0, Math.min(15, mask | 0));
  return `road_${isBridge ? 'bridge' : 'land'}_${safeMask}_${mode}`;
}

export function getTerrainTextureKey(
  terrain: TerrainType,
  variant: number,
  mode: LightingMode,
  waterFrame = 0
): string {
  const v = Math.abs(variant) % 4;
  if (terrain === 'water') {
    return `terrain_water_f${Math.abs(waterFrame) % 3}_${mode}`;
  }
  if (terrain === 'grass' || terrain === 'forest') {
    return `terrain_grass_${v}_${mode}`;
  }
  if (terrain === 'sand') {
    return `terrain_sand_${v % 2}_${mode}`;
  }
  // Rock sits on grass base
  return `terrain_grass_${v}_${mode}`;
}

export function getBuildingCategory(
  type: BuildingType
): AssetEntry['category'] {
  if (type === 'road') return 'roads';
  if (type === 'residential') return 'residential';
  if (type === 'commercial') return 'commercial';
  if (type === 'industrial') return 'industrial';
  if (type === 'wind_power' || type === 'coal_power' || type === 'water_tower') {
    return 'utilities';
  }
  return 'public-services';
}

export function getBuildingTextureKey(
  type: BuildingType,
  level: 1 | 2 | 3,
  variant: number,
  mode: LightingMode
): string {
  const safeLevel = Math.max(1, Math.min(3, level));
  if (type === 'residential' || type === 'commercial') {
    const v = Math.abs(variant) % 2;
    return `bldg_${type}_lv${safeLevel}_v${v}_${mode}`;
  }
  if (type === 'industrial') {
    return `bldg_${type}_lv${safeLevel}_v0_${mode}`;
  }
  return `bldg_${type}_lv1_v0_${mode}`;
}

export function getPropTextureKey(
  prop: 'forest_a' | 'forest_b' | 'rock_a' | 'rock_b',
  mode: LightingMode
): string {
  return `prop_${prop}_${mode}`;
}

export function getEffectTextureKey(
  fx:
    | 'wind_rotor'
    | 'light_pool'
    | 'cloud_shadow'
    | 'vehicle_red'
    | 'vehicle_blue'
    | 'vehicle_amber'
    | 'vehicle_emerald'
    | 'vehicle_white'
    | 'vehicle_indigo'
    | 'headlight_cone'
    | 'badge_road'
    | 'badge_power'
    | 'badge_water'
    | 'particle_circle'
    | 'particle_sparkle'
): string {
  return `fx_${fx}`;
}

/**
 * Generates the complete, authoritative asset manifest for NusaKota Phase 2.
 * All procedural assets are original project artwork (MIT / CC0-compatible).
 */
export function buildAssetManifest(): AssetEntry[] {
  const entries: AssetEntry[] = [];
  const modes: LightingMode[] = ['day', 'night'];
  const license = 'Original Procedural Artwork (NusaKota / MIT)';

  // 1. Terrain tiles
  for (const mode of modes) {
    for (let v = 0; v < 4; v++) {
      entries.push({
        key: `terrain_grass_${v}_${mode}`,
        category: 'terrain',
        width: TERRAIN_CELL_W * ART_SUPERSAMPLE,
        height: TERRAIN_CELL_H * ART_SUPERSAMPLE,
        anchorX: 0.5,
        anchorY: 22 / TERRAIN_CELL_H,
        supersample: ART_SUPERSAMPLE,
        license,
        source: 'procedural',
        meta: { terrain: 'grass', variant: v, mode },
      });
    }
    for (let v = 0; v < 2; v++) {
      entries.push({
        key: `terrain_sand_${v}_${mode}`,
        category: 'terrain',
        width: TERRAIN_CELL_W * ART_SUPERSAMPLE,
        height: TERRAIN_CELL_H * ART_SUPERSAMPLE,
        anchorX: 0.5,
        anchorY: 22 / TERRAIN_CELL_H,
        supersample: ART_SUPERSAMPLE,
        license,
        source: 'procedural',
        meta: { terrain: 'sand', variant: v, mode },
      });
    }
    for (let f = 0; f < 3; f++) {
      entries.push({
        key: `terrain_water_f${f}_${mode}`,
        category: 'terrain',
        width: TERRAIN_CELL_W * ART_SUPERSAMPLE,
        height: TERRAIN_CELL_H * ART_SUPERSAMPLE,
        anchorX: 0.5,
        anchorY: 22 / TERRAIN_CELL_H,
        supersample: ART_SUPERSAMPLE,
        license,
        source: 'procedural',
        meta: { terrain: 'water', frame: f, mode },
      });
    }
  }

  // 2. Nature props (forest clusters & rocks)
  const props: Array<'forest_a' | 'forest_b' | 'rock_a' | 'rock_b'> = [
    'forest_a',
    'forest_b',
    'rock_a',
    'rock_b',
  ];
  for (const mode of modes) {
    for (const prop of props) {
      entries.push({
        key: getPropTextureKey(prop, mode),
        category: 'nature',
        width: BUILDING_CELL_W * ART_SUPERSAMPLE,
        height: 76 * ART_SUPERSAMPLE,
        anchorX: 0.5,
        anchorY: 56 / 76,
        supersample: ART_SUPERSAMPLE,
        license,
        source: 'procedural',
        meta: { prop, mode },
      });
    }
  }

  // 3. Roads & Bridges (16-neighbor bitmask x land/bridge x day/night)
  for (const mode of modes) {
    for (const isBridge of [false, true]) {
      for (let mask = 0; mask < 16; mask++) {
        entries.push({
          key: getRoadTextureKey(mask, isBridge, mode),
          category: 'roads',
          width: TERRAIN_CELL_W * ART_SUPERSAMPLE,
          height: 58 * ART_SUPERSAMPLE,
          anchorX: 0.5,
          anchorY: 24 / 58,
          supersample: ART_SUPERSAMPLE,
          license,
          source: 'procedural',
          meta: {
            mask,
            isBridge,
            shape: classifyRoadShape(mask),
            crosswalk: classifyRoadShape(mask) === 'crossroads' || classifyRoadShape(mask) === 't_junction',
            mode,
          },
        });
      }
    }
  }

  // 4. Buildings (all non-road BuildingTypes from authoritative catalog)
  for (const type of BUILDING_ORDER) {
    if (type === 'road') continue;
    const category = getBuildingCategory(type);
    const levels: (1 | 2 | 3)[] =
      type === 'residential' || type === 'commercial' || type === 'industrial'
        ? [1, 2, 3]
        : [1];
    const variants = type === 'residential' || type === 'commercial' ? [0, 1] : [0];

    for (const level of levels) {
      for (const variant of variants) {
        for (const mode of modes) {
          entries.push({
            key: getBuildingTextureKey(type, level, variant, mode),
            category,
            width: BUILDING_CELL_W * ART_SUPERSAMPLE,
            height: BUILDING_CELL_H * ART_SUPERSAMPLE,
            anchorX: 0.5,
            anchorY: 102 / BUILDING_CELL_H,
            supersample: ART_SUPERSAMPLE,
            license,
            source: 'procedural',
            meta: { type, level, variant, mode },
          });
        }
      }
    }
  }

  // 5. Effects, Vehicles, Lighting & Badges
  const fxDefs: Array<{
    fx: Parameters<typeof getEffectTextureKey>[0];
    category: AssetEntry['category'];
    w: number;
    h: number;
    ax?: number;
    ay?: number;
  }> = [
    { fx: 'wind_rotor', category: 'utilities', w: 56, h: 56, ax: 0.5, ay: 0.5 },
    { fx: 'light_pool', category: 'lighting', w: 64, h: 36, ax: 0.5, ay: 0.5 },
    { fx: 'cloud_shadow', category: 'lighting', w: 220, h: 90, ax: 0.5, ay: 0.5 },
    { fx: 'headlight_cone', category: 'lighting', w: 32, h: 24, ax: 0.5, ay: 0.5 },
    { fx: 'vehicle_red', category: 'effects', w: 18, h: 16, ax: 0.5, ay: 0.72 },
    { fx: 'vehicle_blue', category: 'effects', w: 18, h: 16, ax: 0.5, ay: 0.72 },
    { fx: 'vehicle_amber', category: 'effects', w: 18, h: 16, ax: 0.5, ay: 0.72 },
    { fx: 'vehicle_emerald', category: 'effects', w: 18, h: 16, ax: 0.5, ay: 0.72 },
    { fx: 'vehicle_white', category: 'effects', w: 18, h: 16, ax: 0.5, ay: 0.72 },
    { fx: 'vehicle_indigo', category: 'effects', w: 18, h: 16, ax: 0.5, ay: 0.72 },
    { fx: 'badge_road', category: 'effects', w: 22, h: 22, ax: 0.5, ay: 0.5 },
    { fx: 'badge_power', category: 'effects', w: 22, h: 22, ax: 0.5, ay: 0.5 },
    { fx: 'badge_water', category: 'effects', w: 22, h: 22, ax: 0.5, ay: 0.5 },
    { fx: 'particle_circle', category: 'effects', w: 16, h: 16, ax: 0.5, ay: 0.5 },
    { fx: 'particle_sparkle', category: 'effects', w: 16, h: 16, ax: 0.5, ay: 0.5 },
  ];

  for (const def of fxDefs) {
    entries.push({
      key: getEffectTextureKey(def.fx),
      category: def.category,
      width: def.w * ART_SUPERSAMPLE,
      height: def.h * ART_SUPERSAMPLE,
      anchorX: def.ax ?? 0.5,
      anchorY: def.ay ?? 0.5,
      supersample: ART_SUPERSAMPLE,
      license,
      source: 'procedural',
      meta: { fx: def.fx },
    });
  }

  return entries;
}
