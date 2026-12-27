import { CityStateAdapter, EngineDiagnostics, RendererKind } from './adapters/CityStateAdapter';
import { CameraController } from './camera/CameraController';
import { InputController } from './input/InputController';
import { renderCityCanvas } from '../game/renderer';
import { sound } from '../game/audio';

export interface PhaserGameLike {
  destroy: (removeCanvas?: boolean) => void;
  loop?: {
    sleep?: () => void;
    wake?: () => void;
  };
  events?: {
    on: (event: string, fn: (...args: unknown[]) => void) => void;
    off?: (event: string, fn: (...args: unknown[]) => void) => void;
  };
  scene?: {
    getScene: (key: string) => unknown;
    pause?: (key: string) => void;
    resume?: (key: string) => void;
  };
  registry?: {
    set: (key: string, value: unknown) => void;
  };
  canvas?: HTMLCanvasElement;
}

export interface PhaserRuntimeDeps {
  createPhaserGame: (
    container: HTMLElement,
    width: number,
    height: number,
    dpr: number,
    bridge: {
      adapter: CityStateAdapter;
      cameraController: CameraController;
      inputController: InputController;
      getDpr: () => number;
      getViewport: () => { width: number; height: number };
      onFrameMetrics: (metrics: {
        fps: number;
        frameTimeMs: number;
        activeScene: string;
        activeSprites: number;
        textureCount: number;
        textureMemoryMB: number;
        assetLoadMs: number;
        assetErrors: number;
      }) => void;
    }
  ) => Promise<PhaserGameLike>;
}

export interface GameHostOptions {
  container: HTMLElement;
  adapter: CityStateAdapter;
  preferredRenderer?: RendererKind;
  onDiagnostics?: (diag: EngineDiagnostics) => void;
  runtimeDeps?: PhaserRuntimeDeps;
}

const DEFAULT_RUNTIME_DEPS: PhaserRuntimeDeps = {
  async createPhaserGame(container, width, height, dpr, bridge) {
    const [{ default: Phaser }, { createGameConfig }, { CITY_SCENE_KEY }] = await Promise.all([
      import('phaser'),
      import('./GameConfig'),
      import('./scenes/BootScene'),
    ]);
    const config = createGameConfig({ parent: container, width, height, dpr });
    const game = new Phaser.Game(config);
    game.registry.set('nusakotaBridge', bridge);
    // Keep reference to scene key to avoid unused import optimization
    void CITY_SCENE_KEY;
    return game as unknown as PhaserGameLike;
  },
};

/**
 * Independent game engine lifecycle host.
 * Decoupled from React render cycles so StrictMode double-mounts and HUD updates
 * never spawn duplicate Phaser instances or duplicate simulation loops.
 */
export class GameHost {
  private readonly container: HTMLElement;
  public readonly adapter: CityStateAdapter;
  public readonly camera: CameraController;
  public readonly input: InputController;
  private readonly onDiagnostics?: (diag: EngineDiagnostics) => void;
  private readonly runtimeDeps: PhaserRuntimeDeps;

  private phaserGame: PhaserGameLike | null = null;
  private fallbackCanvas: HTMLCanvasElement | null = null;
  private fallbackRafId: number | null = null;
  private fallbackLastTs = 0;
  private fallbackSmoothedFps = 60;
  private fallbackLastMetricsEmit = 0;

  private mountToken = 0;
  private destroyed = false;
  private paused = false;
  private hidden = false;
  private renderer: RendererKind = 'phaser';
  private activeScene = 'BootScene';
  private status: EngineDiagnostics['status'] = 'idle';
  private lastError: string | null = null;
  private viewportWidth = 1;
  private viewportHeight = 1;
  private dpr = 1;
  private fps = 0;
  private frameTimeMs = 0;
  private activeSprites = 0;
  private textureCount = 0;
  private textureMemoryMB = 0;
  private assetLoadMs = 0;
  private assetErrors = 0;

  private attachedListeners = false;
  private visibilityHandler: (() => void) | null = null;
  private resizeHandler: (() => void) | null = null;
  private keyDownHandler: ((e: KeyboardEvent) => void) | null = null;
  private keyUpHandler: ((e: KeyboardEvent) => void) | null = null;
  private pointerDownHandler: ((e: PointerEvent) => void) | null = null;
  private pointerMoveHandler: ((e: PointerEvent) => void) | null = null;
  private pointerUpHandler: ((e: PointerEvent) => void) | null = null;
  private pointerLeaveHandler: (() => void) | null = null;
  private wheelHandler: ((e: WheelEvent) => void) | null = null;
  private contextMenuHandler: ((e: MouseEvent) => void) | null = null;

