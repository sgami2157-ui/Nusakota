import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildAssetManifest,
  classifyRoadShape,
  getBuildingTextureKey,
  getRoadTextureKey,
  getTerrainTextureKey,
  TERRAIN_TYPES,
} from '../src/engine/assets/AssetManifest';
import { AssetLoader } from '../src/engine/assets/AssetLoader';
import { FALLBACK_TEXTURE_KEY, TextureRegistry } from '../src/engine/assets/TextureRegistry';
import {
  computeTileVisualSignature,
  getIsoDepth,
  ISO_LAYER,
} from '../src/engine/assets/SpriteFactory';
import { BUILDING_ORDER } from '../src/game/types';

function createFakeSink() {
  const keys = new Set<string>();
  return {
    exists: (key: string) => keys.has(key),
    addCanvas: (key: string) => {
      keys.add(key);
    },
    keys,
  };
}

describe('NusaKota Phase 2 — Isometric Graphics & Asset Pipeline Suite', () => {
  it('builds a complete, duplicate-free asset manifest covering all catalog assets', () => {
    const manifest = buildAssetManifest();
    assert.ok(manifest.length > 100, 'Manifest should contain terrain, roads, buildings, props, and effects');

    const keys = new Set<string>();
    for (const entry of manifest) {
      assert.equal(keys.has(entry.key), false, `Duplicate manifest key: ${entry.key}`);
      keys.add(entry.key);
      assert.ok(entry.width > 0 && entry.height > 0);
      assert.ok(entry.anchorX >= 0 && entry.anchorX <= 1);
      assert.ok(entry.anchorY >= 0 && entry.anchorY <= 1);
      assert.ok(entry.license.length > 0);
    }

    // Ensure every non-road building type has both day and night textures
    for (const b of BUILDING_ORDER) {
      if (b === 'road') continue;
      assert.ok(keys.has(getBuildingTextureKey(b, 1, 0, 'day')), `Missing day key for ${b}`);
      assert.ok(keys.has(getBuildingTextureKey(b, 1, 0, 'night')), `Missing night key for ${b}`);
    }
  });

  it('maps distinct visual texture keys for building levels 1, 2, and 3 across R/C/I zones', () => {
    const manifestKeys = new Set(buildAssetManifest().map((e) => e.key));
    for (const zone of ['residential', 'commercial', 'industrial'] as const) {
      const k1 = getBuildingTextureKey(zone, 1, 0, 'day');
      const k2 = getBuildingTextureKey(zone, 2, 0, 'day');
      const k3 = getBuildingTextureKey(zone, 3, 0, 'day');
      assert.notEqual(k1, k2);
      assert.notEqual(k2, k3);
      assert.notEqual(k1, k3);
      assert.ok(manifestKeys.has(k1) && manifestKeys.has(k2) && manifestKeys.has(k3));
    }
  });

  it('maps all 16 road connectivity bitmasks across land and bridge variants with accurate shapes', () => {
    const manifestKeys = new Set(buildAssetManifest().map((e) => e.key));

    assert.equal(classifyRoadShape(0), 'isolated');
    assert.equal(classifyRoadShape(1), 'dead_end');
    assert.equal(classifyRoadShape(1 | 4), 'straight');
    assert.equal(classifyRoadShape(2 | 8), 'straight');
    assert.equal(classifyRoadShape(1 | 2), 'corner');
    assert.equal(classifyRoadShape(1 | 2 | 4), 't_junction');
    assert.equal(classifyRoadShape(1 | 2 | 4 | 8), 'crossroads');

    for (let mask = 0; mask < 16; mask++) {
      for (const isBridge of [false, true]) {
        for (const mode of ['day', 'night'] as const) {
          const key = getRoadTextureKey(mask, isBridge, mode);
          assert.ok(manifestKeys.has(key), `Missing road texture key ${key}`);
        }
      }
    }
  });

  it('maps every terrain type and water animation frame to valid manifest keys', () => {
    const manifestKeys = new Set(buildAssetManifest().map((e) => e.key));
    for (const terrain of TERRAIN_TYPES) {
      for (const mode of ['day', 'night'] as const) {
        if (terrain === 'water') {
          for (let f = 0; f < 3; f++) {
            assert.ok(manifestKeys.has(getTerrainTextureKey(terrain, 0, mode, f)));
          }
        } else {
          assert.ok(manifestKeys.has(getTerrainTextureKey(terrain, 0, mode)));
        }
      }
    }
  });

  it('registers textures cleanly with memory accounting and resolves missing keys to fallback', () => {
    const manifest = buildAssetManifest().slice(0, 12);
    const registry = new TextureRegistry();
    const loader = new AssetLoader();
    const sink = createFakeSink();

    const report = loader.loadAll(
      manifest,
      sink,
      registry,
      () => ({} as HTMLCanvasElement)
    );

    assert.equal(report.loadedCount, manifest.length);
    assert.equal(report.errorCount, 0);
    assert.ok(registry.has(FALLBACK_TEXTURE_KEY));
    assert.ok(registry.getTotalBytes() > 0);
    assert.ok(registry.getTotalMegabytes() >= 0);

    // Missing key resolves safely to fallback
    assert.equal(registry.resolveKey('non_existent_texture_xyz'), FALLBACK_TEXTURE_KEY);
  });

  it('recovers gracefully from partial asset painting failures without aborting load', () => {
    const manifest = buildAssetManifest().slice(0, 6);
    const registry = new TextureRegistry();
    const loader = new AssetLoader();
    const sink = createFakeSink();
    const failingKey = manifest[2].key;

    const report = loader.loadAll(manifest, sink, registry, (entry) => {
      if (entry.key === failingKey) {
        throw new Error('Canvas allocation failure');
      }
      return {} as HTMLCanvasElement;
    });

    assert.equal(report.errorCount, 1);
    assert.equal(report.fallbackCount, 1);
    assert.equal(report.loadedCount, manifest.length - 1);
    assert.equal(registry.get(failingKey)?.isFallback, true);
    assert.equal(registry.getErrors().length, 1);
  });

  it('computes strictly monotonic isometric depth sorting across grid coordinates and layers', () => {
    // Later diagonal rows always sort in front of earlier ones
    assert.ok(getIsoDepth(1, 0, ISO_LAYER.BUILDING) > getIsoDepth(0, 0, ISO_LAYER.BUILDING));
    assert.ok(getIsoDepth(5, 6, ISO_LAYER.BUILDING) > getIsoDepth(5, 5, ISO_LAYER.BUILDING));
    assert.ok(getIsoDepth(17, 17, ISO_LAYER.TERRAIN) > getIsoDepth(0, 0, ISO_LAYER.FLOATING_TEXT));

    // Same tile layer stack ordering
    assert.ok(getIsoDepth(4, 4, ISO_LAYER.TERRAIN) < getIsoDepth(4, 4, ISO_LAYER.OVERLAY));
    assert.ok(getIsoDepth(4, 4, ISO_LAYER.OVERLAY) < getIsoDepth(4, 4, ISO_LAYER.ROAD));
    assert.ok(getIsoDepth(4, 4, ISO_LAYER.ROAD) < getIsoDepth(4, 4, ISO_LAYER.BUILDING));
    assert.ok(getIsoDepth(4, 4, ISO_LAYER.BUILDING) < getIsoDepth(4, 4, ISO_LAYER.BUILDING_FX));
    assert.ok(getIsoDepth(4, 4, ISO_LAYER.BUILDING_FX) < getIsoDepth(4, 4, ISO_LAYER.VEHICLE));
    assert.ok(getIsoDepth(4, 4, ISO_LAYER.VEHICLE) < getIsoDepth(4, 4, ISO_LAYER.PARTICLE));
  });

  it('generates distinct dirty-tracking signatures when visual tile state changes', () => {
    const base = computeTileVisualSignature('grass', 'residential', 1, 0, 0, false, true, true, true);
    const same = computeTileVisualSignature('grass', 'residential', 1, 0, 0, false, true, true, true);
    const levelUp = computeTileVisualSignature('grass', 'residential', 2, 0, 0, false, true, true, true);
    const night = computeTileVisualSignature('grass', 'residential', 1, 0, 0, true, true, true, true);
    const noPower = computeTileVisualSignature('grass', 'residential', 1, 0, 0, false, true, false, true);

    assert.equal(base, same);
    assert.notEqual(base, levelUp);
    assert.notEqual(base, night);
    assert.notEqual(base, noPower);
  });
});
