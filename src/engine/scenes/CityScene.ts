import Phaser from 'phaser';
import { CityStateAdapter, MAX_FLOATING_TEXTS, MAX_PARTICLES } from '../adapters/CityStateAdapter';
import { CameraController } from '../camera/CameraController';
import { InputController } from '../input/InputController';
import {
  BUILDING_CATALOG,
  BuildingType,
  Tile,
} from '../../game/types';
import { canPlaceBuilding, getRoadMask } from '../../game/simulation';
import { gridToIso, TILE_H, TILE_W } from '../../game/renderer';
import { BOOT_SCENE_KEY, CITY_SCENE_KEY } from './BootScene';
import {
  classifyRoadShape,
  getBuildingTextureKey,
  getEffectTextureKey,
  getPropTextureKey,
  getRoadTextureKey,
  getTerrainTextureKey,
  LightingMode,
} from '../assets/AssetManifest';
import { TextureRegistry } from '../assets/TextureRegistry';
import { LoadReport } from '../assets/AssetLoader';
import {
  applySpriteLayout,
  computeTileVisualSignature,
  getIsoDepth,
  ISO_GLOBAL_DEPTH,
  ISO_LAYER,
} from '../assets/SpriteFactory';

const LAND_ELEV = 10;
const HALF_W = TILE_W / 2;
const HALF_H = TILE_H / 2;
const MAX_VEHICLE_SPRITES = 28;
const SKY_TEXTURE_DAY = '__nusakota_sky_day__';
const SKY_TEXTURE_NIGHT = '__nusakota_sky_night__';

export interface SceneMetrics {
  fps: number;
  frameTimeMs: number;
  activeScene: string;
  activeSprites: number;
  textureCount: number;
  textureMemoryMB: number;
  assetLoadMs: number;
  assetErrors: number;
}

export interface CitySceneBridge {
  adapter: CityStateAdapter;
  cameraController: CameraController;
  inputController: InputController;
  getDpr: () => number;
  getViewport: () => { width: number; height: number };
  onFrameMetrics: (metrics: SceneMetrics) => void;
}

interface TileVisualSlot {
  signature: string;
  terrainKey: string;
  terrainSprite: Phaser.GameObjects.Image;
  roadSprite: Phaser.GameObjects.Image | null;
  lightSprite: Phaser.GameObjects.Image | null;
  buildingSprite: Phaser.GameObjects.Image | null;
  fxSprite: Phaser.GameObjects.Image | null; // rotor or beacon
  badgeSprite: Phaser.GameObjects.Image | null;
  baseBuildingScaleY: number;
  isForest: boolean;
  isWind: boolean;
  isSkyscraper: boolean;
  x: number;
  y: number;
}

const VEHICLE_FX_KEYS = [
  'vehicle_red',
  'vehicle_blue',
  'vehicle_amber',
  'vehicle_emerald',
  'vehicle_white',
  'vehicle_indigo',
] as const;

function colorToVehicleKey(hex: string): string {
  const lower = hex.toLowerCase();
  if (lower.includes('3b82f6')) return getEffectTextureKey('vehicle_blue');
  if (lower.includes('f59e0b')) return getEffectTextureKey('vehicle_amber');
  if (lower.includes('10b981')) return getEffectTextureKey('vehicle_emerald');
  if (lower.includes('f8fafc')) return getEffectTextureKey('vehicle_white');
  if (lower.includes('6366f1')) return getEffectTextureKey('vehicle_indigo');
  return getEffectTextureKey(VEHICLE_FX_KEYS[0]);
}

function hexToNumber(hex: string): number {
  const clean = hex.replace('#', '');
  const parsed = Number.parseInt(clean, 16);
  return Number.isFinite(parsed) ? parsed : 0xffffff;
}

/**
 * Native Phaser 4.3 Isometric City Scene.
 *
 * Renders terrain, auto-tiled roads/bridges, multi-level buildings, nature props,
 * animated wind rotors, street lighting pools, vehicles, particles, cloud shadows,
 * and floating text directly as batched GPU-accelerated Phaser display objects.
 */
export class CityScene extends Phaser.Scene {
  private bridge: CitySceneBridge | null = null;
  private registryMeta: TextureRegistry | null = null;
  private assetReport: LoadReport | null = null;

  private skyImage: Phaser.GameObjects.Image | null = null;
  private starGraphics: Phaser.GameObjects.Graphics | null = null;
  private overlayGraphics: Phaser.GameObjects.Graphics | null = null;
  private ghostSprite: Phaser.GameObjects.Image | null = null;
  private cloudSprites: Phaser.GameObjects.Image[] = [];