  constructor(options: GameHostOptions) {
    this.container = options.container;
    this.adapter = options.adapter;
    this.onDiagnostics = options.onDiagnostics;
    this.runtimeDeps = options.runtimeDeps ?? DEFAULT_RUNTIME_DEPS;
    this.renderer = options.preferredRenderer ?? 'phaser';
    this.camera = new CameraController();

    this.input = new InputController({
      getTool: () => this.adapter.getActiveTool(),
      isPlaying: () => this.adapter.getMode() === 'PLAYING',
      pickTile: (sx, sy) =>
        this.camera.screenToGrid(
          sx,
          sy,
          this.viewportWidth,
          this.viewportHeight,
          this.adapter.getCity().size,
          this.adapter.getCity().tiles
        ),
      onTapTile: (gx, gy) => {
        this.adapter.applyToolAt(gx, gy, false);
      },
      onDragBuildTile: (gx, gy) => {
        this.adapter.applyToolAt(gx, gy, true);
      },
      onHoverTile: (pos) => {
        this.adapter.setHoverTile(pos);
      },
      onPanDelta: (dx, dy) => {
        this.camera.panByScreenDelta(dx, dy);
      },
      onPinchZoom: (delta) => {
        this.camera.zoomBy(delta);
      },
      onClearSelection: () => {
        this.adapter.setSelectedTile(null);
      },
      onUnlockAudio: () => {
        sound.unlock();
      },
    });
  }

  public getDiagnostics(): EngineDiagnostics {
    return {
      renderer: this.renderer,
      status: this.status,
      activeScene: this.activeScene,
      fps: this.fps,
      frameTimeMs: this.frameTimeMs,
      entityCount: this.adapter.getEntityCount(),
      particleCount: this.adapter.particles.length,
      vehicleCount: this.adapter.vehicles.length,
      activeSprites: this.activeSprites,
      textureCount: this.textureCount,
      textureMemoryMB: this.textureMemoryMB,
      assetLoadMs: this.assetLoadMs,
      assetErrors: this.assetErrors,
      paused: this.paused,
      hidden: this.hidden,
      dpr: this.dpr,
      viewportWidth: this.viewportWidth,
      viewportHeight: this.viewportHeight,
      error: this.lastError,
    };
  }

  private emitDiagnostics(): void {
    this.onDiagnostics?.(this.getDiagnostics());
  }

  public async mount(preferredRenderer: RendererKind = this.renderer): Promise<void> {
    if (this.destroyed) return;
    // Prevent duplicate engine creation on repeated mount calls
    if (this.phaserGame || this.fallbackCanvas) {
      return;
    }

    const token = ++this.mountToken;
    this.updateViewportMetrics();
    this.camera.recenter(this.viewportWidth, this.viewportHeight);
    this.attachDomListeners();

    this.status = 'booting';
    this.lastError = null;
    this.emitDiagnostics();

    if (preferredRenderer === 'canvas-fallback') {
      this.activateFallback(null);
      return;
    }

    try {
      const game = await this.runtimeDeps.createPhaserGame(
        this.container,
        this.viewportWidth,
        this.viewportHeight,
        this.dpr,
        {
          adapter: this.adapter,
          cameraController: this.camera,
          inputController: this.input,
          getDpr: () => this.dpr,
          getViewport: () => ({ width: this.viewportWidth, height: this.viewportHeight }),
          onFrameMetrics: (metrics) => {
            this.fps = metrics.fps;
            this.frameTimeMs = metrics.frameTimeMs;
            this.activeScene = metrics.activeScene;
            this.activeSprites = metrics.activeSprites;
            this.textureCount = metrics.textureCount;
            this.textureMemoryMB = metrics.textureMemoryMB;
            this.assetLoadMs = metrics.assetLoadMs;
            this.assetErrors = metrics.assetErrors;
            this.emitDiagnostics();
          },
        }
      );

      // Guard if unmounted or switched during async Phaser import
      if (this.destroyed || token !== this.mountToken) {
        game.destroy(true);
        return;
      }

      this.phaserGame = game;
      if (game.canvas) {
        game.canvas.style.display = 'block';
        game.canvas.style.width = '100%';
        game.canvas.style.height = '100%';
        game.canvas.style.touchAction = 'none';
      }
      this.renderer = 'phaser';
      this.activeScene = 'CityScene';
      this.status = this.hidden ? 'hidden' : this.paused ? 'paused' : 'running';

      // Listen to WebGL context loss / restore
      game.events?.on('contextlost', () => {
        this.lastError = 'WebGL context lost — menunggu pemulihan GPU.';
        this.emitDiagnostics();
      });
      game.events?.on('restorewebgl', () => {
        this.lastError = null;
        this.emitDiagnostics();
      });

      if (this.hidden || this.paused) {
        game.loop?.sleep?.();
      }
      this.emitDiagnostics();
    } catch (err) {
      if (this.destroyed || token !== this.mountToken) return;
      const msg = err instanceof Error ? err.message : String(err);
      if (typeof console !== 'undefined' && console.warn) {
        console.warn('[NusaKota] Phaser initialization failed, switching to Canvas 2D fallback:', msg);
      }
      this.activateFallback(msg);
    }
  }

