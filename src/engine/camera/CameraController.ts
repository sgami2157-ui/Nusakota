import { TILE_H, TILE_W } from '../../game/renderer';
import { Tile } from '../../game/types';

export interface CameraState {
  x: number;
  y: number;
  zoom: number;
}

export const MIN_ZOOM = 0.5;
export const MAX_ZOOM = 1.75;
export const LAND_ELEV_PX = 10;

export class CameraController {
  public readonly state: CameraState = { x: 0, y: 12, zoom: 1.0 };

  public recenter(viewportWidth: number, viewportHeight: number): void {
    const fitZoom = Math.min(1.08, Math.max(0.58, Math.min(viewportWidth / 1280, viewportHeight / 720)));
    this.state.x = 0;
    this.state.y = 10;
    this.state.zoom = this.clampZoom(fitZoom);
  }

  public clampZoom(zoom: number): number {
    return Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, zoom));
  }

  public setZoom(zoom: number): void {
    this.state.zoom = this.clampZoom(zoom);
  }

  public zoomBy(delta: number): void {
    this.state.zoom = this.clampZoom(this.state.zoom + delta);
  }

  public panByScreenDelta(dxScreen: number, dyScreen: number): void {
    this.state.x += dxScreen / this.state.zoom;
    this.state.y += dyScreen / this.state.zoom;
    this.clampPosition();
  }

  public clampPosition(): void {
    this.state.x = Math.max(-520, Math.min(520, this.state.x));
    this.state.y = Math.max(-340, Math.min(340, this.state.y));
  }

  public applyKeyboardPan(keys: Set<string>, dtSec: number): void {
    const speed = 320 / this.state.zoom;
    let moved = false;
    if (keys.has('arrowleft') || keys.has('a')) {
      this.state.x += speed * dtSec;
      moved = true;
    }
    if (keys.has('arrowright') || keys.has('d')) {
      this.state.x -= speed * dtSec;
      moved = true;
    }
    if (keys.has('arrowup') || keys.has('w')) {
      this.state.y += speed * dtSec;
      moved = true;
    }
    if (keys.has('arrowdown') || keys.has('s')) {
      this.state.y -= speed * dtSec;
      moved = true;
    }
    if (moved) {
      this.clampPosition();
    }
  }

  public applyTitleDrift(elapsedSec: number): void {
    this.state.x = Math.sin(elapsedSec * 0.22) * 28;
    this.state.y = 14 + Math.cos(elapsedSec * 0.16) * 10;
  }

  /**
   * Isometric screen-to-grid picking with elevation-aware refinement for water tiles.
   * Preserves exact land tile picking parity while fixing Phase 0 water pick offset.
   */
  public screenToGrid(
    screenX: number,
    screenY: number,
    canvasW: number,
    canvasH: number,
    size: number,
    tiles?: Tile[][]
  ): { x: number; y: number } | null {
    const halfW = TILE_W / 2;
    const halfH = TILE_H / 2;
    const worldX = (screenX - canvasW / 2) / this.state.zoom - this.state.x;
    const worldY = (screenY - canvasH / 2) / this.state.zoom - this.state.y;
    const centerIsoY = ((size - 1) * TILE_H) / 2;

    const pickAtElevation = (elevPx: number): { x: number; y: number } | null => {
      const lx = worldX;
      const ly = worldY + centerIsoY + elevPx;
      const gx = Math.floor((lx / halfW + ly / halfH) / 2);
      const gy = Math.floor((ly / halfH - lx / halfW) / 2);
      if (gx < 0 || gy < 0 || gx >= size || gy >= size) return null;
      return { x: gx, y: gy };
    };

    const landPick = pickAtElevation(LAND_ELEV_PX);
    if (!tiles) return landPick;

    // Water tiles render at elevation 0 (10px lower than land). Check water plane first
    // only if the land pick itself is empty/water or outside bounds so front land tiles
    // keep picking priority.
    if (landPick && tiles[landPick.y][landPick.x].terrain !== 'water') {
      return landPick;
    }

    const waterPick = pickAtElevation(0);
    if (waterPick && tiles[waterPick.y][waterPick.x].terrain === 'water') {
      return waterPick;
    }

    return landPick;
  }
}