  private slots: TileVisualSlot[] = [];
  private builtGridSize = 0;
  private lastNightState: boolean | null = null;
  private lastWaterFrame = 0;
  private waterTimer = 0;
  private lastOverlaySignature = '';

  // Pooled dynamic objects (zero allocation inside frame loop)
  private vehicleSprites: Phaser.GameObjects.Image[] = [];
  private headlightSprites: Phaser.GameObjects.Image[] = [];
  private particleSprites: Phaser.GameObjects.Image[] = [];
  private floatingTextObjects: Phaser.GameObjects.Text[] = [];

  private smoothedFps = 60;
  private lastMetricsEmit = 0;

  constructor() {
    super({ key: CITY_SCENE_KEY });
  }

  public create(): void {
    const bridge = this.registry.get('nusakotaBridge') as CitySceneBridge | undefined;
    const texReg = this.registry.get('nusakotaTextureRegistry') as TextureRegistry | undefined;
    const report = this.registry.get('nusakotaAssetReport') as LoadReport | undefined;

    if (!bridge || !texReg) {
      throw new Error(`CityScene requires ${BOOT_SCENE_KEY} to populate registry.`);
    }

    this.bridge = bridge;
    this.registryMeta = texReg;
    this.assetReport = report ?? null;

    this.ensureSkyTextures();
    const { width, height } = bridge.getViewport();

    this.skyImage = this.add.image(0, 0, SKY_TEXTURE_DAY);
    this.skyImage.setOrigin(0, 0).setScrollFactor(0).setDepth(ISO_GLOBAL_DEPTH.SKY).setDisplaySize(width, height);

    this.starGraphics = this.add.graphics().setScrollFactor(0).setDepth(ISO_GLOBAL_DEPTH.STARS);
    this.drawStars(width, height);
    this.starGraphics.setVisible(false);

    this.overlayGraphics = this.add.graphics().setDepth(ISO_GLOBAL_DEPTH.OVERLAY);
    this.ghostSprite = this.add.image(0, 0, texReg.resolveKey('bldg_residential_lv1_v0_day'));
    this.ghostSprite.setVisible(false).setAlpha(0.68);

    // Pre-allocate object pools
    for (let i = 0; i < MAX_VEHICLE_SPRITES; i++) {
      const vKey = texReg.resolveKey(getEffectTextureKey('vehicle_red'));
      const vs = this.add.image(0, 0, vKey).setVisible(false);
      applySpriteLayout(vs, texReg, vKey, ISO_LAYER.VEHICLE);
      this.vehicleSprites.push(vs);

      const hKey = texReg.resolveKey(getEffectTextureKey('headlight_cone'));
      const hs = this.add.image(0, 0, hKey).setVisible(false).setAlpha(0.75);
      applySpriteLayout(hs, texReg, hKey, ISO_LAYER.VEHICLE - 1);
      this.headlightSprites.push(hs);
    }

    for (let i = 0; i < MAX_PARTICLES; i++) {
      const pKey = texReg.resolveKey(getEffectTextureKey('particle_circle'));
      const ps = this.add.image(0, 0, pKey).setVisible(false);
      this.particleSprites.push(ps);
    }

    for (let i = 0; i < MAX_FLOATING_TEXTS; i++) {
      const ft = this.add
        .text(0, 0, '', {
          fontFamily: '"Plus Jakarta Sans", system-ui, sans-serif',
          fontSize: '13px',
          fontStyle: 'bold',
          stroke: '#ffffff',
          strokeThickness: 3.5,
        })
        .setOrigin(0.5, 0.5)
        .setDepth(ISO_GLOBAL_DEPTH.FLOATING_TEXT)
        .setVisible(false);
      this.floatingTextObjects.push(ft);
    }

    // Drifting ambient clouds (daytime)
    const cKey = texReg.resolveKey(getEffectTextureKey('cloud_shadow'));
    for (let i = 0; i < 3; i++) {
      const cloud = this.add.image(-400 + i * 320, 80 + i * 165, cKey);
      applySpriteLayout(cloud, texReg, cKey, ISO_GLOBAL_DEPTH.CLOUD);
      cloud.setAlpha(0.42);
      this.cloudSprites.push(cloud);
    }

    this.rebuildGridSlots(bridge.adapter.getCity().size);
    this.syncCamera();

    this.events.once(Phaser.Scenes.Events.SHUTDOWN, this.cleanup, this);
    this.events.once(Phaser.Scenes.Events.DESTROY, this.cleanup, this);
  }