  public async switchRenderer(next: RendererKind): Promise<void> {
    if (this.destroyed) return;
    if (next === this.renderer && (this.phaserGame || this.fallbackCanvas)) {
      return;
    }
    this.mountToken++;
    this.teardownActiveRenderer();
    this.renderer = next;
    await this.mount(next);
  }

  public pause(): void {
    this.paused = true;
    this.phaserGame?.loop?.sleep?.();
    if (this.fallbackRafId !== null && typeof cancelAnimationFrame === 'function') {
      cancelAnimationFrame(this.fallbackRafId);
      this.fallbackRafId = null;
    }
    if (!this.destroyed) {
      this.status = this.hidden ? 'hidden' : 'paused';
      this.emitDiagnostics();
    }
  }

  public resume(): void {
    if (this.destroyed) return;
    this.paused = false;
    if (this.hidden) {
      this.status = 'hidden';
      this.emitDiagnostics();
      return;
    }
    if (this.phaserGame) {
      this.phaserGame.loop?.wake?.();
      this.status = 'running';
    } else if (this.fallbackCanvas) {
      this.status = 'fallback';
      this.startFallbackLoop();
    }
    this.emitDiagnostics();
  }

  public handleVisibilityChange(isHidden: boolean): void {
    this.hidden = isHidden;
    if (isHidden) {
      this.phaserGame?.loop?.sleep?.();
      if (this.fallbackRafId !== null && typeof cancelAnimationFrame === 'function') {
        cancelAnimationFrame(this.fallbackRafId);
        this.fallbackRafId = null;
      }
      this.status = 'hidden';
      this.emitDiagnostics();
    } else {
      if (this.paused) {
        this.status = 'paused';
        this.emitDiagnostics();
        return;
      }
      this.fallbackLastTs = typeof performance !== 'undefined' ? performance.now() : 0;
      if (this.phaserGame) {
        this.phaserGame.loop?.wake?.();
        this.status = 'running';
      } else if (this.fallbackCanvas) {
        this.status = 'fallback';
        this.startFallbackLoop();
      }
      this.emitDiagnostics();
    }
  }

  public recenter(): void {
    this.camera.recenter(this.viewportWidth, this.viewportHeight);
  }

  public isPhaserActive(): boolean {
    return this.phaserGame !== null;
  }

  public isFallbackActive(): boolean {
    return this.fallbackCanvas !== null;
  }

  private activateFallback(errorMsg: string | null): void {
    this.teardownActiveRenderer();
    this.renderer = 'canvas-fallback';
    this.activeScene = 'Canvas2DFallback';
    this.lastError = errorMsg;
    this.status = this.hidden ? 'hidden' : 'fallback';

    const canvas = document.createElement('canvas');
    canvas.style.display = 'block';
    canvas.style.width = '100%';
    canvas.style.height = '100%';
    canvas.style.touchAction = 'none';
    this.container.appendChild(canvas);
    this.fallbackCanvas = canvas;
    this.resizeFallbackCanvas();

    if (!this.hidden && !this.paused) {
      this.startFallbackLoop();
    }
    this.emitDiagnostics();
  }

