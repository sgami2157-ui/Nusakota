import {
  BUILDING_CATALOG,
  CityMilestone,
  CityState,
  FloatingText,
  GameMode,
  MapPreset,
  Particle,
  SpeedLevel,
  Tile,
  ToolType,
  Vehicle,
} from '../../game/types';
import {
  advanceMonth,
  canPlaceBuilding,
  getTile,
  recalculateCity,
  saveCityToStorage,
  updateVehicles,
} from '../../game/simulation';
import { RoadNetwork } from '../../game/traffic/RoadNetwork';

export type RendererKind = 'phaser' | 'canvas-fallback';
export type EngineStatus = 'idle' | 'booting' | 'running' | 'paused' | 'hidden' | 'fallback' | 'destroyed';

export const MAX_PARTICLES = 180;
export const MAX_FLOATING_TEXTS = 40;

export interface EngineDiagnostics {
  renderer: RendererKind;
  status: EngineStatus;
  activeScene: string;
  fps: number;
  frameTimeMs: number;
  entityCount: number;
  particleCount: number;
  vehicleCount: number;
  activeSprites: number;
  textureCount: number;
  textureMemoryMB: number;
  assetLoadMs: number;
  assetErrors: number;
  paused: boolean;
  hidden: boolean;
  dpr: number;
  viewportWidth: number;
  viewportHeight: number;
  error: string | null;
}

export interface SimulationEvents {
  onMonthTick?: (result: {
    upgradedTiles: Tile[];
    unlockedMilestones: CityMilestone[];
    netIncome: number;
  }) => void;
  onUiSync?: () => void;
  onToast?: (title: string, message: string, tone: 'info' | 'success' | 'warning') => void;
  onSaveChanged?: (hasSave: boolean) => void;
  onSelectTile?: (pos: { x: number; y: number } | null) => void;
  onSound?: (
    kind: 'click' | 'build' | 'road' | 'bulldoze' | 'upgrade' | 'milestone' | 'coin' | 'error'
  ) => void;
}

/**
 * Controlled single-source-of-truth adapter between the authoritative TypeScript
 * simulation (CityState) and rendering engines (Phaser 4 or Canvas 2D fallback).
 *
 * Also keeps transient animation timestamps outside persisted CityState so
 * reloads never depend on stale session-relative performance.now() values.
 */
export class CityStateAdapter {
  private cityRef: CityState;
  private mode: GameMode = 'TITLE_MENU';
  private activeTool: ToolType = 'road';
  private hoverTile: { x: number; y: number } | null = null;
  private selectedTile: { x: number; y: number } | null = null;

  public readonly vehicles: Vehicle[] = [];
  public readonly particles: Particle[] = [];
  public readonly floatingTexts: FloatingText[] = [];
  public readonly roadNetwork = new RoadNetwork();

  // Transient animation clocks (NOT persisted into localStorage)
  private readonly builtAnimMap = new Map<string, number>();
  private readonly upgradeAnimMap = new Map<string, number>();

  private monthTimerSec = 0;
  private smokeTimerSec = 0;
  private nextEntityId = 1;
  private elapsedSec = 0;
  private events: SimulationEvents;

  constructor(initialCity: CityState, events: SimulationEvents = {}) {
    this.cityRef = initialCity;
    this.events = events;
    this.roadNetwork.syncWithCity(this.cityRef, true);
  }

  public setEvents(events: SimulationEvents): void {
    this.events = events;
  }

  /** Direct reference to the authoritative CityState (never duplicated). */
  public getCity(): CityState {
    return this.cityRef;
  }

  public replaceCity(nextCity: CityState, clearTransient = true): void {
    this.cityRef = nextCity;
    recalculateCity(this.cityRef);
    this.roadNetwork.syncWithCity(this.cityRef, true);
    if (clearTransient) {
      this.vehicles.length = 0;
      this.particles.length = 0;
      this.floatingTexts.length = 0;
      this.builtAnimMap.clear();
      this.upgradeAnimMap.clear();
      this.selectedTile = null;
      this.hoverTile = null;
      this.monthTimerSec = 0;
      this.smokeTimerSec = 0;
    }
    this.events.onSelectTile?.(this.selectedTile);
    this.events.onUiSync?.();
  }

