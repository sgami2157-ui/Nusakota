import { TextureRegistry } from './TextureRegistry';

export const ISO_LAYER = {
  SKY: 0,
  ISLAND_SHADOW: 10,
  TERRAIN: 20,
  OVERLAY: 22,
  ROAD: 25,
  LIGHT_POOL: 27,
  BUILDING: 30,
  BUILDING_FX: 31, // rotors, beacons, fountains
  BADGE: 33,
  VEHICLE: 35,
  PARTICLE: 40,
  CLOUD: 45,
  FLOATING_TEXT: 50,
} as const;

export const ISO_GLOBAL_DEPTH = {
  SKY: -100,
  STARS: -99,
  OVERLAY: 3900,
  PARTICLE: 4200,
  CLOUD: 4300,
  FLOATING_TEXT: 4500,
} as const;

/**
 * Deterministic isometric painter's-algorithm depth value.
 * Guarantees back-to-front ordering for arbitrary map dimensions (even > 18x18).
 */
export function getIsoDepth(gx: number, gy: number, layer: number = ISO_LAYER.BUILDING): number {
  return (gx + gy) * 100 + layer;
}

/**
 * Configures logical display size and anchor origin on a Phaser Image-like object
 * using TextureRegistry metadata (accounting for 2x supersampling automatically).
 */
export function applySpriteLayout(
  sprite: {
    setOrigin: (x: number, y: number) => unknown;
    setDisplaySize: (w: number, h: number) => unknown;
    setDepth: (d: number) => unknown;
  },
  registry: TextureRegistry,
  key: string,
  depth: number
): void {
  const rec = registry.get(registry.resolveKey(key));
  if (!rec) return;
  sprite.setOrigin(rec.anchorX, rec.anchorY);
  sprite.setDisplaySize(rec.width / rec.supersample, rec.height / rec.supersample);
  sprite.setDepth(depth);
}

/**
 * Computes a compact signature string per tile so CityScene updates sprites only
 * when visual state actually changes (dirty tracking).
 */
export function computeTileVisualSignature(
  terrain: string,
  building: string | null,
  level: number,
  variant: number,
  roadMask: number,
  isNight: boolean,
  hasRoad: boolean,
  powered: boolean,
  watered: boolean
): string {
  return `${terrain}|${building ?? ''}|${level}|${variant}|${roadMask}|${isNight ? 1 : 0}|${hasRoad ? 1 : 0}${powered ? 1 : 0}${watered ? 1 : 0}`;
}
