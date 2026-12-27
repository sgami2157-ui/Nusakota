import { ToolType } from '../../game/types';

export const DRAG_THRESHOLD_PX = 8;

export interface ActivePointer {
  id: number;
  type: string; // 'mouse' | 'touch' | 'pen'
  startX: number;
  startY: number;
  lastX: number;
  lastY: number;
}

export interface InputCallbacks {
  getTool: () => ToolType;
  isPlaying: () => boolean;
  pickTile: (screenX: number, screenY: number) => { x: number; y: number } | null;
  onTapTile: (gx: number, gy: number) => void;
  onDragBuildTile: (gx: number, gy: number) => void;
  onHoverTile: (pos: { x: number; y: number } | null) => void;
  onPanDelta: (dxScreen: number, dyScreen: number) => void;
  onPinchZoom: (deltaZoom: number) => void;
  onClearSelection: () => void;
  onUnlockAudio: () => void;
}

/**
 * Pure gesture controller separating camera pan/pinch-zoom from building placement.
 *
 * Mobile rules (touch):
 * - Single-finger tap (< 8px movement) -> select or build.
 * - Single-finger drag (>= 8px movement) -> pan camera (never builds accidentally).
 * - Two-finger gesture -> pinch zoom + midpoint pan (never builds accidentally).
 *
 * Desktop rules (mouse):
 * - Right/middle/Shift-drag or off-island drag -> pan camera.
 * - Left tap -> select or build.
 * - Left drag with build/bulldoze tool -> paint tiles with deduplication.
 */
export class InputController {
  private readonly pointers = new Map<number, ActivePointer>();
  private readonly callbacks: InputCallbacks;

  private gestureMode: 'none' | 'pending-tap' | 'pan' | 'paint' | 'pinch' = 'none';
  private lastPinchDistance = 0;
  private lastPinchMidX = 0;
  private lastPinchMidY = 0;
  private lastPaintKey: string | null = null;
  private suppressTapAfterPinch = false;

  public readonly keysDown = new Set<string>();

  constructor(callbacks: InputCallbacks) {
    this.callbacks = callbacks;
  }

  public getGestureMode(): 'none' | 'pending-tap' | 'pan' | 'paint' | 'pinch' {
    return this.gestureMode;
  }

  public handlePointerDown(
    id: number,
    pointerType: string,
    clientX: number,
    clientY: number,
    button: number,
    shiftKey: boolean
  ): void {
    if (!this.callbacks.isPlaying()) return;
    this.callbacks.onUnlockAudio();

    this.pointers.set(id, {
      id,
      type: pointerType,
      startX: clientX,
      startY: clientY,
      lastX: clientX,
      lastY: clientY,
    });

    // Two-finger pinch zoom (touch)
    if (this.pointers.size >= 2) {
      const [p1, p2] = Array.from(this.pointers.values());
      this.gestureMode = 'pinch';
      this.suppressTapAfterPinch = true;
      this.lastPinchDistance = Math.hypot(p2.lastX - p1.lastX, p2.lastY - p1.lastY);
      this.lastPinchMidX = (p1.lastX + p2.lastX) / 2;
      this.lastPinchMidY = (p1.lastY + p2.lastY) / 2;
      return;
    }

    // Explicit pan triggers
    if (button === 1 || button === 2 || shiftKey) {
      this.gestureMode = 'pan';
      return;
    }

    // Touch always starts as pending-tap so dragging pans instead of building
    if (pointerType === 'touch') {
      this.gestureMode = 'pending-tap';
      this.suppressTapAfterPinch = false;
      return;
    }

    // Mouse left button
    const hit = this.callbacks.pickTile(clientX, clientY);
    if (!hit) {
      this.gestureMode = 'pan';
      this.callbacks.onClearSelection();
      return;
    }

    const tool = this.callbacks.getTool();
    if (tool === 'select') {
      this.gestureMode = 'pending-tap';
    } else {
      this.gestureMode = 'paint';
      this.lastPaintKey = `${hit.x},${hit.y}`;
      this.callbacks.onTapTile(hit.x, hit.y);
    }
  }