  public getMode(): GameMode {
    return this.mode;
  }

  public setMode(mode: GameMode): void {
    this.mode = mode;
    if (mode !== 'PLAYING') {
      this.hoverTile = null;
    }
  }

  public getActiveTool(): ToolType {
    return this.activeTool;
  }

  public setActiveTool(tool: ToolType): void {
    this.activeTool = tool;
    if (tool !== 'select') {
      this.selectedTile = null;
      this.events.onSelectTile?.(null);
    }
  }

  public getHoverTile(): { x: number; y: number } | null {
    return this.hoverTile;
  }

  public setHoverTile(pos: { x: number; y: number } | null): void {
    this.hoverTile = pos;
  }

  public getSelectedTile(): { x: number; y: number } | null {
    return this.selectedTile;
  }

  public setSelectedTile(pos: { x: number; y: number } | null): void {
    this.selectedTile = pos;
    this.events.onSelectTile?.(pos);
  }

  public getElapsedSec(): number {
    return this.elapsedSec;
  }

  public getTransientBuiltAt(x: number, y: number): number {
    return this.builtAnimMap.get(`${x},${y}`) ?? 0;
  }

  public getTransientUpgradeAt(x: number, y: number): number {
    return this.upgradeAnimMap.get(`${x},${y}`) ?? 0;
  }

  public getEntityCount(): number {
    return (
      this.cityRef.economy.buildingCount +
      this.vehicles.length +
      this.particles.length +
      this.floatingTexts.length
    );
  }

  public setSpeed(speed: SpeedLevel): void {
    this.cityRef.speed = speed;
    this.events.onUiSync?.();
  }

  public toggleNight(): void {
    this.cityRef.isNight = !this.cityRef.isNight;
    this.events.onUiSync?.();
  }

  public setTaxRate(rate: number): void {
    this.cityRef.taxRate = rate;
    recalculateCity(this.cityRef);
    saveCityToStorage(this.cityRef);
    this.events.onSaveChanged?.(true);
    this.events.onUiSync?.();
  }

  public getMonthTimerSec(): number {
    return this.monthTimerSec;
  }

  public spawnBurst(
    gx: number,
    gy: number,
    kind: Particle['kind'],
    color: string,
    count = 8,
    baseZ = 4
  ): void {
    for (let i = 0; i < count; i++) {
      if (this.particles.length >= MAX_PARTICLES) {
        this.particles.shift();
      }
      const angle = (Math.PI * 2 * i) / count + Math.random() * 0.5;
      const speed = kind === 'smoke' ? 0.15 : 0.4 + Math.random() * 0.8;
      this.particles.push({
        id: this.nextEntityId++,
        worldX: gx + (Math.random() - 0.5) * 0.35,
        worldY: gy + (Math.random() - 0.5) * 0.35,
        z: baseZ + Math.random() * 6,
        vx: Math.cos(angle) * speed * (kind === 'smoke' ? 0.3 : 1),
        vy: Math.sin(angle) * speed * (kind === 'smoke' ? 0.3 : 1),
        vz: kind === 'smoke' ? 18 + Math.random() * 10 : 28 + Math.random() * 24,
        size: kind === 'smoke' ? 4 + Math.random() * 4 : 2.2 + Math.random() * 2.2,
        alpha: kind === 'smoke' ? 0.55 : 0.9,
        life: 0,
        maxLife: kind === 'smoke' ? 1.8 + Math.random() * 0.8 : 0.55 + Math.random() * 0.25,
        color,
        kind,
      });
    }
  }

  public spawnFloatingText(gx: number, gy: number, text: string, color: string, z = 22): void {
    if (this.floatingTexts.length >= MAX_FLOATING_TEXTS) {
      this.floatingTexts.shift();
    }
    this.floatingTexts.push({
      id: this.nextEntityId++,
      worldX: gx,
      worldY: gy,
      z,
      text,
      color,
      life: 0,
      maxLife: 1.25,
    });
  }

