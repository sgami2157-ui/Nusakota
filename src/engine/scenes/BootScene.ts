import Phaser from 'phaser';
import { buildAssetManifest } from '../assets/AssetManifest';
import { AssetLoader } from '../assets/AssetLoader';
import { TextureRegistry } from '../assets/TextureRegistry';
import { paintAssetEntry } from '../assets/ProceduralArt';

export const BOOT_SCENE_KEY = 'BootScene';
export const CITY_SCENE_KEY = 'CityScene';

/**
 * Phaser 4.3 boot scene.
 * Bakes the procedural 2x supersampled isometric asset manifest into Phaser's
 * TextureManager and records metadata & memory usage in TextureRegistry.
 */
export class BootScene extends Phaser.Scene {
  constructor() {
    super({ key: BOOT_SCENE_KEY });
  }

  public create(): void {
    const registry = new TextureRegistry();
    const loader = new AssetLoader();
    const manifest = buildAssetManifest();

    const report = loader.loadAll(
      manifest,
      {
        exists: (key) => this.textures.exists(key),
        addCanvas: (key, canvas) => {
          this.textures.addCanvas(key, canvas);
        },
      },
      registry,
      paintAssetEntry
    );

    if (report.errorCount > 0 && typeof console !== 'undefined' && console.warn) {
      console.warn(
        `[NusaKota] AssetLoader finished with ${report.errorCount} fallback(s):`,
        registry.getErrors()
      );
    }

    this.registry.set('nusakotaTextureRegistry', registry);
    this.registry.set('nusakotaAssetReport', report);

    this.scene.start(CITY_SCENE_KEY);
  }
}