  private resizeFallbackCanvas(): void {
    if (!this.fallbackCanvas) return;
    const ctx = this.fallbackCanvas.getContext('2d');
    this.fallbackCanvas.width = Math.max(1, Math.floor(this.viewportWidth * this.dpr));
    this.fallbackCanvas.height = Math.max(1, Math.floor(this.viewportHeight * this.dpr));
    this.fallbackCanvas.style.width = `${this.viewportWidth}px`;
    this.fallbackCanvas.style.height = `${this.viewportHeight}px`;
    if (ctx) {
      ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    }
  }

  private startFallbackLoop(): void {
    if (this.fallbackRafId !== null || !this.fallbackCanvas || this.destroyed) return;
    const ctx = this.fallbackCanvas.getContext('2d');
    if (!ctx) return;

    this.fallbackLastTs = performance.now();

    const step = (ts: number) => {
      if (this.destroyed || this.hidden || this.paused || !this.fallbackCanvas) {
        this.fallbackRafId = null;
        return;
      }
      const deltaMs = Math.max(1, ts - this.fallbackLastTs);
      this.fallbackLastTs = ts;
      const dtSec = Math.min(0.05, deltaMs / 1000);

      if (this.adapter.getMode() === 'PLAYING') {
        this.camera.applyKeyboardPan(this.input.keysDown, dtSec);
      } else {
        this.camera.applyTitleDrift(this.adapter.getElapsedSec());
      }

      this.adapter.stepSimulation(dtSec, ts, true);

      renderCityCanvas(ctx, this.viewportWidth, this.viewportHeight, {
        city: this.adapter.getCity(),
        camera: this.camera.state,
        hoverTile: this.adapter.getMode() === 'PLAYING' ? this.adapter.getHoverTile() : null,
        selectedTile: this.adapter.getMode() === 'PLAYING' ? this.adapter.getSelectedTile() : null,
        activeTool: this.adapter.getActiveTool(),
        vehicles: this.adapter.vehicles,
        particles: this.adapter.particles,
        floatingTexts: this.adapter.floatingTexts,
        time: this.adapter.getElapsedSec(),
        nowMs: ts,
      });

      const instFps = Math.min(240, 1000 / deltaMs);
      this.fallbackSmoothedFps = this.fallbackSmoothedFps * 0.85 + instFps * 0.15;
      if (ts - this.fallbackLastMetricsEmit >= 500) {
        this.fallbackLastMetricsEmit = ts;
        this.fps = Math.round(this.fallbackSmoothedFps);
        this.frameTimeMs = Number(deltaMs.toFixed(1));
        this.emitDiagnostics();
      }

      this.fallbackRafId = requestAnimationFrame(step);
    };

    this.fallbackRafId = requestAnimationFrame(step);
  }

  private updateViewportMetrics(): void {
    const w = this.container.clientWidth || (typeof window !== 'undefined' ? window.innerWidth : 800);
    const h = this.container.clientHeight || (typeof window !== 'undefined' ? window.innerHeight : 600);
    this.viewportWidth = Math.max(1, w);
    this.viewportHeight = Math.max(1, h);
    const rawDpr = typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1;
    // Clamp DPR to 2 on mobile to prevent excessive fill-rate burn
    this.dpr = Math.min(2, Math.max(1, rawDpr));
  }

  private handleResize(): void {
    if (this.destroyed) return;
    this.updateViewportMetrics();
    if (this.phaserGame?.scene) {
      const scene = this.phaserGame.scene.getScene('CityScene') as
        | { resizeViewport?: (w: number, h: number, dpr: number) => void }
        | undefined;
      scene?.resizeViewport?.(this.viewportWidth, this.viewportHeight, this.dpr);
    }
    if (this.fallbackCanvas) {
      this.resizeFallbackCanvas();
    }
    this.emitDiagnostics();
  }

  private attachDomListeners(): void {
    if (this.attachedListeners || typeof window === 'undefined') return;
    this.attachedListeners = true;

    this.visibilityHandler = () => {
      this.handleVisibilityChange(document.hidden);
    };
    this.resizeHandler = () => this.handleResize();
    this.keyDownHandler = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      this.input.keysDown.add(e.key.toLowerCase());
    };
    this.keyUpHandler = (e: KeyboardEvent) => {
      this.input.keysDown.delete(e.key.toLowerCase());
    };