  public applyToolAt(gx: number, gy: number, isDrag = false, nowMs = performance.now()): boolean {
    const city = this.cityRef;
    const tool = this.activeTool;
    const tile = getTile(city, gx, gy);
    if (!tile) return false;

    if (tool === 'select') {
      if (!isDrag) {
        this.events.onSound?.('click');
        this.setSelectedTile({ x: gx, y: gy });
      }
      return true;
    }

    if (tool === 'bulldoze') {
      if (tile.building) {
        const wasRoad = tile.building === 'road';
        const refund = Math.round(BUILDING_CATALOG[tile.building].cost * 0.5);
        tile.building = null;
        tile.level = 1;
        tile.upgradeProgress = 0;
        city.money += refund;
        this.builtAnimMap.delete(`${gx},${gy}`);
        this.upgradeAnimMap.delete(`${gx},${gy}`);
        recalculateCity(city);
        if (wasRoad) {
          this.roadNetwork.syncWithCity(city);
        }
        this.events.onSound?.('bulldoze');
        this.spawnBurst(gx, gy, 'dust', '#d6ccc2', 10, 8);
        this.spawnFloatingText(gx, gy, `+$${refund.toLocaleString('id-ID')}`, '#10b981', 18);
        this.events.onUiSync?.();
        return true;
      }
      if (tile.terrain === 'forest' || tile.terrain === 'rock') {
        tile.terrain = 'grass';
        this.events.onSound?.('bulldoze');
        this.spawnBurst(gx, gy, 'dust', '#a3b18a', 7, 6);
        this.events.onUiSync?.();
        return true;
      }
      return false;
    }

    const check = canPlaceBuilding(city, gx, gy, tool);
    if (!check.ok) {
      if (!isDrag && check.reason) {
        this.events.onSound?.('error');
        this.events.onToast?.('Tidak Bisa Dibangun', check.reason, 'warning');
      }
      return false;
    }

    const def = BUILDING_CATALOG[tool];
    tile.building = tool;
    tile.level = 1;
    tile.upgradeProgress = 0;
    // Record transient animation start without mutating saved clock semantics
    this.builtAnimMap.set(`${gx},${gy}`, nowMs);
    tile.builtAt = nowMs;
    city.money -= def.cost;
    recalculateCity(city);
    if (tool === 'road') {
      this.roadNetwork.syncWithCity(city);
    }

    this.events.onSound?.(tool === 'road' ? 'road' : 'build');
    this.spawnBurst(gx, gy, 'dust', tool === 'road' ? '#cbd5e1' : '#f1f5f9', 8, 6);
    this.spawnFloatingText(gx, gy, `-$${def.cost.toLocaleString('id-ID')}`, '#e11d48', 20);
    this.events.onUiSync?.();
    return true;
  }

  public demolishAt(gx: number, gy: number): boolean {
    const city = this.cityRef;
    const tile = getTile(city, gx, gy);
    if (!tile || !tile.building) return false;
    const wasRoad = tile.building === 'road';
    const refund = Math.round(BUILDING_CATALOG[tile.building].cost * 0.5);
    tile.building = null;
    tile.level = 1;
    tile.upgradeProgress = 0;
    city.money += refund;
    this.builtAnimMap.delete(`${gx},${gy}`);
    this.upgradeAnimMap.delete(`${gx},${gy}`);
    recalculateCity(city);
    if (wasRoad) {
      this.roadNetwork.syncWithCity(city);
    }
    this.events.onSound?.('bulldoze');
    this.spawnBurst(gx, gy, 'dust', '#d6ccc2', 12, 8);
    this.spawnFloatingText(gx, gy, `+$${refund.toLocaleString('id-ID')}`, '#10b981', 18);
    this.events.onUiSync?.();
    return true;
  }

