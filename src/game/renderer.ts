import {
  BUILDING_CATALOG,
  BuildingType,
  CityState,
  FloatingText,
  Particle,
  Tile,
  ToolType,
  Vehicle,
} from './types';
import { canPlaceBuilding, getRoadMask } from './simulation';

export const TILE_W = 68;
export const TILE_H = 34;
const HALF_W = TILE_W / 2;
const HALF_H = TILE_H / 2;
const LAND_ELEV = 10;
const ISLAND_SKIRT = 22;

export interface Camera {
  x: number; // world offset in CSS pixels relative to canvas center
  y: number;
  zoom: number;
}

export interface RenderContextState {
  city: CityState;
  camera: Camera;
  hoverTile: { x: number; y: number } | null;
  selectedTile: { x: number; y: number } | null;
  activeTool: ToolType;
  vehicles: Vehicle[];
  particles: Particle[];
  floatingTexts: FloatingText[];
  time: number; // seconds
  nowMs: number;
}

export function gridToIso(gx: number, gy: number): { sx: number; sy: number } {
  return {
    sx: (gx - gy) * HALF_W,
    sy: (gx + gy) * HALF_H,
  };
}

export function screenToGrid(
  screenX: number,
  screenY: number,
  canvasW: number,
  canvasH: number,
  camera: Camera,
  size: number
): { x: number; y: number } | null {
  const worldX = (screenX - canvasW / 2) / camera.zoom - camera.x;
  const worldY = (screenY - canvasH / 2) / camera.zoom - camera.y;
  // Offset by centered island midpoint & standard ground elevation
  const centerIsoY = ((size - 1) * TILE_H) / 2;
  const lx = worldX;
  const ly = worldY + centerIsoY + LAND_ELEV;

  const gx = Math.floor((lx / HALF_W + ly / HALF_H) / 2);
  const gy = Math.floor((ly / HALF_H - lx / HALF_W) / 2);

  if (gx < 0 || gy < 0 || gx >= size || gy >= size) return null;
  return { x: gx, y: gy };
}

function drawDiamond(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  w = HALF_W,
  h = HALF_H
) {
  ctx.beginPath();
  ctx.moveTo(cx, cy - h);
  ctx.lineTo(cx + w, cy);
  ctx.lineTo(cx, cy + h);
  ctx.lineTo(cx - w, cy);
  ctx.closePath();
}

/**
 * Draw an isometric rectangular prism centered at base (cx, cy) with fractional tile radii rx, ry (0..1 of half tile).
 */
function drawIsoBox(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  height: number,
  topColor: string,
  leftColor: string,
  rightColor: string,
  strokeColor?: string
) {
  const hwX = rx * HALF_W;
  const hhX = rx * HALF_H;
  const hwY = ry * HALF_W;
  const hhY = ry * HALF_H;

  // Base 4 corners: top(N), right(E), bottom(S), left(W)
  const bxN = cx - hwX + hwY; // wait: let's define basis vectors along +gx and +gy
  // Along +gx: (+rx*HALF_W, +rx*HALF_H). Along +gy: (-ry*HALF_W, +ry*HALF_H).
  const nx = cx - hwX + hwY;
  const ny = cy - hhX - hhY;
  const ex = cx + hwX + hwY;
  const ey = cy + hhX - hhY;
  const sx = cx + hwX - hwY;
  const sy = cy + hhX + hhY;
  const wx = cx - hwX - hwY;
  const wy = cy - hhX + hhY;
  void bxN;

  // Left face (W -> S)
  ctx.beginPath();
  ctx.moveTo(wx, wy);
  ctx.lineTo(sx, sy);
  ctx.lineTo(sx, sy - height);
  ctx.lineTo(wx, wy - height);
  ctx.closePath();
  ctx.fillStyle = leftColor;
  ctx.fill();
  if (strokeColor) {
    ctx.strokeStyle = strokeColor;
    ctx.lineWidth = 0.6;
    ctx.stroke();
  }

  // Right face (S -> E)
  ctx.beginPath();
  ctx.moveTo(sx, sy);
  ctx.lineTo(ex, ey);
  ctx.lineTo(ex, ey - height);
  ctx.lineTo(sx, sy - height);
  ctx.closePath();
  ctx.fillStyle = rightColor;
  ctx.fill();
  if (strokeColor) {
    ctx.strokeStyle = strokeColor;
    ctx.lineWidth = 0.6;
    ctx.stroke();
  }

  // Top face
  ctx.beginPath();
  ctx.moveTo(nx, ny - height);
  ctx.lineTo(ex, ey - height);
  ctx.lineTo(sx, sy - height);
  ctx.lineTo(wx, wy - height);
  ctx.closePath();
  ctx.fillStyle = topColor;
  ctx.fill();
  if (strokeColor) {
    ctx.strokeStyle = strokeColor;
    ctx.lineWidth = 0.6;
    ctx.stroke();
  }

  return { nx, ny, ex, ey, sx, sy, wx, wy };
}

/**
 * Draw subtle lit windows along the left or right isometric face of a box.
 */
function drawWindowsOnFace(
  ctx: CanvasRenderingContext2D,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  height: number,
  cols: number,
  rows: number,
  color: string,
  marginBottom = 4,
  marginTop = 3
) {
  ctx.fillStyle = color;
  const usableH = Math.max(2, height - marginBottom - marginTop);
  for (let r = 0; r < rows; r++) {
    const vf0 = (r + 0.25) / rows;
    const vf1 = (r + 0.72) / rows;
    const zb0 = marginBottom + usableH * vf0;
    const zb1 = marginBottom + usableH * vf1;
    for (let c = 0; c < cols; c++) {
      const uf0 = (c + 0.22) / cols;
      const uf1 = (c + 0.78) / cols;
      ctx.beginPath();
      ctx.moveTo(x0 + (x1 - x0) * uf0, y0 + (y1 - y0) * uf0 - zb0);
      ctx.lineTo(x0 + (x1 - x0) * uf1, y0 + (y1 - y0) * uf1 - zb0);
      ctx.lineTo(x0 + (x1 - x0) * uf1, y0 + (y1 - y0) * uf1 - zb1);
      ctx.lineTo(x0 + (x1 - x0) * uf0, y0 + (y1 - y0) * uf0 - zb1);
      ctx.closePath();
      ctx.fill();
    }
  }
}

