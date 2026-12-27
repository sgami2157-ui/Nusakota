import { AssetEntry } from './AssetManifest';
import { FALLBACK_TEXTURE_KEY, TextureRegistry } from './TextureRegistry';

export type AssetPainter = (entry: AssetEntry) => HTMLCanvasElement | null;

export interface TextureSink {
  exists: (key: string) => boolean;
  addCanvas: (key: string, canvas: HTMLCanvasElement) => void;
}

export interface LoadReport {
  loadedCount: number;
  fallbackCount: number;
  errorCount: number;
  totalBytes: number;
  durationMs: number;
}

/**
 * Loads / bakes manifest entries into a TextureSink (Phaser TextureManager or test mock)
 * and registers metadata in TextureRegistry. Never aborts the entire boot if a single
 * asset fails — registers a visible safe fallback texture instead.
 */
export class AssetLoader {
  public loadAll(
    manifest: AssetEntry[],
    sink: TextureSink,
    registry: TextureRegistry,
    painter: AssetPainter,
    onProgress?: (ratio: number, key: string) => void
  ): LoadReport {
    const startMs = typeof performance !== 'undefined' ? performance.now() : 0;
    let loadedCount = 0;
    let fallbackCount = 0;
    let errorCount = 0;

    // Ensure universal fallback texture exists first
    if (!sink.exists(FALLBACK_TEXTURE_KEY)) {
      const fbEntry: AssetEntry = {
        key: FALLBACK_TEXTURE_KEY,
        category: 'effects',
        width: 68,
        height: 34,
        anchorX: 0.5,
        anchorY: 0.5,
        supersample: 1,
        license: 'Original Procedural Artwork (NusaKota / MIT)',
        source: 'procedural',
      };
      const fbCanvas = painter(fbEntry);
      if (fbCanvas) {
        sink.addCanvas(FALLBACK_TEXTURE_KEY, fbCanvas);
      }
      registry.register(fbEntry, true);
    }

    const total = Math.max(1, manifest.length);

    for (let i = 0; i < manifest.length; i++) {
      const entry = manifest[i];
      try {
        if (sink.exists(entry.key)) {
          registry.register(entry, false);
          loadedCount++;
        } else {
          const canvas = painter(entry);
          if (!canvas) {
            throw new Error(`Painter returned null canvas for "${entry.key}"`);
          }
          sink.addCanvas(entry.key, canvas);
          registry.register(entry, false);
          loadedCount++;
        }
      } catch (err) {
        errorCount++;
        fallbackCount++;
        const msg = err instanceof Error ? err.message : String(err);
        registry.recordError(entry.key, msg);
        // Register entry pointing to safe fallback so scene never crashes
        registry.register({ ...entry, width: 68, height: 34 }, true);
      }
      onProgress?.((i + 1) / total, entry.key);
    }

    const endMs = typeof performance !== 'undefined' ? performance.now() : startMs;
    return {
      loadedCount,
      fallbackCount,
      errorCount,
      totalBytes: registry.getTotalBytes(),
      durationMs: Number((endMs - startMs).toFixed(1)),
    };
  }
}