    this.pointerDownHandler = (e: PointerEvent) => {
      if (this.adapter.getMode() !== 'PLAYING') return;
      try {
        this.container.setPointerCapture(e.pointerId);
      } catch {
        // Safe ignore on synthetic events
      }
      const rect = this.container.getBoundingClientRect();
      this.input.handlePointerDown(
        e.pointerId,
        e.pointerType,
        e.clientX - rect.left,
        e.clientY - rect.top,
        e.button,
        e.shiftKey
      );
    };

    this.pointerMoveHandler = (e: PointerEvent) => {
      if (this.adapter.getMode() !== 'PLAYING') return;
      const rect = this.container.getBoundingClientRect();
      this.input.handlePointerMove(e.pointerId, e.clientX - rect.left, e.clientY - rect.top);
    };

    this.pointerUpHandler = (e: PointerEvent) => {
      const rect = this.container.getBoundingClientRect();
      this.input.handlePointerUp(e.pointerId, e.clientX - rect.left, e.clientY - rect.top);
    };

    this.pointerLeaveHandler = () => {
      this.adapter.setHoverTile(null);
    };

    this.wheelHandler = (e: WheelEvent) => {
      if (this.adapter.getMode() !== 'PLAYING') return;
      e.preventDefault();
      this.input.handleWheel(e.deltaY);
    };

    this.contextMenuHandler = (e: MouseEvent) => e.preventDefault();

    document.addEventListener('visibilitychange', this.visibilityHandler);
    window.addEventListener('resize', this.resizeHandler);
    window.addEventListener('keydown', this.keyDownHandler);
    window.addEventListener('keyup', this.keyUpHandler);
    this.container.addEventListener('pointerdown', this.pointerDownHandler);
    this.container.addEventListener('pointermove', this.pointerMoveHandler);
    this.container.addEventListener('pointerup', this.pointerUpHandler);
    this.container.addEventListener('pointercancel', this.pointerUpHandler);
    this.container.addEventListener('pointerleave', this.pointerLeaveHandler);
    this.container.addEventListener('wheel', this.wheelHandler, { passive: false });
    this.container.addEventListener('contextmenu', this.contextMenuHandler);
  }

  private detachDomListeners(): void {
    if (!this.attachedListeners || typeof window === 'undefined') return;
    this.attachedListeners = false;

    if (this.visibilityHandler) {
      document.removeEventListener('visibilitychange', this.visibilityHandler);
    }
    if (this.resizeHandler) {
      window.removeEventListener('resize', this.resizeHandler);
    }
    if (this.keyDownHandler) {
      window.removeEventListener('keydown', this.keyDownHandler);
    }
    if (this.keyUpHandler) {
      window.removeEventListener('keyup', this.keyUpHandler);
    }
    if (this.pointerDownHandler) {
      this.container.removeEventListener('pointerdown', this.pointerDownHandler);
    }
    if (this.pointerMoveHandler) {
      this.container.removeEventListener('pointermove', this.pointerMoveHandler);
    }
    if (this.pointerUpHandler) {
      this.container.removeEventListener('pointerup', this.pointerUpHandler);
      this.container.removeEventListener('pointercancel', this.pointerUpHandler);
    }
    if (this.pointerLeaveHandler) {
      this.container.removeEventListener('pointerleave', this.pointerLeaveHandler);
    }
    if (this.wheelHandler) {
      this.container.removeEventListener('wheel', this.wheelHandler);
    }
    if (this.contextMenuHandler) {
      this.container.removeEventListener('contextmenu', this.contextMenuHandler);
    }
  }

  private teardownActiveRenderer(): void {
    if (this.fallbackRafId !== null && typeof cancelAnimationFrame === 'function') {
      cancelAnimationFrame(this.fallbackRafId);
      this.fallbackRafId = null;
    }
    if (this.phaserGame) {
      this.phaserGame.destroy(true);
      this.phaserGame = null;
    }
    if (this.fallbackCanvas) {
      this.fallbackCanvas.remove();
      this.fallbackCanvas = null;
    }
  }

  public destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;
    this.mountToken++;
    this.input.reset();
    this.detachDomListeners();
    this.teardownActiveRenderer();
    this.status = 'destroyed';
    this.emitDiagnostics();
  }
}