function drawPitchedRoof(
  ctx: CanvasRenderingContext2D,
  corners: { nx: number; ny: number; ex: number; ey: number; sx: number; sy: number; wx: number; wy: number },
  wallH: number,
  peakH: number,
  leftRoof: string,
  rightRoof: string,
  gableColor: string
) {
  const { nx, ny, ex, ey, sx, sy, wx, wy } = corners;
  // Ridge running between midpoint(N,E) and midpoint(W,S)
  const r1x = (nx + ex) / 2;
  const r1y = (ny + ey) / 2 - wallH - peakH;
  const r2x = (wx + sx) / 2;
  const r2y = (wy + sy) / 2 - wallH - peakH;

  // Back slope (NW-ish) subtle
  ctx.beginPath();
  ctx.moveTo(nx, ny - wallH);
  ctx.lineTo(wx, wy - wallH);
  ctx.lineTo(r2x, r2y);
  ctx.lineTo(r1x, r1y);
  ctx.closePath();
  ctx.fillStyle = leftRoof;
  ctx.fill();

  // Front-right slope (SE-ish)
  ctx.beginPath();
  ctx.moveTo(ex, ey - wallH);
  ctx.lineTo(sx, sy - wallH);
  ctx.lineTo(r2x, r2y);
  ctx.lineTo(r1x, r1y);
  ctx.closePath();
  ctx.fillStyle = rightRoof;
  ctx.fill();

  // Front-left gable triangle (W -> S -> r2)
  ctx.beginPath();
  ctx.moveTo(wx, wy - wallH);
  ctx.lineTo(sx, sy - wallH);
  ctx.lineTo(r2x, r2y);
  ctx.closePath();
  ctx.fillStyle = gableColor;
  ctx.fill();
}

function drawTree(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  scale: number,
  sway: number,
  isPine: boolean,
  isNight: boolean
) {
  // Ground shadow
  ctx.fillStyle = isNight ? 'rgba(10,18,32,0.38)' : 'rgba(30,58,42,0.18)';
  ctx.beginPath();
  ctx.ellipse(x + 2 * scale, y + 1, 6.5 * scale, 3.2 * scale, 0, 0, Math.PI * 2);
  ctx.fill();

  // Trunk
  ctx.fillStyle = isNight ? '#3e2c22' : '#6d4c3d';
  ctx.fillRect(x - 1.2 * scale, y - 6 * scale, 2.4 * scale, 6 * scale);

  if (isPine) {
    const c1 = isNight ? '#1b3d2f' : '#2f724c';
    const c2 = isNight ? '#244d3b' : '#3d8b5d';
    const layers = [
      { oy: 5, w: 7, h: 9, col: c1 },
      { oy: 10, w: 5.5, h: 8, col: c2 },
      { oy: 14.5, w: 4, h: 6.5, col: isNight ? '#2d5c46' : '#4da36f' },
    ];
    for (const l of layers) {
      ctx.beginPath();
      ctx.moveTo(x + sway * 0.6, y - (l.oy + l.h) * scale);
      ctx.lineTo(x + l.w * scale, y - l.oy * scale);
      ctx.lineTo(x - l.w * scale, y - l.oy * scale);
      ctx.closePath();
      ctx.fillStyle = l.col;
      ctx.fill();
    }
  } else {
    ctx.beginPath();
    ctx.arc(x - 2 * scale + sway * 0.4, y - 9 * scale, 5.2 * scale, 0, Math.PI * 2);
    ctx.fillStyle = isNight ? '#1f4533' : '#3d8a55';
    ctx.fill();
    ctx.beginPath();
    ctx.arc(x + 2.4 * scale + sway * 0.5, y - 10 * scale, 4.8 * scale, 0, Math.PI * 2);
    ctx.fillStyle = isNight ? '#25523d' : '#4fa363';
    ctx.fill();
    ctx.beginPath();
    ctx.arc(x + sway * 0.6, y - 12.2 * scale, 4.2 * scale, 0, Math.PI * 2);
    ctx.fillStyle = isNight ? '#2e634a' : '#65b874';
    ctx.fill();
  }
}