  public handlePointerMove(id: number, clientX: number, clientY: number): void {
    if (!this.callbacks.isPlaying()) return;

    const p = this.pointers.get(id);
    if (!p) {
      const hit = this.callbacks.pickTile(clientX, clientY);
      this.callbacks.onHoverTile(hit);
      return;
    }

    const dx = clientX - p.lastX;
    const dy = clientY - p.lastY;
    p.lastX = clientX;
    p.lastY = clientY;

    if (this.gestureMode === 'pinch' && this.pointers.size >= 2) {
      const [p1, p2] = Array.from(this.pointers.values());
      const dist = Math.hypot(p2.lastX - p1.lastX, p2.lastY - p1.lastY);
      const midX = (p1.lastX + p2.lastX) / 2;
      const midY = (p1.lastY + p2.lastY) / 2;

      if (this.lastPinchDistance > 0) {
        const deltaZoom = (dist - this.lastPinchDistance) * 0.0042;
        if (Math.abs(deltaZoom) > 0.0005) {
          this.callbacks.onPinchZoom(deltaZoom);
        }
      }
      this.callbacks.onPanDelta(midX - this.lastPinchMidX, midY - this.lastPinchMidY);
      this.lastPinchDistance = dist;
      this.lastPinchMidX = midX;
      this.lastPinchMidY = midY;
      return;
    }

    if (this.gestureMode === 'pending-tap') {
      const totalDist = Math.hypot(clientX - p.startX, clientY - p.startY);
      if (totalDist >= DRAG_THRESHOLD_PX) {
        this.gestureMode = 'pan';
        this.callbacks.onPanDelta(clientX - p.startX, clientY - p.startY);
      }
      return;
    }

    if (this.gestureMode === 'pan') {
      this.callbacks.onPanDelta(dx, dy);
      return;
    }

    if (this.gestureMode === 'paint') {
      const hit = this.callbacks.pickTile(clientX, clientY);
      this.callbacks.onHoverTile(hit);
      if (hit) {
        const key = `${hit.x},${hit.y}`;
        if (key !== this.lastPaintKey) {
          this.lastPaintKey = key;
          this.callbacks.onDragBuildTile(hit.x, hit.y);
        }
      }
    }
  }

  public handlePointerUp(id: number, clientX: number, clientY: number): void {
    const p = this.pointers.get(id);
    if (!p) return;

    const wasPendingTap = this.gestureMode === 'pending-tap';
    const wasPinch = this.gestureMode === 'pinch';
    this.pointers.delete(id);

    if (wasPendingTap && !this.suppressTapAfterPinch) {
      const hit = this.callbacks.pickTile(clientX, clientY);
      if (hit) {
        this.callbacks.onTapTile(hit.x, hit.y);
      } else {
        this.callbacks.onClearSelection();
      }
    }

    if (this.pointers.size === 0) {
      this.gestureMode = 'none';
      this.lastPaintKey = null;
      this.lastPinchDistance = 0;
      if (!wasPinch) {
        this.suppressTapAfterPinch = false;
      }
    } else if (this.pointers.size === 1 && wasPinch) {
      // Remain in pan mode while the remaining finger lifts
      this.gestureMode = 'pan';
      this.lastPinchDistance = 0;
    }
  }

  public handleWheel(deltaY: number): void {
    if (!this.callbacks.isPlaying()) return;
    this.callbacks.onPinchZoom(deltaY > 0 ? -0.09 : 0.09);
  }

  public reset(): void {
    this.pointers.clear();
    this.gestureMode = 'none';
    this.lastPaintKey = null;
    this.lastPinchDistance = 0;
    this.suppressTapAfterPinch = false;
    this.keysDown.clear();
  }
}