  private ensureSkyTextures(): void {
    const createGrad = (key: string, top: string, mid: string, bot: string) => {
      if (this.textures.exists(key)) return;
      const canvas = document.createElement('canvas');
      canvas.width = 4;
      canvas.height = 256;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      const g = ctx.createLinearGradient(0, 0, 0, 256);
      g.addColorStop(0, top);
      g.addColorStop(0.55, mid);
      g.addColorStop(1, bot);
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, 4, 256);
      this.textures.addCanvas(key, canvas);
    };

    createGrad(SKY_TEXTURE_DAY, '#d4f0fb', '#a9dcef', '#74bcdc');
    createGrad(SKY_TEXTURE_NIGHT, '#0b1026', '#152350', '#24386b');
  }

  private drawStars(width: number, height: number): void {
    if (!this.starGraphics) return;
    this.starGraphics.clear();
    this.starGraphics.fillStyle(0xf8fafc, 0.65);
    for (let i = 0; i < 42; i++) {
      const sx = ((i * 197.3) % 1) * width;
      const sy = ((i * 89.7) % 0.62) * height;
      this.starGraphics.fillCircle(sx, sy, i % 3 === 0 ? 1.5 : 1);
    }
  }

  public resizeViewport(width: number, height: number, _dpr: number): void {
    if (!this.sys || !this.sys.isActive()) return;
    const safeW = Math.max(1, Math.floor(width));
    const safeH = Math.max(1, Math.floor(height));
    this.scale.setGameSize(safeW, safeH);
    this.skyImage?.setDisplaySize(safeW, safeH);
    this.drawStars(safeW, safeH);
  }

  private clearGridSlots(): void {
    for (const s of this.slots) {
      s.terrainSprite.destroy();
      s.roadSprite?.destroy();
      s.lightSprite?.destroy();
      s.buildingSprite?.destroy();
      s.fxSprite?.destroy();
      s.badgeSprite?.destroy();
    }
    this.slots = [];
    this.builtGridSize = 0;
  }

  private rebuildGridSlots(size: number): void {
    this.clearGridSlots();
    const texReg = this.registryMeta;
    if (!texReg) return;

    this.builtGridSize = size;
    const fallback = texReg.resolveKey('terrain_grass_0_day');

    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const terrainSprite = this.add.image(0, 0, fallback);
        applySpriteLayout(terrainSprite, texReg, fallback, getIsoDepth(x, y, ISO_LAYER.TERRAIN));
        this.slots.push({
          signature: '',
          terrainKey: '',
          terrainSprite,
          roadSprite: null,
          lightSprite: null,
          buildingSprite: null,
          fxSprite: null,
          badgeSprite: null,
          baseBuildingScaleY: 1,
          isForest: false,
          isWind: false,
          isSkyscraper: false,
          x,
          y,
        });
      }
    }
  }

  private syncCamera(): void {
    const bridge = this.bridge;
    if (!bridge) return;
    const { cameraController, adapter } = bridge;
    const centerIsoY = ((adapter.getCity().size - 1) * TILE_H) / 2;
    const cam = this.cameras.main;
    cam.setZoom(cameraController.state.zoom);
    cam.centerOn(-cameraController.state.x, centerIsoY - cameraController.state.y);
  }

  public override update(_timeMs: number, deltaMs: number): void {
    const bridge = this.bridge;
    const texReg = this.registryMeta;
    if (!bridge || !texReg) return;

    const dtSec = Math.min(0.05, Math.max(0.001, deltaMs / 1000));
    const wallNow = performance.now();
    const { adapter, cameraController, inputController } = bridge;
    const city = adapter.getCity();

    // Update camera state
    if (adapter.getMode() === 'PLAYING') {
      cameraController.applyKeyboardPan(inputController.keysDown, dtSec);
    } else {
      cameraController.applyTitleDrift(adapter.getElapsedSec());
    }

    // Single authoritative simulation step
    adapter.stepSimulation(dtSec, wallNow, true);

    // Sync Phaser GPU camera
    this.syncCamera();

    if (this.builtGridSize !== city.size) {
      this.rebuildGridSlots(city.size);
    }

    const mode: LightingMode = city.isNight ? 'night' : 'day';
    const time = adapter.getElapsedSec();

    // Update sky/stars only when day/night switches
    if (this.lastNightState !== city.isNight) {
      this.lastNightState = city.isNight;
      this.skyImage?.setTexture(city.isNight ? SKY_TEXTURE_NIGHT : SKY_TEXTURE_DAY);
      this.starGraphics?.setVisible(city.isNight);
      for (const cloud of this.cloudSprites) {
        cloud.setVisible(!city.isNight);
      }
    }

    // Animated water frame advance (~1.8 Hz)
    this.waterTimer += dtSec;
    let waterChanged = false;
    if (this.waterTimer >= 0.55) {
      this.waterTimer = 0;
      this.lastWaterFrame = (this.lastWaterFrame + 1) % 3;
      waterChanged = true;
    }

    // Dirty-only tile sprite sync + lightweight live animations
    let activeSprites = 1 + this.cloudSprites.length;
    for (let i = 0; i < this.slots.length; i++) {
      const slot = this.slots[i];
      const tile = city.tiles[slot.y][slot.x];
      const isWater = tile.terrain === 'water';
      const roadMask = tile.building === 'road' ? getRoadMask(city, slot.x, slot.y) : 0;

      const sig = computeTileVisualSignature(
        tile.terrain,
        tile.building,
        tile.level,
        tile.variant,
        roadMask,
        city.isNight,
        tile.hasRoad,
        tile.powered,
        tile.watered
      );

      const { sx, sy } = gridToIso(slot.x, slot.y);
      const tileY = isWater ? sy : sy - LAND_ELEV;

      if (sig !== slot.signature || (isWater && waterChanged)) {
        slot.signature = sig;
        this.updateSlotVisuals(slot, tile, sx, tileY, roadMask, mode, texReg);
      }

      // Live subtle animations on existing sprites (no texture swaps / no allocations)
      if (slot.isForest && slot.buildingSprite) {
        slot.buildingSprite.setRotation(Math.sin(time * 1.45 + slot.x * 0.9 + slot.y * 0.6) * 0.025);
      }
      if (slot.isWind && slot.fxSprite) {
        slot.fxSprite.setRotation(time * 2.15 + slot.x * 0.7 + slot.y * 0.3);
      }
      if (slot.isSkyscraper && slot.fxSprite) {
        slot.fxSprite.setVisible(city.isNight && Math.sin(time * 4 + slot.x) > 0);
      }
      if (slot.badgeSprite && slot.badgeSprite.visible) {
        const baseY = tileY - (tile.level === 3 ? 74 : tile.level === 2 ? 48 : 30);
        slot.badgeSprite.setY(baseY + Math.sin(time * 3.8 + slot.x + slot.y) * 2.5);
      }

      // Construction / upgrade spring pop-in animation using transient clocks
      if (slot.buildingSprite && tile.building && tile.building !== 'road') {
        const builtAt = adapter.getTransientBuiltAt(slot.x, slot.y) || tile.builtAt;
        const upgAt = adapter.getTransientUpgradeAt(slot.x, slot.y) || tile.upgradeAnimAt;
        const buildAge = (wallNow - builtAt) / 280;
        const upgAge = (wallNow - upgAt) / 360;
        if (buildAge >= 0 && buildAge < 1) {
          const factor = 0.25 + 0.75 * (1 - Math.pow(1 - buildAge, 3));
          slot.buildingSprite.setScale(slot.buildingSprite.scaleX, slot.baseBuildingScaleY * factor);
        } else if (upgAge >= 0 && upgAge < 1) {
          const factor = 1 + Math.sin(upgAge * Math.PI) * 0.2;
          slot.buildingSprite.setScale(slot.buildingSprite.scaleX, slot.baseBuildingScaleY * factor);
        } else if (Math.abs(slot.buildingSprite.scaleY - slot.baseBuildingScaleY) > 0.001) {
          slot.buildingSprite.setScale(slot.buildingSprite.scaleX, slot.baseBuildingScaleY);
        }
      }

      activeSprites += 1;
      if (slot.roadSprite?.visible) activeSprites++;
      if (slot.lightSprite?.visible) activeSprites++;
      if (slot.buildingSprite?.visible) activeSprites++;
      if (slot.fxSprite?.visible) activeSprites++;
      if (slot.badgeSprite?.visible) activeSprites++;
    }

    // Update hover / selected / radius overlays (only redraw when changed)
    this.updateOverlays(adapter, texReg, mode);

    // Update pooled vehicles
    activeSprites += this.updateVehicleSprites(adapter, texReg);

    // Update pooled particles
    activeSprites += this.updateParticleSprites(adapter, texReg);

    // Update pooled floating texts
    activeSprites += this.updateFloatingTexts(adapter);

    // Drift cloud shadows in daytime
    if (!city.isNight) {
      for (let i = 0; i < this.cloudSprites.length; i++) {
        const cx = ((time * (14 + i * 5) + i * 360) % 1320) - 660;
        this.cloudSprites[i].setPosition(cx, 120 + i * 165);
      }
    }

    // Throttled diagnostics emission (~2 Hz)
    const instFps = deltaMs > 0 ? Math.min(240, 1000 / deltaMs) : 60;
    this.smoothedFps = this.smoothedFps * 0.85 + instFps * 0.15;
    if (wallNow - this.lastMetricsEmit >= 500) {
      this.lastMetricsEmit = wallNow;
      bridge.onFrameMetrics({
        fps: Math.round(this.smoothedFps),
        frameTimeMs: Number(deltaMs.toFixed(1)),
        activeScene: `${CITY_SCENE_KEY} (Native)`,
        activeSprites,
        textureCount: texReg.getCount(),
        textureMemoryMB: texReg.getTotalMegabytes(),
        assetLoadMs: this.assetReport?.durationMs ?? 0,
        assetErrors: this.assetReport?.errorCount ?? 0,
      });
    }
  }

  private updateSlotVisuals(
    slot: TileVisualSlot,
    tile: Tile,
    sx: number,
    tileY: number,
    roadMask: number,
    mode: LightingMode,
    texReg: TextureRegistry
  ): void {
    const isNight = mode === 'night';

    // 1. Terrain sprite
    const terrainKey = getTerrainTextureKey(tile.terrain, tile.variant, mode, this.lastWaterFrame);
    if (slot.terrainKey !== terrainKey) {
      slot.terrainKey = terrainKey;
      slot.terrainSprite.setTexture(texReg.resolveKey(terrainKey));
      applySpriteLayout(slot.terrainSprite, texReg, terrainKey, getIsoDepth(slot.x, slot.y, ISO_LAYER.TERRAIN));
    }
    slot.terrainSprite.setPosition(sx, tileY);

    // 2. Road / Bridge sprite + night streetlamp glow
    if (tile.building === 'road') {
      const roadKey = getRoadTextureKey(roadMask, tile.terrain === 'water', mode);
      if (!slot.roadSprite) {
        slot.roadSprite = this.add.image(sx, tileY, texReg.resolveKey(roadKey));
      } else {
        slot.roadSprite.setTexture(texReg.resolveKey(roadKey)).setVisible(true);
      }
      slot.roadSprite.setPosition(sx, tileY);
      applySpriteLayout(slot.roadSprite, texReg, roadKey, getIsoDepth(slot.x, slot.y, ISO_LAYER.ROAD));

      const shape = classifyRoadShape(roadMask);
      const showLampGlow =
        isNight &&
        (shape === 'crossroads' || shape === 't_junction' || shape === 'corner' || tile.terrain === 'water');
      if (showLampGlow) {
        const lKey = getEffectTextureKey('light_pool');
        if (!slot.lightSprite) {
          slot.lightSprite = this.add.image(sx, tileY, texReg.resolveKey(lKey));
        } else {
          slot.lightSprite.setVisible(true);
        }
        slot.lightSprite.setPosition(sx, tileY - 2).setAlpha(0.75);
        applySpriteLayout(slot.lightSprite, texReg, lKey, getIsoDepth(slot.x, slot.y, ISO_LAYER.LIGHT_POOL));
      } else if (slot.lightSprite) {
        slot.lightSprite.setVisible(false);
      }
    } else {
      slot.roadSprite?.setVisible(false);
      slot.lightSprite?.setVisible(false);
    }

    // 3. Building or natural prop sprite
    slot.isForest = false;
    slot.isWind = false;
    slot.isSkyscraper = false;

    if (tile.building && tile.building !== 'road') {
      const bKey = getBuildingTextureKey(tile.building, tile.level, tile.variant, mode);
      if (!slot.buildingSprite) {
        slot.buildingSprite = this.add.image(sx, tileY, texReg.resolveKey(bKey));
      } else {
        slot.buildingSprite.setTexture(texReg.resolveKey(bKey)).setVisible(true);
      }
      slot.buildingSprite.setPosition(sx, tileY).setRotation(0);
      applySpriteLayout(slot.buildingSprite, texReg, bKey, getIsoDepth(slot.x, slot.y, ISO_LAYER.BUILDING));
      slot.baseBuildingScaleY = slot.buildingSprite.scaleY;

      // Animated FX attachments (wind rotor / skyscraper aviation beacon)
      if (tile.building === 'wind_power') {
        slot.isWind = true;
        const rKey = getEffectTextureKey('wind_rotor');
        if (!slot.fxSprite) {
          slot.fxSprite = this.add.image(sx, tileY - 48, texReg.resolveKey(rKey));
        } else {
          slot.fxSprite.setTexture(texReg.resolveKey(rKey)).setVisible(true);
        }
        slot.fxSprite.setPosition(sx, tileY - 48);
        applySpriteLayout(slot.fxSprite, texReg, rKey, getIsoDepth(slot.x, slot.y, ISO_LAYER.BUILDING_FX));
      } else if (tile.building === 'commercial' && tile.level === 3) {
        slot.isSkyscraper = true;
        const pKey = getEffectTextureKey('particle_circle');
        if (!slot.fxSprite) {
          slot.fxSprite = this.add.image(sx, tileY - 94, texReg.resolveKey(pKey));
        } else {
          slot.fxSprite.setTexture(texReg.resolveKey(pKey));
        }
        slot.fxSprite
          .setPosition(sx, tileY - 94)
          .setDisplaySize(5, 5)
          .setTint(0xef4444)
          .setDepth(getIsoDepth(slot.x, slot.y, ISO_LAYER.BUILDING_FX))
          .setVisible(isNight);
      } else if (slot.fxSprite) {
        slot.fxSprite.setVisible(false);
      }

      // Utility warning badges
      const isZone =
        tile.building === 'residential' ||
        tile.building === 'commercial' ||
        tile.building === 'industrial';
      if (isZone && (!tile.hasRoad || !tile.powered || !tile.watered)) {
        const badgeKey = !tile.hasRoad
          ? getEffectTextureKey('badge_road')
          : !tile.powered
          ? getEffectTextureKey('badge_power')
          : getEffectTextureKey('badge_water');
        if (!slot.badgeSprite) {
          slot.badgeSprite = this.add.image(sx, tileY - 30, texReg.resolveKey(badgeKey));
        } else {
          slot.badgeSprite.setTexture(texReg.resolveKey(badgeKey)).setVisible(true);
        }
        slot.badgeSprite.setX(sx);
        applySpriteLayout(slot.badgeSprite, texReg, badgeKey, getIsoDepth(slot.x, slot.y, ISO_LAYER.BADGE));
      } else if (slot.badgeSprite) {
        slot.badgeSprite.setVisible(false);
      }
    } else if (!tile.building && (tile.terrain === 'forest' || tile.terrain === 'rock')) {
      const propName =
        tile.terrain === 'forest'
          ? tile.variant % 2 === 0
            ? 'forest_a'
            : 'forest_b'
          : tile.variant % 2 === 0
          ? 'rock_a'
          : 'rock_b';
      slot.isForest = tile.terrain === 'forest';
      const pKey = getPropTextureKey(propName, mode);
      if (!slot.buildingSprite) {
        slot.buildingSprite = this.add.image(sx, tileY, texReg.resolveKey(pKey));
      } else {
        slot.buildingSprite.setTexture(texReg.resolveKey(pKey)).setVisible(true);
      }
      slot.buildingSprite.setPosition(sx, tileY).setRotation(0);
      applySpriteLayout(slot.buildingSprite, texReg, pKey, getIsoDepth(slot.x, slot.y, ISO_LAYER.BUILDING));
      slot.baseBuildingScaleY = slot.buildingSprite.scaleY;
      slot.fxSprite?.setVisible(false);
      slot.badgeSprite?.setVisible(false);
    } else {
      slot.buildingSprite?.setVisible(false);
      slot.fxSprite?.setVisible(false);
      slot.badgeSprite?.setVisible(false);
    }
  }

  private updateOverlays(
    adapter: CityStateAdapter,
    texReg: TextureRegistry,
    mode: LightingMode
  ): void {
    const g = this.overlayGraphics;
    const ghost = this.ghostSprite;
    if (!g || !ghost) return;

    const city = adapter.getCity();
    const isPlaying = adapter.getMode() === 'PLAYING';
    const hover = isPlaying ? adapter.getHoverTile() : null;
    const sel = isPlaying ? adapter.getSelectedTile() : null;
    const tool = adapter.getActiveTool();

    const sig = `${isPlaying}|${hover?.x ?? -1},${hover?.y ?? -1}|${sel?.x ?? -1},${sel?.y ?? -1}|${tool}|${city.money}|${mode}`;
    if (sig === this.lastOverlaySignature) return;
    this.lastOverlaySignature = sig;

    g.clear();
    ghost.setVisible(false);

    if (!isPlaying) return;

    const drawDiamondOutline = (cx: number, cy: number, color: number, alpha: number, width: number, fillAlpha = 0) => {
      const hw = HALF_W * 0.96;
      const hh = HALF_H * 0.96;
      if (fillAlpha > 0) {
        g.fillStyle(color, fillAlpha);
        g.beginPath();
        g.moveTo(cx, cy - hh);
        g.lineTo(cx + hw, cy);
        g.lineTo(cx, cy + hh);
        g.lineTo(cx - hw, cy);
        g.closePath();
        g.fillPath();
      }
      if (width > 0) {
        g.lineStyle(width, color, alpha);
        g.beginPath();
        g.moveTo(cx, cy - hh);
        g.lineTo(cx + hw, cy);
        g.lineTo(cx, cy + hh);
        g.lineTo(cx - hw, cy);
        g.closePath();
        g.strokePath();
      }
    };

    // Influence radius preview
    let radiusInfo: { cx: number; cy: number; r: number; color: number } | null = null;
    if (hover && tool !== 'select' && tool !== 'bulldoze') {
      const def = BUILDING_CATALOG[tool];
      if (def.happinessRadius > 0) {
        radiusInfo = { cx: hover.x, cy: hover.y, r: def.happinessRadius, color: 0x22c55e };
      } else if (def.pollutionRadius > 0 && def.pollutionAmount > 0) {
        radiusInfo = { cx: hover.x, cy: hover.y, r: def.pollutionRadius, color: 0xea580c };
      }
    } else if (sel) {
      const selTile = city.tiles[sel.y]?.[sel.x];
      if (selTile?.building) {
        const def = BUILDING_CATALOG[selTile.building];
        if (def.happinessRadius > 0) {
          radiusInfo = { cx: sel.x, cy: sel.y, r: def.happinessRadius, color: 0x22c55e };
        } else if (def.pollutionRadius > 0 && def.pollutionAmount > 0) {
          radiusInfo = { cx: sel.x, cy: sel.y, r: def.pollutionRadius, color: 0xea580c };
        }
      }
    }

    if (radiusInfo) {
      for (let y = 0; y < city.size; y++) {
        for (let x = 0; x < city.size; x++) {
          if (Math.hypot(x - radiusInfo.cx, y - radiusInfo.cy) <= radiusInfo.r) {
            const tile = city.tiles[y][x];
            const { sx, sy } = gridToIso(x, y);
            const ty = tile.terrain === 'water' ? sy : sy - LAND_ELEV;
            drawDiamondOutline(sx, ty, radiusInfo.color, 0, 0, 0.22);
          }
        }
      }
    }

    if (sel) {
      const tile = city.tiles[sel.y]?.[sel.x];
      if (tile) {
        const { sx, sy } = gridToIso(sel.x, sel.y);
        const ty = tile.terrain === 'water' ? sy : sy - LAND_ELEV;
        drawDiamondOutline(sx, ty, 0xffffff, 1, 2.6);
        drawDiamondOutline(sx, ty, 0x0ea5e9, 0.95, 1.4);
      }
    }

    if (hover) {
      const tile = city.tiles[hover.y]?.[hover.x];
      if (tile) {
        const { sx, sy } = gridToIso(hover.x, hover.y);
        const ty = tile.terrain === 'water' ? sy : sy - LAND_ELEV;

        if (tool === 'select') {
          drawDiamondOutline(sx, ty, 0xffffff, 0.9, 2);
        } else if (tool === 'bulldoze') {
          drawDiamondOutline(sx, ty, 0xef4444, 1, 2, 0.3);
        } else {
          const check = canPlaceBuilding(city, hover.x, hover.y, tool);
          drawDiamondOutline(
            sx,
            ty,
            check.ok ? 0x10b981 : 0xef4444,
            1,
            2,
            check.ok ? 0.26 : 0.32
          );
          if (check.ok) {
            const gKey =
              tool === 'road'
                ? getRoadTextureKey(getRoadMask(city, hover.x, hover.y), tile.terrain === 'water', mode)
                : getBuildingTextureKey(tool as BuildingType, 1, tile.variant, mode);
            ghost.setTexture(texReg.resolveKey(gKey)).setPosition(sx, ty).setVisible(true);
            applySpriteLayout(ghost, texReg, gKey, getIsoDepth(hover.x, hover.y, ISO_LAYER.BUILDING) + 2);
          }
        }
      }
    }
  }

  private updateVehicleSprites(adapter: CityStateAdapter, texReg: TextureRegistry): number {
    const vehicles = adapter.vehicles;
    const isNight = adapter.getCity().isNight;
    let visibleCount = 0;

    for (let i = 0; i < MAX_VEHICLE_SPRITES; i++) {
      const vs = this.vehicleSprites[i];
      const hs = this.headlightSprites[i];
      const v = vehicles[i];

      if (!v) {
        vs.setVisible(false);
        hs.setVisible(false);
        continue;
      }

      const wx = v.fromX + (v.toX - v.fromX) * v.progress;
      const wy = v.fromY + (v.toY - v.fromY) * v.progress;
      const dx = v.toX - v.fromX;
      const dy = v.toY - v.fromY;
      const lx = wx - dy * v.laneOffset;
      const ly = wy + dx * v.laneOffset;
      const { sx, sy } = gridToIso(lx, ly);
      const vy = sy - LAND_ELEV;

      const vKey = colorToVehicleKey(v.color);
      vs.setTexture(texReg.resolveKey(vKey))
        .setPosition(sx, vy)
        .setDepth(getIsoDepth(Math.round(wx), Math.round(wy), ISO_LAYER.VEHICLE))
        .setVisible(true);
      visibleCount++;

      if (isNight) {
        const hx = (dx - dy) * 8;
        const hy = (dx + dy) * 4;
        hs.setPosition(sx + hx, vy + hy)
          .setDepth(getIsoDepth(Math.round(wx), Math.round(wy), ISO_LAYER.VEHICLE - 1))
          .setVisible(true);
        visibleCount++;
      } else {
        hs.setVisible(false);
      }
    }

    return visibleCount;
  }

  private updateParticleSprites(adapter: CityStateAdapter, texReg: TextureRegistry): number {
    const particles = adapter.particles;
    let visibleCount = 0;

    for (let i = 0; i < MAX_PARTICLES; i++) {
      const ps = this.particleSprites[i];
      const p = particles[i];
      if (!p) {
        ps.setVisible(false);
        continue;
      }

      const { sx, sy } = gridToIso(p.worldX, p.worldY);
      const alpha = Math.max(0, 1 - p.life / p.maxLife) * p.alpha;
      const texKey =
        p.kind === 'sparkle'
          ? getEffectTextureKey('particle_sparkle')
          : getEffectTextureKey('particle_circle');

      ps.setTexture(texReg.resolveKey(texKey))
        .setPosition(sx, sy - LAND_ELEV - p.z)
        .setDisplaySize(p.size * 2, p.size * 2)
        .setTint(hexToNumber(p.color))
        .setAlpha(alpha)
        .setDepth(ISO_GLOBAL_DEPTH.PARTICLE)
        .setVisible(true);
      visibleCount++;
    }

    return visibleCount;
  }

  private updateFloatingTexts(adapter: CityStateAdapter): number {
    const texts = adapter.floatingTexts;
    const isNight = adapter.getCity().isNight;
    const strokeCol = isNight ? '#0f172a' : '#ffffff';
    let visibleCount = 0;

    for (let i = 0; i < MAX_FLOATING_TEXTS; i++) {
      const obj = this.floatingTextObjects[i];
      const ft = texts[i];
      if (!ft) {
        obj.setVisible(false);
        continue;
      }

      const { sx, sy } = gridToIso(ft.worldX, ft.worldY);
      const t = ft.life / ft.maxLife;
      const alpha = t < 0.2 ? t / 0.2 : Math.max(0, 1 - (t - 0.2) / 0.8);

      obj
        .setText(ft.text)
        .setColor(ft.color)
        .setStroke(strokeCol, 3.5)
        .setPosition(sx, sy - LAND_ELEV - ft.z)
        .setAlpha(alpha)
        .setVisible(true);
      visibleCount++;
    }

    return visibleCount;
  }

  private cleanup(): void {
    this.clearGridSlots();
    this.skyImage?.destroy();
    this.starGraphics?.destroy();
    this.overlayGraphics?.destroy();
    this.ghostSprite?.destroy();
    for (const c of this.cloudSprites) c.destroy();
    for (const v of this.vehicleSprites) v.destroy();
    for (const h of this.headlightSprites) h.destroy();
    for (const p of this.particleSprites) p.destroy();
    for (const t of this.floatingTextObjects) t.destroy();
    this.cloudSprites = [];
    this.vehicleSprites = [];
    this.headlightSprites = [];
    this.particleSprites = [];
    this.floatingTextObjects = [];
    this.bridge = null;
    this.registryMeta = null;
  }
}