function drawRoadTile(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  mask: number,
  isBridge: boolean,
  isNight: boolean
) {
  if (isBridge) {
    // Support pillars down to water
    ctx.fillStyle = isNight ? '#334155' : '#64748b';
    ctx.fillRect(cx - 14, cy + 4, 4, 10);
    ctx.fillRect(cx + 10, cy + 4, 4, 10);
    // Bridge deck side thickness
    drawDiamond(ctx, cx, cy + 3, HALF_W * 0.96, HALF_H * 0.96);
    ctx.fillStyle = isNight ? '#475569' : '#94a3b8';
    ctx.fill();
  }

  // Sidewalk base
  drawDiamond(ctx, cx, cy, HALF_W * 0.99, HALF_H * 0.99);
  ctx.fillStyle = isBridge
    ? isNight
      ? '#64748b'
      : '#cbd5e1'
    : isNight
    ? '#475569'
    : '#d6d3cb';
  ctx.fill();

  const asphalt = isNight ? '#1e293b' : '#475569';
  const lineCol = isNight ? '#fbbf24' : '#f1f5f9';

  // Center asphalt patch
  drawDiamond(ctx, cx, cy, HALF_W * 0.56, HALF_H * 0.56);
  ctx.fillStyle = asphalt;
  ctx.fill();

  // Helper to draw road arm towards direction
  const drawArm = (dx: number, dy: number) => {
    // Direction vector in iso space
    const ex = cx + (dx - dy) * (HALF_W * 0.5);
    const ey = cy + (dx + dy) * (HALF_H * 0.5);
    // Perpendicular diamond-ish half-width
    const px = (dy + dx) * (HALF_W * 0.28);
    const py = (dy - dx) * (HALF_H * 0.28);

    ctx.beginPath();
    ctx.moveTo(cx - px, cy - py);
    ctx.lineTo(cx + px, cy + py);
    ctx.lineTo(ex + px, ey + py);
    ctx.lineTo(ex - px, ey - py);
    ctx.closePath();
    ctx.fillStyle = asphalt;
    ctx.fill();

    // Dashed centerline
    ctx.save();
    ctx.strokeStyle = lineCol;
    ctx.lineWidth = 1.4;
    ctx.setLineDash([3.5, 3]);
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(ex, ey);
    ctx.stroke();
    ctx.restore();
  };

  // N=1 (0,-1), E=2 (1,0), S=4 (0,1), W=8 (-1,0)
  if (mask & 1) drawArm(0, -1);
  if (mask & 2) drawArm(1, 0);
  if (mask & 4) drawArm(0, 1);
  if (mask & 8) drawArm(-1, 0);

  // Isolated road dot marker
  if (mask === 0) {
    drawDiamond(ctx, cx, cy, HALF_W * 0.2, HALF_H * 0.2);
    ctx.fillStyle = isNight ? '#334155' : '#64748b';
    ctx.fill();
  }

  // Bridge subtle railings on open edges
  if (isBridge) {
    ctx.strokeStyle = isNight ? '#94a3b8' : '#f8fafc';
    ctx.lineWidth = 1.8;
    const isHorizontal = (mask & 2) || (mask & 8);
    if (isHorizontal) {
      ctx.beginPath();
      ctx.moveTo(cx - HALF_W * 0.5, cy - HALF_H * 0.5 - 3);
      ctx.lineTo(cx + HALF_W * 0.5, cy + HALF_H * 0.5 - 3);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(cx - HALF_W * 0.5, cy - HALF_H * 0.5 + 10);
      ctx.lineTo(cx + HALF_W * 0.5, cy + HALF_H * 0.5 + 10);
      ctx.stroke();
    } else {
      ctx.beginPath();
      ctx.moveTo(cx + HALF_W * 0.5, cy - HALF_H * 0.5 - 3);
      ctx.lineTo(cx - HALF_W * 0.5, cy + HALF_H * 0.5 - 3);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(cx + HALF_W * 0.5, cy - HALF_H * 0.5 + 10);
      ctx.lineTo(cx - HALF_W * 0.5, cy + HALF_H * 0.5 + 10);
      ctx.stroke();
    }
  }
}

