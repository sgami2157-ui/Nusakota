import { describe, it, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { generateCity } from '../src/game/mapGen';
import {
  loadCityFromStorage,
  recalculateCity,
  saveCityToStorage,
} from '../src/game/simulation';
import {
  CityStateAdapter,
  MAX_FLOATING_TEXTS,
  MAX_PARTICLES,
} from '../src/engine/adapters/CityStateAdapter';
import { CameraController } from '../src/engine/camera/CameraController';
import { DRAG_THRESHOLD_PX, InputController } from '../src/engine/input/InputController';
import { GameHost, PhaserGameLike, PhaserRuntimeDeps } from '../src/engine/GameHost';
import { gridToIso, TILE_H } from '../src/game/renderer';
import { STORAGE_KEY } from '../src/game/types';

class MemoryStorage {
  private map = new Map<string, string>();
  get length() {
    return this.map.size;
  }
  clear() {
    this.map.clear();
  }
  getItem(key: string) {
    return this.map.get(key) ?? null;
  }
  key(index: number) {
    return Array.from(this.map.keys())[index] ?? null;
  }
  removeItem(key: string) {
    this.map.delete(key);
  }
  setItem(key: string, value: string) {
    this.map.set(key, value);
  }
}

interface FakeCanvas {
  style: Record<string, string>;
  width: number;
  height: number;
  getContext: () => Record<string, unknown> | null;
  remove: () => void;
}

class FakeContainer {
  public clientWidth = 1024;
  public clientHeight = 768;
  public children: FakeCanvas[] = [];
  appendChild(el: FakeCanvas) {
    this.children.push(el);
    return el;
  }
  addEventListener() {}
  removeEventListener() {}
  setPointerCapture() {}
  getBoundingClientRect() {
    return { left: 0, top: 0, width: this.clientWidth, height: this.clientHeight };
  }
}

const memoryStorage = new MemoryStorage();
Object.defineProperty(globalThis, 'localStorage', {
  value: memoryStorage,
  configurable: true,
});

function installFakeDom() {
  const prevDoc = (globalThis as { document?: unknown }).document;
  (globalThis as { document: unknown }).document = {
    hidden: false,
    createElement: (tag: string) => {
      if (tag === 'canvas') {
        const canvas: FakeCanvas = {
          style: {},
          width: 0,
          height: 0,
          getContext: () => null, // skips RAF loop in pure Node tests
          remove: () => {},
        };
        return canvas;
      }
      return {};
    },
    addEventListener: () => {},
    removeEventListener: () => {},
  };
  return () => {
    (globalThis as { document?: unknown }).document = prevDoc;
  };
}

function createFakePhaserTracker() {
  let createCalls = 0;
  let destroyCalls = 0;
  let sleepCalls = 0;
  let wakeCalls = 0;

  const deps: PhaserRuntimeDeps = {
    async createPhaserGame() {
      createCalls++;
      const game: PhaserGameLike = {
        destroy: () => {
          destroyCalls++;
        },
        loop: {
          sleep: () => {
            sleepCalls++;
          },
          wake: () => {
            wakeCalls++;
          },
        },
        events: {
          on: () => {},
        },
      };
      return game;
    },
  };

  return {
    deps,
    get stats() {
      return { createCalls, destroyCalls, sleepCalls, wakeCalls };
    },
  };
}

describe('NusaKota Phase 1 — Engine Integration Suite', () => {
  beforeEach(() => {
    memoryStorage.clear();
  });

  it('initializes Phaser once, prevents duplicate mounts, and destroys cleanly on unmount', async () => {
    const city = generateCity('valley', 10);
    recalculateCity(city);
    const adapter = new CityStateAdapter(city);
    const tracker = createFakePhaserTracker();
    const container = new FakeContainer() as unknown as HTMLElement;

    const host = new GameHost({
      container,
      adapter,
      runtimeDeps: tracker.deps,
    });

    await host.mount('phaser');
    await host.mount('phaser'); // duplicate call must be ignored

    assert.equal(tracker.stats.createCalls, 1);
    assert.equal(host.isPhaserActive(), true);
    assert.equal(host.isFallbackActive(), false);
    assert.equal(host.getDiagnostics().renderer, 'phaser');
    assert.equal(host.getDiagnostics().status, 'running');

    host.destroy();
    assert.equal(tracker.stats.destroyCalls, 1);
    assert.equal(host.isPhaserActive(), false);
    assert.equal(host.getDiagnostics().status, 'destroyed');
  });

  it('handles React StrictMode remount cleanly without duplicate active instances or state loss', async () => {
    const city = generateCity('bay', 22);
    recalculateCity(city);
    city.money = 19500;
    const adapter = new CityStateAdapter(city);
    const tracker = createFakePhaserTracker();
    const container = new FakeContainer() as unknown as HTMLElement;

    const host1 = new GameHost({ container, adapter, runtimeDeps: tracker.deps });
    await host1.mount('phaser');
    host1.destroy();

    const host2 = new GameHost({ container, adapter, runtimeDeps: tracker.deps });
    await host2.mount('phaser');

    assert.equal(tracker.stats.createCalls, 2);
    assert.equal(tracker.stats.destroyCalls, 1); // first destroyed before second mounted
    assert.equal(host2.adapter.getCity(), city); // exact same authoritative CityState ref
    assert.equal(host2.adapter.getCity().money, 19500);

    host2.destroy();
    assert.equal(tracker.stats.destroyCalls, 2);
  });

  it('activates Canvas 2D fallback automatically when Phaser initialization fails without duplicate rendering', async () => {
    const restoreDom = installFakeDom();
    try {
      const city = generateCity('island', 33);
      recalculateCity(city);
      const adapter = new CityStateAdapter(city);
      const container = new FakeContainer() as unknown as HTMLElement;

      const failingDeps: PhaserRuntimeDeps = {
        async createPhaserGame() {
          throw new Error('Simulated WebGL failure');
        },
      };

      const host = new GameHost({
        container,
        adapter,
        runtimeDeps: failingDeps,
      });

      await host.mount('phaser');

      assert.equal(host.isPhaserActive(), false);
      assert.equal(host.isFallbackActive(), true);
      assert.equal(host.getDiagnostics().renderer, 'canvas-fallback');
      assert.equal(host.getDiagnostics().status, 'fallback');
      assert.match(host.getDiagnostics().error ?? '', /Simulated WebGL failure/);

      host.destroy();
    } finally {
      restoreDom();
    }
  });

  it('maintains single source of truth, transient animation clocks, and capped entity pools in CityStateAdapter', () => {
    const city = generateCity('valley', 44);
    recalculateCity(city);
    const adapter = new CityStateAdapter(city);
    adapter.setMode('PLAYING');

    assert.strictEqual(adapter.getCity(), city);

    // Find an empty grass tile and place a road via adapter
    const grass = city.tiles.flat().find((t) => t.terrain === 'grass' && !t.building);
    assert.ok(grass);
    adapter.setActiveTool('road');
    const beforeMoney = city.money;
    const placed = adapter.applyToolAt(grass.x, grass.y, false, 1234.5);

    assert.equal(placed, true);
    assert.equal(city.tiles[grass.y][grass.x].building, 'road');
    assert.equal(city.money, beforeMoney - 40);
    assert.equal(adapter.getTransientBuiltAt(grass.x, grass.y), 1234.5);

    // Verify particle and floating text caps hold under heavy bursts
    for (let i = 0; i < 40; i++) {
      adapter.spawnBurst(grass.x, grass.y, 'dust', '#fff', 10);
      adapter.spawnFloatingText(grass.x, grass.y, '+$10', '#000');
    }
    assert.ok(adapter.particles.length <= MAX_PARTICLES);
    assert.ok(adapter.floatingTexts.length <= MAX_FLOATING_TEXTS);
  });

  it('pauses and resumes engine loop safely on visibility changes while preserving simulation timer', async () => {
    const city = generateCity('valley', 77);
    recalculateCity(city);
    const adapter = new CityStateAdapter(city);
    adapter.setMode('PLAYING');
    adapter.setSpeed(1);

    // Advance 2.0s (less than 4.5s monthly interval)
    for (let i = 0; i < 40; i++) {
      adapter.stepSimulation(0.05, i * 50, false);
    }
    const timerBeforeHide = adapter.getMonthTimerSec();
    assert.ok(timerBeforeHide >= 1.9 && timerBeforeHide < 2.2);

    const tracker = createFakePhaserTracker();
    const container = new FakeContainer() as unknown as HTMLElement;
    const host = new GameHost({ container, adapter, runtimeDeps: tracker.deps });
    await host.mount('phaser');

    host.handleVisibilityChange(true);
    assert.equal(host.getDiagnostics().hidden, true);
    assert.equal(host.getDiagnostics().status, 'hidden');
    assert.equal(tracker.stats.sleepCalls, 1);

    // Month timer remains intact while hidden
    assert.equal(adapter.getMonthTimerSec(), timerBeforeHide);

    host.pause();
    host.handleVisibilityChange(false);
    // Because user paused explicitly, stays paused when tab returns
    assert.equal(host.getDiagnostics().status, 'paused');

    host.resume();
    assert.equal(host.getDiagnostics().status, 'running');
    assert.equal(tracker.stats.wakeCalls, 1);

    host.destroy();
  });

  it('separates mobile tap, single-finger drag pan, and two-finger pinch zoom without accidental building', () => {
    const taps: string[] = [];
    const dragBuilds: string[] = [];
    let panCount = 0;
    let zoomDelta = 0;

    const input = new InputController({
      getTool: () => 'residential',
      isPlaying: () => true,
      pickTile: (x, y) => ({ x: Math.floor(x / 50), y: Math.floor(y / 50) }),
      onTapTile: (gx, gy) => taps.push(`${gx},${gy}`),
      onDragBuildTile: (gx, gy) => dragBuilds.push(`${gx},${gy}`),
      onHoverTile: () => {},
      onPanDelta: () => {
        panCount++;
      },
      onPinchZoom: (d) => {
        zoomDelta += d;
      },
      onClearSelection: () => {},
      onUnlockAudio: () => {},
    });

    // 1. Touch tap (< DRAG_THRESHOLD_PX) -> builds once
    input.handlePointerDown(1, 'touch', 100, 100, 0, false);
    input.handlePointerMove(1, 102, 101);
    input.handlePointerUp(1, 102, 101);
    assert.deepEqual(taps, ['2,2']);
    assert.equal(panCount, 0);

    // 2. Touch drag (>= DRAG_THRESHOLD_PX) -> pans camera, NEVER builds
    input.handlePointerDown(2, 'touch', 150, 150, 0, false);
    input.handlePointerMove(2, 150 + DRAG_THRESHOLD_PX + 12, 150);
    input.handlePointerUp(2, 150 + DRAG_THRESHOLD_PX + 12, 150);
    assert.equal(taps.length, 1);
    assert.equal(dragBuilds.length, 0);
    assert.ok(panCount > 0);

    // 3. Two-finger pinch zoom -> zooms, NEVER builds
    input.handlePointerDown(3, 'touch', 100, 100, 0, false);
    input.handlePointerDown(4, 'touch', 200, 100, 0, false);
    input.handlePointerMove(4, 280, 100);
    input.handlePointerUp(4, 280, 100);
    input.handlePointerUp(3, 100, 100);
    assert.equal(taps.length, 1);
    assert.ok(zoomDelta > 0);
  });

  it('picks both land and water isometric tile coordinates accurately', () => {
    const city = generateCity('valley', 123);
    const cam = new CameraController();
    cam.state.x = 0;
    cam.state.y = 0;
    cam.state.zoom = 1;

    const w = 1280;
    const h = 720;
    const centerIsoY = ((city.size - 1) * TILE_H) / 2;

    const landTile = city.tiles.flat().find((t) => t.terrain === 'grass' && t.x === 6 && t.y === 8);
    const waterTile = city.tiles.flat().find((t) => t.terrain === 'water' && t.y >= 4 && t.y <= 12);
    assert.ok(landTile && waterTile);

    // Land renders elevated by 10px
    const landIso = gridToIso(landTile.x, landTile.y);
    const landScreenX = w / 2 + landIso.sx;
    const landScreenY = h / 2 + landIso.sy - centerIsoY - 10;
    const pickedLand = cam.screenToGrid(landScreenX, landScreenY, w, h, city.size, city.tiles);
    assert.deepEqual(pickedLand, { x: landTile.x, y: landTile.y });

    // Water renders at elevation 0
    const waterIso = gridToIso(waterTile.x, waterTile.y);
    const waterScreenX = w / 2 + waterIso.sx;
    const waterScreenY = h / 2 + waterIso.sy - centerIsoY;
    const pickedWater = cam.screenToGrid(waterScreenX, waterScreenY, w, h, city.size, city.tiles);
    assert.deepEqual(pickedWater, { x: waterTile.x, y: waterTile.y });
  });

  it('preserves nusakota_save_v1 state when switching renderers between Phaser and Canvas fallback', async () => {
    const restoreDom = installFakeDom();
    try {
      const city = generateCity('island', 515);
      city.money = 24680;
      recalculateCity(city);
      assert.equal(saveCityToStorage(city), true);

      const loaded = loadCityFromStorage();
      assert.ok(loaded);
      const adapter = new CityStateAdapter(loaded);
      const tracker = createFakePhaserTracker();
      const container = new FakeContainer() as unknown as HTMLElement;

      const host = new GameHost({ container, adapter, runtimeDeps: tracker.deps });
      await host.mount('phaser');
      assert.equal(host.getDiagnostics().renderer, 'phaser');

      await host.switchRenderer('canvas-fallback');
      assert.equal(host.getDiagnostics().renderer, 'canvas-fallback');
      assert.equal(adapter.getCity().money, 24680);
      assert.equal(adapter.getCity().population, loaded.population);

      await host.switchRenderer('phaser');
      assert.equal(host.getDiagnostics().renderer, 'phaser');
      assert.equal(adapter.getCity().money, 24680);

      // Existing v1 key untouched and still readable
      assert.ok(memoryStorage.getItem(STORAGE_KEY));
      const reloaded = loadCityFromStorage();
      assert.equal(reloaded?.version, 1);
      assert.equal(reloaded?.money, 24680);

      host.destroy();
    } finally {
      restoreDom();
    }
  });
});