  /**
   * Single authoritative simulation step called by whichever renderer host is active.
   * Never invoked twice when Phaser is active.
   */
  public stepSimulation(rawDtSec: number, nowMs: number, autoSave = true): void {
    const dt = Math.min(0.05, Math.max(0.001, rawDtSec));
    this.elapsedSec += dt;

    const city = this.cityRef;

    // Monthly economy & growth tick (PLAYING mode only)
    if (this.mode === 'PLAYING' && city.speed > 0) {
      const interval = city.speed === 1 ? 4.5 : city.speed === 2 ? 2.2 : 1.05;
      this.monthTimerSec += dt;
      if (this.monthTimerSec >= interval) {
        this.monthTimerSec -= interval;
        const result = advanceMonth(city);

        if (result.netIncome > 0) {
          this.events.onSound?.('coin');
        }
        for (const up of result.upgradedTiles) {
          this.upgradeAnimMap.set(`${up.x},${up.y}`, nowMs);
          this.events.onSound?.('upgrade');
          this.spawnBurst(up.x, up.y, 'sparkle', '#fde047', 10, 26);
          this.spawnFloatingText(up.x, up.y, `Lv. ${up.level}!`, '#0ea5e9', 36);
        }
        for (const ms of result.unlockedMilestones) {
          this.events.onSound?.('milestone');
          this.events.onToast?.(
            `Pencapaian: ${ms.name}`,
            `Penduduk mencapai ${ms.popRequired} jiwa! Bonus +$${ms.reward.toLocaleString('id-ID')}.`,
            'success'
          );
        }

        this.events.onMonthTick?.(result);

        if (autoSave) {
          const saved = saveCityToStorage(city);
          this.events.onSaveChanged?.(saved);
        }
        this.events.onUiSync?.();
      }
    }

    // Capped ambient smoke puffs
    this.smokeTimerSec += dt;
    if (this.smokeTimerSec >= 0.45 && this.particles.length < MAX_PARTICLES - 12) {
      this.smokeTimerSec = 0;
      for (let y = 0; y < city.size; y++) {
        for (let x = 0; x < city.size; x++) {
          if (this.particles.length >= MAX_PARTICLES) break;
          const t = city.tiles[y][x];
          if ((t.building === 'industrial' || t.building === 'coal_power') && Math.random() < 0.35) {
            this.particles.push({
              id: this.nextEntityId++,
              worldX: x + 0.18,
              worldY: y - 0.15,
              z: t.building === 'coal_power' ? 42 : 34 + t.level * 5,
              vx: 0.14 + Math.random() * 0.08,
              vy: -0.06,
              vz: 14 + Math.random() * 8,
              size: 3.5 + Math.random() * 3,
              alpha: city.isNight ? 0.28 : 0.42,
              life: 0,
              maxLife: 2.1,
              color: t.building === 'coal_power' ? '#e2e8f0' : '#94a3b8',
              kind: 'smoke',
            });
          }
        }
      }
    }

    // Vehicles
    updateVehicles(city, this.vehicles, dt);

    // Particles
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life += dt;
      if (p.life >= p.maxLife) {
        this.particles.splice(i, 1);
        continue;
      }
      p.worldX += p.vx * dt;
      p.worldY += p.vy * dt;
      p.z += p.vz * dt;
      if (p.kind === 'dust' || p.kind === 'sparkle') {
        p.vz -= 52 * dt;
      } else if (p.kind === 'smoke') {
        p.size += dt * 3.2;
      }
    }

    // Floating texts
    for (let i = this.floatingTexts.length - 1; i >= 0; i--) {
      const ft = this.floatingTexts[i];
      ft.life += dt;
      ft.z += dt * 26;
      if (ft.life >= ft.maxLife) {
        this.floatingTexts.splice(i, 1);
      }
    }
  }

  public getPresetLabel(preset: MapPreset): string {
    return preset === 'valley'
      ? 'Lembah Hijau'
      : preset === 'bay'
      ? 'Teluk Kembar'
      : 'Pulau Tengah';
  }
}