function drawBuilding(
  ctx: CanvasRenderingContext2D,
  tile: Tile,
  cx: number,
  cy: number,
  state: CityState,
  time: number,
  nowMs: number,
  ghostAlpha = 1
) {
  const b = tile.building;
  if (!b) return;
  const isNight = state.isNight;

  ctx.save();
  if (ghostAlpha < 1) {
    ctx.globalAlpha = ghostAlpha;
  }

  // Smooth spring pop-in animation on build or upgrade
  let scaleY = 1;
  if (ghostAlpha === 1) {
    const buildAge = (nowMs - tile.builtAt) / 280;
    const upgAge = (nowMs - tile.upgradeAnimAt) / 360;
    if (buildAge >= 0 && buildAge < 1) {
      scaleY = 0.25 + 0.75 * (1 - Math.pow(1 - buildAge, 3));
    } else if (upgAge >= 0 && upgAge < 1) {
      scaleY = 1 + Math.sin(upgAge * Math.PI) * 0.22;
    }
  }

  ctx.translate(cx, cy);
  if (scaleY !== 1) ctx.scale(1, scaleY);

  const litWin = isNight ? '#fde08d' : '#a5d8f3';
  const dimWin = isNight ? '#3b4a63' : '#7cb8db';
  const winColor = tile.powered || !isNight ? litWin : dimWin;

  // Base lot pad
  if (b !== 'road') {
    drawDiamond(ctx, 0, 0, HALF_W * 0.96, HALF_H * 0.96);
    if (b === 'park') {
      ctx.fillStyle = isNight ? '#1f4a33' : '#6cc270';
    } else if (b === 'industrial' || b === 'coal_power') {
      ctx.fillStyle = isNight ? '#333b48' : '#b7b5ad';
    } else if (b === 'commercial' || b === 'hospital' || b === 'school') {
      ctx.fillStyle = isNight ? '#394150' : '#d6d4cd';
    } else {
      ctx.fillStyle = isNight ? '#284534' : '#7cc26e';
    }
    ctx.fill();
  }

  if (b === 'road') {
    const mask = getRoadMask(state, tile.x, tile.y);
    drawRoadTile(ctx, 0, 0, mask, tile.terrain === 'water', isNight);
  } else if (b === 'residential') {
    if (tile.level === 1) {
      // Cozy tropical cottage
      const wallL = isNight ? '#b5a897' : '#f4eee2';
      const wallR = isNight ? '#968a7a' : '#e0d6c5';
      const roofPal = [
        ['#d96b4e', '#b85038'],
        ['#3d7a80', '#29575c'],
        ['#c87d45', '#a15e2e'],
        ['#8e5c7a', '#6b425b'],
      ][tile.variant % 4];
      const box = drawIsoBox(ctx, 0, 1, 0.56, 0.52, 13, wallL, wallL, wallR);
      drawPitchedRoof(ctx, box, 13, 9, roofPal[0], roofPal[1], wallL);
      drawWindowsOnFace(ctx, box.wx, box.wy, box.sx, box.sy, 13, 2, 1, winColor, 4, 4);
      drawWindowsOnFace(ctx, box.sx, box.sy, box.ex, box.ey, 13, 2, 1, winColor, 4, 4);
      // Tiny garden tree
      drawTree(ctx, -16, 4, 0.52, Math.sin(time * 1.4 + tile.x) * 0.7, false, isNight);
    } else if (tile.level === 2) {
      // Modern 3-story town apartment
      const wallL = isNight ? '#9fa9b8' : '#f1f5f9';
      const wallR = isNight ? '#7f8b9c' : '#cbd5e1';
      const topC = isNight ? '#566478' : '#e2e8f0';
      const box = drawIsoBox(ctx, 0, 2, 0.64, 0.62, 26, topC, wallL, wallR);
      // Terracotta accent roof strip
      drawIsoBox(ctx, 0, -24, 0.6, 0.58, 3.5, '#d97757', '#b85a3d', '#9e472d');
      drawWindowsOnFace(ctx, box.wx, box.wy, box.sx, box.sy, 25, 3, 2, winColor, 5, 4);
      drawWindowsOnFace(ctx, box.sx, box.sy, box.ex, box.ey, 25, 3, 2, winColor, 5, 4);
      drawTree(ctx, 18, 4, 0.48, Math.sin(time * 1.2 + tile.y) * 0.6, false, isNight);
    } else {
      // Lv 3 Residential high-rise tower with rooftop garden
      const wallL = isNight ? '#8e9bae' : '#f8fafc';
      const wallR = isNight ? '#6e7c91' : '#d5dde7';
      const box = drawIsoBox(ctx, 0, 2, 0.66, 0.64, 46, '#65a373', wallL, wallR);
      drawWindowsOnFace(ctx, box.wx, box.wy, box.sx, box.sy, 44, 3, 5, winColor, 6, 4);
      drawWindowsOnFace(ctx, box.sx, box.sy, box.ex, box.ey, 44, 3, 5, winColor, 6, 4);
      // Rooftop penthouse & greenery
      drawIsoBox(ctx, -2, -44, 0.34, 0.32, 9, '#e2e8f0', '#cbd5e1', '#94a3b8');
      drawTree(ctx, 8, -45, 0.36, Math.sin(time * 1.5 + tile.x) * 0.5, false, isNight);
    }
  } else if (b === 'commercial') {
    if (tile.level === 1) {
      // Cozy market kiosk with awning
      const wallL = isNight ? '#8fa6bd' : '#e8f1f8';
      const wallR = isNight ? '#6d859e' : '#c6dae8';
      const box = drawIsoBox(ctx, 0, 1, 0.62, 0.58, 16, '#64748b', wallL, wallR);
      // Colorful storefront awning
      const awningC = ['#3b82f6', '#0ea5e9', '#e11d48', '#f59e0b'][tile.variant % 4];
      drawIsoBox(ctx, 0, -14, 0.65, 0.61, 3.5, awningC, awningC, awningC);
      drawWindowsOnFace(ctx, box.wx, box.wy, box.sx, box.sy, 14, 2, 1, winColor, 3, 4);
      drawWindowsOnFace(ctx, box.sx, box.sy, box.ex, box.ey, 14, 2, 1, winColor, 3, 4);
    } else if (tile.level === 2) {
      // Modern shophouse / café block
      const wallL = isNight ? '#6f8fb0' : '#dbeafe';
      const wallR = isNight ? '#516f8e' : '#93c5fd';
      const box = drawIsoBox(ctx, 0, 2, 0.68, 0.64, 30, '#475569', wallL, wallR);
      drawWindowsOnFace(ctx, box.wx, box.wy, box.sx, box.sy, 29, 3, 3, winColor, 4, 4);
      drawWindowsOnFace(ctx, box.sx, box.sy, box.ex, box.ey, 29, 3, 3, winColor, 4, 4);
      // Rooftop billboard unit
      drawIsoBox(ctx, -4, -28, 0.25, 0.2, 6, '#38bdf8', '#0284c7', '#0369a1');
    } else {
      // Gleaming commercial skyscraper
      const wallL = isNight ? '#446287' : '#60a5fa';
      const wallR = isNight ? '#2d4563' : '#2563eb';
      const box = drawIsoBox(ctx, 0, 2, 0.68, 0.68, 56, '#94a3b8', wallL, wallR);
      const towerWin = isNight ? '#fef08a' : '#e0f2fe';
      drawWindowsOnFace(ctx, box.wx, box.wy, box.sx, box.sy, 54, 4, 6, towerWin, 5, 4);
      drawWindowsOnFace(ctx, box.sx, box.sy, box.ex, box.ey, 54, 4, 6, towerWin, 5, 4);
      // Crown tier + spire
      drawIsoBox(ctx, 0, -54, 0.42, 0.42, 10, '#e2e8f0', '#3b82f6', '#1d4ed8');
      ctx.strokeStyle = isNight ? '#e2e8f0' : '#475569';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(0, -64);
      ctx.lineTo(0, -78);
      ctx.stroke();
      // Aviation beacon light at night
      if (isNight && Math.sin(time * 4 + tile.x) > 0) {
        ctx.fillStyle = '#ef4444';
        ctx.beginPath();
        ctx.arc(0, -79, 2.2, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  } else if (b === 'industrial') {
    const h = tile.level === 1 ? 16 : tile.level === 2 ? 23 : 30;
    const wallL = isNight ? '#6e655c' : '#d6ccc2';
    const wallR = isNight ? '#524b44' : '#b5a89a';
    const roofC = isNight ? '#4c3e33' : '#9c6644';
    const box = drawIsoBox(ctx, -2, 2, 0.72, 0.66, h, roofC, wallL, wallR);
    drawWindowsOnFace(ctx, box.wx, box.wy, box.sx, box.sy, h, 3, tile.level, isNight ? '#fcd34d' : '#64748b', 4, 5);
    // Tall smokestack
    drawIsoBox(ctx, 11, -2, 0.14, 0.14, h + 18, '#334155', '#94a3b8', '#64748b');
    // Orange warning stripe near stack top
    drawIsoBox(ctx, 11, -(h + 13), 0.145, 0.145, 4, '#ea580c', '#ea580c', '#c2410c');
    if (tile.level >= 3) {
      drawIsoBox(ctx, -12, -h + 2, 0.16, 0.16, 18, '#cbd5e1', '#e2e8f0', '#94a3b8');
    }
  } else if (b === 'wind_power') {
    // Concrete pad
    drawIsoBox(ctx, 0, 2, 0.34, 0.34, 3, '#e2e8f0', '#cbd5e1', '#94a3b8');
    // Tapered white mast
    ctx.beginPath();
    ctx.moveTo(-4, -1);
    ctx.lineTo(4, -1);
    ctx.lineTo(1.8, -46);
    ctx.lineTo(-1.8, -46);
    ctx.closePath();
    ctx.fillStyle = isNight ? '#cbd5e1' : '#f8fafc';
    ctx.fill();
    ctx.strokeStyle = isNight ? '#64748b' : '#cbd5e1';
    ctx.lineWidth = 0.8;
    ctx.stroke();

    // Spinning rotor blades
    ctx.save();
    ctx.translate(0, -46);
    ctx.rotate(time * 2.1 + tile.x * 0.7 + tile.y * 0.3);
    for (let i = 0; i < 3; i++) {
      ctx.save();
      ctx.rotate((i * Math.PI * 2) / 3);
      ctx.beginPath();
      ctx.moveTo(-1.5, 0);
      ctx.lineTo(0, -21);
      ctx.lineTo(2.4, -2);
      ctx.closePath();
      ctx.fillStyle = isNight ? '#e2e8f0' : '#ffffff';
      ctx.fill();
      ctx.strokeStyle = '#94a3b8';
      ctx.lineWidth = 0.5;
      ctx.stroke();
      ctx.restore();
    }
    // Hub
    ctx.beginPath();
    ctx.arc(0, 0, 3, 0, Math.PI * 2);
    ctx.fillStyle = '#0ea5e9';
    ctx.fill();
    ctx.restore();
  } else if (b === 'coal_power') {
    drawIsoBox(ctx, -4, 3, 0.74, 0.66, 20, '#475569', '#64748b', '#475569');
    // Cooling tower cylinder (approximated as crisp tapered iso silhouette)
    ctx.beginPath();
    ctx.moveTo(4, 1);
    ctx.quadraticCurveTo(8, -16, 6, -34);
    ctx.lineTo(18, -34);
    ctx.quadraticCurveTo(16, -16, 20, 1);
    ctx.closePath();
    ctx.fillStyle = isNight ? '#64748b' : '#cbd5e1';
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(12, -34, 6, 3, 0, 0, Math.PI * 2);
    ctx.fillStyle = '#334155';
    ctx.fill();
    // Striped smokestack
    drawIsoBox(ctx, -12, -16, 0.14, 0.14, 28, '#1e293b', '#e2e8f0', '#94a3b8');
    drawIsoBox(ctx, -12, -39, 0.145, 0.145, 5, '#ef4444', '#ef4444', '#b91c1c');
  } else if (b === 'water_tower') {
    // 4 steel support legs
    ctx.strokeStyle = isNight ? '#64748b' : '#475569';
    ctx.lineWidth = 2.2;
    const legs = [
      [-9, 3, -7, -20],
      [9, 3, 7, -20],
      [0, 7, 0, -18],
      [0, -2, 0, -22],
    ];
    for (const [x1, y1, x2, y2] of legs) {
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.stroke();
    }
    // Cross brace
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(-8, -8);
    ctx.lineTo(8, -8);
    ctx.stroke();

    // Blue water tank cylinder
    ctx.fillStyle = isNight ? '#0369a1' : '#0ea5e9';
    ctx.fillRect(-13, -34, 26, 15);
    ctx.beginPath();
    ctx.ellipse(0, -19, 13, 6, 0, 0, Math.PI);
    ctx.fillStyle = isNight ? '#075985' : '#0284c7';
    ctx.fill();
    // Conical cap
    ctx.beginPath();
    ctx.ellipse(0, -34, 13, 6, 0, 0, Math.PI * 2);
    ctx.fillStyle = isNight ? '#38bdf8' : '#7dd3fc';
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(-13, -34);
    ctx.lineTo(0, -45);
    ctx.lineTo(13, -34);
    ctx.closePath();
    ctx.fillStyle = isNight ? '#0284c7' : '#38bdf8';
    ctx.fill();
  } else if (b === 'park') {
    // Stone cross plaza
    drawDiamond(ctx, 0, 0, HALF_W * 0.45, HALF_H * 0.45);
    ctx.fillStyle = isNight ? '#475569' : '#e7e2d5';
    ctx.fill();
    // Animated central fountain
    ctx.beginPath();
    ctx.ellipse(0, 0, 11, 5.5, 0, 0, Math.PI * 2);
    ctx.fillStyle = isNight ? '#0369a1' : '#38bdf8';
    ctx.fill();
    ctx.strokeStyle = isNight ? '#94a3b8' : '#f1f5f9';
    ctx.lineWidth = 2;
    ctx.stroke();
    // Fountain spray
    const jet = 4 + Math.sin(time * 5 + tile.x) * 2;
    ctx.strokeStyle = '#e0f2fe';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(0, -jet - 4);
    ctx.stroke();
    // Corner trees
    const sway = Math.sin(time * 1.6 + tile.x + tile.y) * 0.8;
    drawTree(ctx, -16, -2, 0.7, sway, false, isNight);
    drawTree(ctx, 16, -2, 0.65, sway, true, isNight);
    drawTree(ctx, 0, -10, 0.6, sway, false, isNight);
  } else if (b === 'school') {
    // Main warm civic building
    const box = drawIsoBox(ctx, 0, 2, 0.74, 0.62, 18, '#fef3c7', '#fef9e7', '#f1dfb3');
    drawPitchedRoof(ctx, box, 18, 9, '#d97706', '#b45309', '#fef3c7');
    drawWindowsOnFace(ctx, box.wx, box.wy, box.sx, box.sy, 17, 3, 1, winColor, 4, 4);
    drawWindowsOnFace(ctx, box.sx, box.sy, box.ex, box.ey, 17, 3, 1, winColor, 4, 4);
    // Flagpole with waving Indonesian red-white flag
    ctx.strokeStyle = '#64748b';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(19, 4);
    ctx.lineTo(19, -22);
    ctx.stroke();
    const wave = Math.sin(time * 4.5 + tile.x) * 1.5;
    ctx.fillStyle = '#dc2626';
    ctx.fillRect(19, -22, 9, 3.2 + wave * 0.2);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(19, -18.8 + wave * 0.2, 9, 3.2);
  } else if (b === 'hospital') {
    // Crisp white multi-wing medical building
    const box = drawIsoBox(ctx, 0, 2, 0.76, 0.72, 28, '#f8fafc', '#ffffff', '#e2e8f0');
    drawWindowsOnFace(ctx, box.wx, box.wy, box.sx, box.sy, 26, 4, 2, isNight ? '#bae6fd' : '#38bdf8', 5, 4);
    drawWindowsOnFace(ctx, box.sx, box.sy, box.ex, box.ey, 26, 4, 2, isNight ? '#bae6fd' : '#0284c7', 5, 4);
    // Rooftop Red Cross emblem
    ctx.fillStyle = '#dc2626';
    ctx.fillRect(-7, -30, 14, 4);
    ctx.fillRect(-2, -35, 4, 14);
    // Entrance canopy
    drawIsoBox(ctx, 6, 8, 0.22, 0.14, 5, '#ef4444', '#dc2626', '#b91c1c');
  }

  // Subtle bobbing status icon if a zone lacks utility or road
  if (
    ghostAlpha === 1 &&
    (b === 'residential' || b === 'commercial' || b === 'industrial') &&
    (!tile.hasRoad || !tile.powered || !tile.watered)
  ) {
    const bob = Math.sin(time * 3.8 + tile.x + tile.y) * 2.5;
    const iconY = -(tile.level === 3 ? 68 : tile.level === 2 ? 46 : 30) + bob;
    let badgeBg = '#dc2626';
    let glyph = '!';
    if (!tile.hasRoad) {
      badgeBg = '#f59e0b';
      glyph = 'R';
    } else if (!tile.powered) {
      badgeBg = '#eab308';
      glyph = '⚡';
    } else if (!tile.watered) {
      badgeBg = '#0284c7';
      glyph = '💧';
    }
    ctx.fillStyle = badgeBg;
    ctx.beginPath();
    ctx.arc(0, iconY, 8, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 1.4;
    ctx.stroke();
    ctx.fillStyle = '#ffffff';
    ctx.font = '700 9px "Plus Jakarta Sans", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(glyph, 0, iconY + 0.5);
  }

  ctx.restore();
}

export function renderCityCanvas(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  rc: RenderContextState
): void {
  const { city, camera, hoverTile, selectedTile, activeTool, vehicles, particles, floatingTexts, time, nowMs } = rc;
  const isNight = city.isNight;

  // 1. Serene architectural sky / sea backdrop
  const bgGrad = ctx.createLinearGradient(0, 0, 0, height);
  if (isNight) {
    bgGrad.addColorStop(0, '#0f172a');
    bgGrad.addColorStop(0.55, '#172540');
    bgGrad.addColorStop(1, '#1e3252');
  } else {
    bgGrad.addColorStop(0, '#dceaf3');
    bgGrad.addColorStop(0.5, '#c7dfed');
    bgGrad.addColorStop(1, '#b2d2e5');
  }
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, width, height);

  // Subtle stars at night
  if (isNight) {
    ctx.fillStyle = 'rgba(248, 250, 252, 0.55)';
    for (let i = 0; i < 42; i++) {
      const sx = ((i * 197.3) % 1) * width;
      const sy = ((i * 89.7) % 0.65) * height;
      const twinkle = 0.4 + 0.6 * Math.sin(time * 2 + i * 1.3);
      ctx.globalAlpha = twinkle * 0.65;
      ctx.beginPath();
      ctx.arc(sx, sy, (i % 3 === 0 ? 1.5 : 1), 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  // Transform into world camera coordinates
  ctx.save();
  ctx.translate(width / 2, height / 2);
  ctx.scale(camera.zoom, camera.zoom);
  const centerIsoY = ((city.size - 1) * TILE_H) / 2;
  ctx.translate(camera.x, camera.y - centerIsoY);

  // Island soft drop shadow beneath the floating diorama slab
  ctx.save();
  const s = city.size;
  const topCorner = gridToIso(0, 0);
  const rightCorner = gridToIso(s, 0);
  const bottomCorner = gridToIso(s, s);
  const leftCorner = gridToIso(0, s);
  ctx.beginPath();
  ctx.moveTo(topCorner.sx, topCorner.sy - HALF_H + ISLAND_SKIRT + 18);
  ctx.lineTo(rightCorner.sx, rightCorner.sy - HALF_H + ISLAND_SKIRT + 18);
  ctx.lineTo(bottomCorner.sx, bottomCorner.sy - HALF_H + ISLAND_SKIRT + 22);
  ctx.lineTo(leftCorner.sx, leftCorner.sy - HALF_H + ISLAND_SKIRT + 18);
  ctx.closePath();
  ctx.fillStyle = isNight ? 'rgba(2, 6, 23, 0.42)' : 'rgba(15, 45, 70, 0.14)';
  ctx.fill();
  ctx.restore();

  // Compute tool preview radius if hovering a radius building
  let radiusInfo: { cx: number; cy: number; r: number; color: string } | null = null;
  if (hoverTile && activeTool !== 'select' && activeTool !== 'bulldoze') {
    const def = BUILDING_CATALOG[activeTool];
    if (def.happinessRadius > 0) {
      radiusInfo = { cx: hoverTile.x, cy: hoverTile.y, r: def.happinessRadius, color: 'rgba(34,197,94,0.22)' };
    } else if (def.pollutionRadius > 0 && def.pollutionAmount > 0) {
      radiusInfo = { cx: hoverTile.x, cy: hoverTile.y, r: def.pollutionRadius, color: 'rgba(234,88,12,0.22)' };
    }
  } else if (selectedTile) {
    const sel = city.tiles[selectedTile.y]?.[selectedTile.x];
    if (sel?.building) {
      const def = BUILDING_CATALOG[sel.building];
      if (def.happinessRadius > 0) {
        radiusInfo = { cx: sel.x, cy: sel.y, r: def.happinessRadius, color: 'rgba(34,197,94,0.2)' };
      } else if (def.pollutionRadius > 0 && def.pollutionAmount > 0) {
        radiusInfo = { cx: sel.x, cy: sel.y, r: def.pollutionRadius, color: 'rgba(234,88,12,0.2)' };
      }
    }
  }

  // 2. Render tiles back-to-front (painter's algorithm)
  for (let y = 0; y < s; y++) {
    for (let x = 0; x < s; x++) {
      const tile = city.tiles[y][x];
      const { sx, sy } = gridToIso(x, y);
      const isWater = tile.terrain === 'water';
      const elevOffset = isWater ? 0 : LAND_ELEV;
      const cy = sy - elevOffset;

      // Side skirt faces on the front borders of the island OR exposed land next to water
      const drawSouthEdge = y === s - 1 || (!isWater && city.tiles[y + 1][x].terrain === 'water');
      const drawEastEdge = x === s - 1 || (!isWater && city.tiles[y][x + 1].terrain === 'water');

      if (y === s - 1) {
        const depth = isWater ? ISLAND_SKIRT - 2 : LAND_ELEV + ISLAND_SKIRT;
        ctx.beginPath();
        ctx.moveTo(sx - HALF_W, cy);
        ctx.lineTo(sx, cy + HALF_H);
        ctx.lineTo(sx, cy + HALF_H + depth);
        ctx.lineTo(sx - HALF_W, cy + depth);
        ctx.closePath();
        ctx.fillStyle = isWater
          ? isNight
            ? '#0c3b5e'
            : '#2c82ad'
          : isNight
          ? '#3b322c'
          : '#8c7258';
        ctx.fill();
      } else if (drawSouthEdge) {
        ctx.beginPath();
        ctx.moveTo(sx - HALF_W, cy);
        ctx.lineTo(sx, cy + HALF_H);
        ctx.lineTo(sx, cy + HALF_H + LAND_ELEV);
        ctx.lineTo(sx - HALF_W, cy + LAND_ELEV);
        ctx.closePath();
        ctx.fillStyle = isNight ? '#443a32' : '#9c8369';
        ctx.fill();
      }

      if (x === s - 1) {
        const depth = isWater ? ISLAND_SKIRT - 2 : LAND_ELEV + ISLAND_SKIRT;
        ctx.beginPath();
        ctx.moveTo(sx, cy + HALF_H);
        ctx.lineTo(sx + HALF_W, cy);
        ctx.lineTo(sx + HALF_W, cy + depth);
        ctx.lineTo(sx, cy + HALF_H + depth);
        ctx.closePath();
        ctx.fillStyle = isWater
          ? isNight
            ? '#082c47'
            : '#206b91'
          : isNight
          ? '#2a241f'
          : '#705944';
        ctx.fill();
      } else if (drawEastEdge) {
        ctx.beginPath();
        ctx.moveTo(sx, cy + HALF_H);
        ctx.lineTo(sx + HALF_W, cy);
        ctx.lineTo(sx + HALF_W, cy + LAND_ELEV);
        ctx.lineTo(sx, cy + HALF_H + LAND_ELEV);
        ctx.closePath();
        ctx.fillStyle = isNight ? '#332b24' : '#826b53';
        ctx.fill();
      }

      // Tile surface fill
      drawDiamond(ctx, sx, cy, HALF_W + 0.4, HALF_H + 0.4);
      const checker = (x + y) % 2 === 0;
      if (isWater) {
        const wave = Math.sin(time * 2.1 + x * 0.8 + y * 0.6) * 0.5 + 0.5;
        ctx.fillStyle = isNight
          ? wave > 0.55
            ? '#134a73'
            : '#0f3d61'
          : wave > 0.55
          ? '#4ea8d4'
          : '#3e96c2';
        ctx.fill();
        // Subtle water sparkle ripple
        ctx.strokeStyle = isNight ? 'rgba(186,230,253,0.16)' : 'rgba(255,255,255,0.34)';
        ctx.lineWidth = 1;
        const rx = sx + Math.sin(time * 1.4 + x + y) * 5;
        ctx.beginPath();
        ctx.moveTo(rx - 5, cy - 1);
        ctx.lineTo(rx + 5, cy - 1);
        ctx.stroke();
      } else if (tile.terrain === 'sand') {
        ctx.fillStyle = isNight
          ? checker
            ? '#6b5e46'
            : '#63563f'
          : checker
          ? '#ebd9ad'
          : '#e2cea0';
        ctx.fill();
      } else {
        ctx.fillStyle = isNight
          ? checker
            ? '#244233'
            : '#203b2d'
          : checker
          ? '#81c771'
          : '#77be67';
        ctx.fill();
      }

      // Subtle architectural grid hairline
      ctx.strokeStyle = isNight ? 'rgba(255,255,255,0.04)' : 'rgba(255,255,255,0.18)';
      ctx.lineWidth = 0.6;
      ctx.stroke();

      // Radius ring highlight tint
      if (radiusInfo) {
        const dist = Math.hypot(x - radiusInfo.cx, y - radiusInfo.cy);
        if (dist <= radiusInfo.r) {
          drawDiamond(ctx, sx, cy, HALF_W * 0.96, HALF_H * 0.96);
          ctx.fillStyle = radiusInfo.color;
          ctx.fill();
        }
      }

      // Natural props on empty tiles
      if (!tile.building) {
        if (tile.terrain === 'forest') {
          const sway = Math.sin(time * 1.5 + x * 0.9 + y * 0.6) * 0.9;
          drawTree(ctx, sx - 8, cy + 2, 0.78, sway, tile.variant % 2 === 0, isNight);
          drawTree(ctx, sx + 9, cy + 4, 0.68, sway, tile.variant % 2 === 1, isNight);
          drawTree(ctx, sx + 1, cy - 5, 0.72, sway, true, isNight);
        } else if (tile.terrain === 'rock') {
          drawIsoBox(ctx, sx - 4, cy + 2, 0.34, 0.3, 9, '#cbd5e1', '#94a3b8', '#64748b');
          drawIsoBox(ctx, sx + 8, cy + 4, 0.2, 0.18, 6, '#e2e8f0', '#94a3b8', '#64748b');
        }
      } else {
        drawBuilding(ctx, tile, sx, cy, city, time, nowMs, 1);
      }

      // Selected tile highlight frame
      if (selectedTile && selectedTile.x === x && selectedTile.y === y) {
        drawDiamond(ctx, sx, cy, HALF_W * 0.95, HALF_H * 0.95);
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 2.6;
        ctx.stroke();
        drawDiamond(ctx, sx, cy, HALF_W * 0.99, HALF_H * 0.99);
        ctx.strokeStyle = '#0ea5e9';
        ctx.lineWidth = 1.4;
        ctx.stroke();
      }

      // Hover tile highlight + placement ghost preview
      if (hoverTile && hoverTile.x === x && hoverTile.y === y) {
        if (activeTool === 'select') {
          drawDiamond(ctx, sx, cy, HALF_W * 0.95, HALF_H * 0.95);
          ctx.strokeStyle = 'rgba(255,255,255,0.85)';
          ctx.lineWidth = 2;
          ctx.stroke();
        } else if (activeTool === 'bulldoze') {
          drawDiamond(ctx, sx, cy, HALF_W * 0.95, HALF_H * 0.95);
          ctx.fillStyle = 'rgba(220,38,38,0.32)';
          ctx.fill();
          ctx.strokeStyle = '#ef4444';
          ctx.lineWidth = 2;
          ctx.stroke();
        } else {
          const check = canPlaceBuilding(city, x, y, activeTool);
          drawDiamond(ctx, sx, cy, HALF_W * 0.95, HALF_H * 0.95);
          ctx.fillStyle = check.ok ? 'rgba(16,185,129,0.28)' : 'rgba(220,38,38,0.32)';
          ctx.fill();
          ctx.strokeStyle = check.ok ? '#10b981' : '#ef4444';
          ctx.lineWidth = 2;
          ctx.stroke();
          if (check.ok) {
            const ghost: Tile = {
              ...tile,
              building: activeTool as BuildingType,
              level: 1,
              hasRoad: true,
              powered: true,
              watered: true,
            };
            drawBuilding(ctx, ghost, sx, cy, city, time, nowMs, 0.7);
          }
        }
      }
    }
  }

  // 3. Draw animated vehicles along roads
  for (const v of vehicles) {
    const wx = v.fromX + (v.toX - v.fromX) * v.progress;
    const wy = v.fromY + (v.toY - v.fromY) * v.progress;
    const dx = v.toX - v.fromX;
    const dy = v.toY - v.fromY;
    // Slight lane shift perpendicular to direction
    const lx = wx - dy * v.laneOffset;
    const ly = wy + dx * v.laneOffset;
    const { sx, sy } = gridToIso(lx, ly);
    const vy = sy - LAND_ELEV;

    // Car shadow
    ctx.fillStyle = 'rgba(15,23,42,0.32)';
    ctx.beginPath();
    ctx.ellipse(sx, vy + 1, 5.2, 2.8, 0, 0, Math.PI * 2);
    ctx.fill();

    // Car headlight glow at night
    if (isNight) {
      const hx = (dx - dy) * 8;
      const hy = (dx + dy) * 4;
      const grad = ctx.createRadialGradient(sx + hx, vy + hy, 1, sx + hx, vy + hy, 11);
      grad.addColorStop(0, 'rgba(254, 240, 138, 0.65)');
      grad.addColorStop(1, 'rgba(254, 240, 138, 0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(sx + hx, vy + hy, 11, 0, Math.PI * 2);
      ctx.fill();
    }

    // Crisp car body
    ctx.fillStyle = v.color;
    ctx.fillRect(sx - 4, vy - 5, 8, 5);
    ctx.fillStyle = isNight ? '#fef9c3' : '#e0f2fe';
    ctx.fillRect(sx - 2.6, vy - 7, 5.2, 2.8);
  }

  // 4. Particles (build dust, factory smoke, upgrade sparkles)
  for (const p of particles) {
    const { sx, sy } = gridToIso(p.worldX, p.worldY);
    const alpha = Math.max(0, 1 - p.life / p.maxLife) * p.alpha;
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.fillStyle = p.color;
    ctx.beginPath();
    ctx.arc(sx, sy - LAND_ELEV - p.z, p.size, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // 5. Drifting soft cloud shadows (daytime only)
  if (!isNight) {
    ctx.save();
    ctx.fillStyle = 'rgba(255,255,255,0.16)';
    for (let i = 0; i < 3; i++) {
      const cx = ((time * (14 + i * 5) + i * 320) % 1300) - 650;
      const cy = 120 + i * 165;
      ctx.beginPath();
      ctx.ellipse(cx, cy, 110 + i * 25, 42 + i * 8, -0.25, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  // 6. Floating feedback text (+$, level up, etc.)
  for (const ft of floatingTexts) {
    const { sx, sy } = gridToIso(ft.worldX, ft.worldY);
    const t = ft.life / ft.maxLife;
    const alpha = t < 0.2 ? t / 0.2 : Math.max(0, 1 - (t - 0.2) / 0.8);
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.font = '700 13px "Plus Jakarta Sans", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineWidth = 3.5;
    ctx.strokeStyle = isNight ? 'rgba(15,23,42,0.88)' : 'rgba(255,255,255,0.92)';
    const drawY = sy - LAND_ELEV - ft.z;
    ctx.strokeText(ft.text, sx, drawY);
    ctx.fillStyle = ft.color;
    ctx.fillText(ft.text, sx, drawY);
    ctx.restore();
  }

  ctx.restore();
}
