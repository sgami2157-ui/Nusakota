import {
  AssetEntry,
  classifyRoadShape,
  LOGICAL_TILE_H,
  LOGICAL_TILE_W,
} from './AssetManifest';
import { FALLBACK_TEXTURE_KEY } from './TextureRegistry';
import { BuildingType } from '../../game/types';

const HALF_W = LOGICAL_TILE_W / 2; // 34
const HALF_H = LOGICAL_TILE_H / 2; // 17

function makeCanvas(width: number, height: number): {
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
} {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Could not create 2D canvas context for procedural art');
  }
  return { canvas, ctx };
}

function diamondPath(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  hw = HALF_W,
  hh = HALF_H
) {
  ctx.beginPath();
  ctx.moveTo(cx, cy - hh);
  ctx.lineTo(cx + hw, cy);
  ctx.lineTo(cx, cy + hh);
  ctx.lineTo(cx - hw, cy);
  ctx.closePath();
}

function drawCastShadow(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  offsetX: number,
  offsetY: number,
  alpha = 0.22
) {
  ctx.save();
  ctx.fillStyle = `rgba(15, 23, 42, ${alpha})`;
  ctx.beginPath();
  ctx.ellipse(cx + offsetX, cy + offsetY, rx * HALF_W, ry * HALF_H, 0.12, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

interface BoxCorners {
  nx: number;
  ny: number;
  ex: number;
  ey: number;
  sx: number;
  sy: number;
  wx: number;
  wy: number;
}

function drawIsoBox(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  height: number,
  topCol: string,
  leftCol: string,
  rightCol: string,
  edgeCol?: string
): BoxCorners {
  const hwX = rx * HALF_W;
  const hhX = rx * HALF_H;
  const hwY = ry * HALF_W;
  const hhY = ry * HALF_H;

  const nx = cx - hwX + hwY;
  const ny = cy - hhX - hhY;
  const ex = cx + hwX + hwY;
  const ey = cy + hhX - hhY;
  const sx = cx + hwX - hwY;
  const sy = cy + hhX + hhY;
  const wx = cx - hwX - hwY;
  const wy = cy - hhX + hhY;

  // Left face (lit side)
  ctx.beginPath();
  ctx.moveTo(wx, wy);
  ctx.lineTo(sx, sy);
  ctx.lineTo(sx, sy - height);
  ctx.lineTo(wx, wy - height);
  ctx.closePath();
  ctx.fillStyle = leftCol;
  ctx.fill();
  if (edgeCol) {
    ctx.strokeStyle = edgeCol;
    ctx.lineWidth = 0.65;
    ctx.stroke();
  }

  // Right face (shaded side)
  ctx.beginPath();
  ctx.moveTo(sx, sy);
  ctx.lineTo(ex, ey);
  ctx.lineTo(ex, ey - height);
  ctx.lineTo(sx, sy - height);
  ctx.closePath();
  ctx.fillStyle = rightCol;
  ctx.fill();
  if (edgeCol) {
    ctx.strokeStyle = edgeCol;
    ctx.lineWidth = 0.65;
    ctx.stroke();
  }

  // Top face
  ctx.beginPath();
  ctx.moveTo(nx, ny - height);
  ctx.lineTo(ex, ey - height);
  ctx.lineTo(sx, sy - height);
  ctx.lineTo(wx, wy - height);
  ctx.closePath();
  ctx.fillStyle = topCol;
  ctx.fill();
  if (edgeCol) {
    ctx.strokeStyle = edgeCol;
    ctx.lineWidth = 0.65;
    ctx.stroke();
  }

  return { nx, ny, ex, ey, sx, sy, wx, wy };
}

function drawWindows(
  ctx: CanvasRenderingContext2D,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  height: number,
  cols: number,
  rows: number,
  color: string,
  frameColor?: string,
  marginBottom = 4,
  marginTop = 3
) {
  const usableH = Math.max(2, height - marginBottom - marginTop);
  for (let r = 0; r < rows; r++) {
    const zb0 = marginBottom + usableH * ((r + 0.2) / rows);
    const zb1 = marginBottom + usableH * ((r + 0.78) / rows);
    for (let c = 0; c < cols; c++) {
      const u0 = (c + 0.2) / cols;
      const u1 = (c + 0.8) / cols;
      ctx.beginPath();
      ctx.moveTo(x0 + (x1 - x0) * u0, y0 + (y1 - y0) * u0 - zb0);
      ctx.lineTo(x0 + (x1 - x0) * u1, y0 + (y1 - y0) * u1 - zb0);
      ctx.lineTo(x0 + (x1 - x0) * u1, y0 + (y1 - y0) * u1 - zb1);
      ctx.lineTo(x0 + (x1 - x0) * u0, y0 + (y1 - y0) * u0 - zb1);
      ctx.closePath();
      ctx.fillStyle = color;
      ctx.fill();
      if (frameColor) {
        ctx.strokeStyle = frameColor;
        ctx.lineWidth = 0.35;
        ctx.stroke();
      }
    }
  }
}

function drawPitchedRoof(
  ctx: CanvasRenderingContext2D,
  c: BoxCorners,
  wallH: number,
  peakH: number,
  leftCol: string,
  rightCol: string,
  gableCol: string,
  overhang = 1.6
) {
  const r1x = (c.nx + c.ex) / 2;
  const r1y = (c.ny + c.ey) / 2 - wallH - peakH;
  const r2x = (c.wx + c.sx) / 2;
  const r2y = (c.wy + c.sy) / 2 - wallH - peakH;

  // NW slope
  ctx.beginPath();
  ctx.moveTo(c.nx, c.ny - wallH - overhang * 0.2);
  ctx.lineTo(c.wx - overhang, c.wy - wallH + overhang * 0.5);
  ctx.lineTo(r2x, r2y);
  ctx.lineTo(r1x, r1y);
  ctx.closePath();
  ctx.fillStyle = leftCol;
  ctx.fill();

  // SE slope
  ctx.beginPath();
  ctx.moveTo(c.ex + overhang, c.ey - wallH + overhang * 0.5);
  ctx.lineTo(c.sx, c.sy - wallH + overhang * 0.7);
  ctx.lineTo(r2x, r2y);
  ctx.lineTo(r1x, r1y);
  ctx.closePath();
  ctx.fillStyle = rightCol;
  ctx.fill();

  // Ridge highlight line
  ctx.strokeStyle = 'rgba(255,255,255,0.28)';
  ctx.lineWidth = 0.9;
  ctx.beginPath();
  ctx.moveTo(r1x, r1y);
  ctx.lineTo(r2x, r2y);
  ctx.stroke();

  // Front gable
  ctx.beginPath();
  ctx.moveTo(c.wx, c.wy - wallH);
  ctx.lineTo(c.sx, c.sy - wallH);
  ctx.lineTo(r2x, r2y);
  ctx.closePath();
  ctx.fillStyle = gableCol;
  ctx.fill();
}

function drawTree(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  scale: number,
  isPine: boolean,
  isNight: boolean
) {
  ctx.fillStyle = isNight ? 'rgba(5, 10, 20, 0.45)' : 'rgba(22, 48, 30, 0.22)';
  ctx.beginPath();
  ctx.ellipse(x + 2.8 * scale, y + 1.4, 7.2 * scale, 3.6 * scale, 0.1, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = isNight ? '#3a281d' : '#6c4936';
  ctx.fillRect(x - 1.3 * scale, y - 6.5 * scale, 2.6 * scale, 6.8 * scale);

  if (isPine) {
    const tiers = [
      { oy: 5, w: 8, h: 10, col: isNight ? '#17382b' : '#2a6b47' },
      { oy: 10.5, w: 6.2, h: 8.5, col: isNight ? '#1f4938' : '#3a885c' },
      { oy: 15.2, w: 4.4, h: 7, col: isNight ? '#295b45' : '#4ea371' },
    ];
    for (const t of tiers) {
      ctx.beginPath();
      ctx.moveTo(x, y - (t.oy + t.h) * scale);
      ctx.lineTo(x + t.w * scale, y - t.oy * scale);
      ctx.lineTo(x - t.w * scale, y - t.oy * scale);
      ctx.closePath();
      ctx.fillStyle = t.col;
      ctx.fill();
    }
    // Sunlit side highlight
    ctx.beginPath();
    ctx.moveTo(x, y - 22 * scale);
    ctx.lineTo(x - 1.8 * scale, y - 10 * scale);
    ctx.lineTo(x - 4.5 * scale, y - 15 * scale);
    ctx.closePath();
    ctx.fillStyle = isNight ? 'rgba(148,163,184,0.1)' : 'rgba(255,255,255,0.16)';
    ctx.fill();
  } else {
    ctx.fillStyle = isNight ? '#1b402f' : '#347d4d';
    ctx.beginPath();
    ctx.arc(x - 2.6 * scale, y - 9.2 * scale, 5.6 * scale, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = isNight ? '#24523d' : '#489a5c';
    ctx.beginPath();
    ctx.arc(x + 2.8 * scale, y - 10 * scale, 5.2 * scale, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = isNight ? '#2e664b' : '#66b974';
    ctx.beginPath();
    ctx.arc(x - 0.3 * scale, y - 13 * scale, 4.6 * scale, 0, Math.PI * 2);
    ctx.fill();
    // Tiny sunlit highlight dot
    ctx.fillStyle = isNight ? 'rgba(255,255,255,0.08)' : 'rgba(255,250,210,0.35)';
    ctx.beginPath();
    ctx.arc(x - 2 * scale, y - 14.5 * scale, 1.8 * scale, 0, Math.PI * 2);
    ctx.fill();
  }
}

function paintTerrain(ctx: CanvasRenderingContext2D, entry: AssetEntry): void {
  const cx = entry.width / entry.supersample / 2;
  const cy = entry.anchorY * (entry.height / entry.supersample);
  const terrain = String(entry.meta?.terrain ?? 'grass');
  const variant = Number(entry.meta?.variant ?? 0);
  const frame = Number(entry.meta?.frame ?? 0);
  const isNight = entry.meta?.mode === 'night';

  const skirtDepth = terrain === 'water' ? 14 : 26;

  // Stratified earth / water sides (only front two edges visible on diorama & cliffs)
  if (terrain === 'water') {
    // Left side
    ctx.beginPath();
    ctx.moveTo(cx - HALF_W, cy);
    ctx.lineTo(cx, cy + HALF_H);
    ctx.lineTo(cx, cy + HALF_H + skirtDepth);
    ctx.lineTo(cx - HALF_W, cy + skirtDepth);
    ctx.closePath();
    ctx.fillStyle = isNight ? '#0a3354' : '#2678a3';
    ctx.fill();

    // Right side
    ctx.beginPath();
    ctx.moveTo(cx, cy + HALF_H);
    ctx.lineTo(cx + HALF_W, cy);
    ctx.lineTo(cx + HALF_W, cy + skirtDepth);
    ctx.lineTo(cx, cy + HALF_H + skirtDepth);
    ctx.closePath();
    ctx.fillStyle = isNight ? '#07243d' : '#1b5d82';
    ctx.fill();
  } else {
    // Topsoil layer (upper 5px) + clay/bedrock strata below
    const strata = isNight
      ? [
          { y0: 0, h: 5, l: '#3c342b', r: '#2d2620' },
          { y0: 5, h: 9, l: '#4c3e32', r: '#362c23' },
          { y0: 14, h: skirtDepth - 14, l: '#30343f', r: '#22262e' },
        ]
      : [
          { y0: 0, h: 5, l: '#8c6e4e', r: '#6f553a' },
          { y0: 5, h: 9, l: '#a6825c', r: '#806345' },
          { y0: 14, h: skirtDepth - 14, l: '#756f68', r: '#59544f' },
        ];
    for (const s of strata) {
      ctx.beginPath();
      ctx.moveTo(cx - HALF_W, cy + s.y0);
      ctx.lineTo(cx, cy + HALF_H + s.y0);
      ctx.lineTo(cx, cy + HALF_H + s.y0 + s.h);
      ctx.lineTo(cx - HALF_W, cy + s.y0 + s.h);
      ctx.closePath();
      ctx.fillStyle = s.l;
      ctx.fill();

      ctx.beginPath();
      ctx.moveTo(cx, cy + HALF_H + s.y0);
      ctx.lineTo(cx + HALF_W, cy + s.y0);
      ctx.lineTo(cx + HALF_W, cy + s.y0 + s.h);
      ctx.lineTo(cx, cy + HALF_H + s.y0 + s.h);
      ctx.closePath();
      ctx.fillStyle = s.r;
      ctx.fill();
    }
  }

  // Top diamond surface
  diamondPath(ctx, cx, cy, HALF_W + 0.5, HALF_H + 0.5);
  if (terrain === 'water') {
    const grad = ctx.createLinearGradient(cx - HALF_W, cy - HALF_H, cx + HALF_W, cy + HALF_H);
    if (isNight) {
      grad.addColorStop(0, frame === 1 ? '#144c75' : '#104166');
      grad.addColorStop(1, '#0c314f');
    } else {
      grad.addColorStop(0, frame === 1 ? '#57b4e0' : '#46a1cf');
      grad.addColorStop(1, '#3189b8');
    }
    ctx.fillStyle = grad;
    ctx.fill();

    // Animated caustic ripple bands
    ctx.save();
    ctx.clip();
    ctx.strokeStyle = isNight ? 'rgba(186,230,253,0.18)' : 'rgba(255,255,255,0.38)';
    ctx.lineWidth = 1.25;
    const shift = (frame - 1) * 7;
    ctx.beginPath();
    ctx.moveTo(cx - 18 + shift, cy - 5);
    ctx.quadraticCurveTo(cx - 6 + shift, cy - 8, cx + 6 + shift, cy - 5);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(cx - 8 - shift * 0.6, cy + 5);
    ctx.quadraticCurveTo(cx + 4 - shift * 0.6, cy + 2, cx + 16 - shift * 0.6, cy + 5);
    ctx.stroke();
    ctx.restore();
  } else if (terrain === 'sand') {
    ctx.fillStyle = isNight
      ? variant === 0
        ? '#6f6147'
        : '#65583f'
      : variant === 0
      ? '#f0dfb4'
      : '#e5d1a1';
    ctx.fill();
    // Subtle pebble speckles
    ctx.fillStyle = isNight ? 'rgba(255,255,255,0.06)' : 'rgba(146,113,60,0.18)';
    ctx.fillRect(cx - 9, cy + 2, 2, 1.4);
    ctx.fillRect(cx + 8, cy - 3, 2.2, 1.3);
    ctx.fillRect(cx - 2, cy + 6, 1.6, 1.2);
  } else {
    const grassDay = ['#82c96d', '#78bf64', '#86cc74', '#72b85f'][variant % 4];
    const grassNight = ['#234232', '#1f3b2c', '#264736', '#1c3628'][variant % 4];
    ctx.fillStyle = isNight ? grassNight : grassDay;
    ctx.fill();

    // Subtle sunlit directional shading & tufts
    ctx.save();
    ctx.clip();
    if (variant === 1 || variant === 3) {
      ctx.fillStyle = isNight ? 'rgba(255,255,255,0.03)' : 'rgba(255,255,230,0.14)';
      ctx.beginPath();
      ctx.ellipse(cx - 10, cy - 2, 16, 7, -0.35, 0, Math.PI * 2);
      ctx.fill();
    }
    if (variant === 2 && !isNight) {
      // Tiny wildflowers
      const flowers = [
        [-8, 3, '#fef08a'],
        [10, -2, '#fde68a'],
        [2, 5, '#ffffff'],
      ] as const;
      for (const [fx, fy, col] of flowers) {
        ctx.fillStyle = col;
        ctx.beginPath();
        ctx.arc(cx + fx, cy + fy, 1.3, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();
  }

  // Subtle architectural tile edge hairline
  diamondPath(ctx, cx, cy, HALF_W, HALF_H);
  ctx.strokeStyle = isNight ? 'rgba(255,255,255,0.05)' : 'rgba(255,255,255,0.22)';
  ctx.lineWidth = 0.65;
  ctx.stroke();
}

function paintProp(ctx: CanvasRenderingContext2D, entry: AssetEntry): void {
  const cx = entry.width / entry.supersample / 2;
  const cy = entry.anchorY * (entry.height / entry.supersample);
  const prop = String(entry.meta?.prop ?? 'forest_a');
  const isNight = entry.meta?.mode === 'night';

  if (prop === 'forest_a') {
    drawTree(ctx, cx - 1, cy - 6, 0.78, true, isNight);
    drawTree(ctx, cx - 11, cy + 1, 0.82, false, isNight);
    drawTree(ctx, cx + 10, cy + 3, 0.72, true, isNight);
  } else if (prop === 'forest_b') {
    drawTree(ctx, cx + 2, cy - 7, 0.75, false, isNight);
    drawTree(ctx, cx - 10, cy + 2, 0.76, true, isNight);
    drawTree(ctx, cx + 11, cy + 2, 0.8, false, isNight);
  } else if (prop === 'rock_a') {
    drawCastShadow(ctx, cx, cy + 3, 0.56, 0.44, 3, 1, isNight ? 0.4 : 0.2);
    drawIsoBox(ctx, cx - 5, cy + 3, 0.36, 0.3, 10, '#d6dde6', '#9fb0c2', '#6e7f91');
    drawIsoBox(ctx, cx + 9, cy + 5, 0.22, 0.2, 6, '#e2e8f0', '#94a3b8', '#64748b');
  } else {
    drawCastShadow(ctx, cx, cy + 2, 0.5, 0.4, 2.5, 1, isNight ? 0.4 : 0.2);
    drawIsoBox(ctx, cx + 2, cy + 2, 0.3, 0.34, 13, '#cbd5e1', '#94a3b8', '#64748b');
    drawIsoBox(ctx, cx - 10, cy + 5, 0.2, 0.16, 5, '#e2e8f0', '#a3b3c6', '#6b7b8e');
  }
}

function paintRoad(ctx: CanvasRenderingContext2D, entry: AssetEntry): void {
  const cx = entry.width / entry.supersample / 2;
  const cy = entry.anchorY * (entry.height / entry.supersample);
  const mask = Number(entry.meta?.mask ?? 0);
  const isBridge = Boolean(entry.meta?.isBridge);
  const isNight = entry.meta?.mode === 'night';
  const shape = classifyRoadShape(mask);

  if (isBridge) {
    // Concrete piers down to water
    ctx.fillStyle = isNight ? '#334155' : '#64748b';
    ctx.fillRect(cx - 17, cy + 6, 4.5, 16);
    ctx.fillRect(cx + 12.5, cy + 6, 4.5, 16);
    // Bridge deck thickness
    diamondPath(ctx, cx, cy + 5, HALF_W * 0.98, HALF_H * 0.98);
    ctx.fillStyle = isNight ? '#475569' : '#94a3b8';
    ctx.fill();
  }

  // Stone sidewalk base with curb bevel
  diamondPath(ctx, cx, cy, HALF_W * 0.99, HALF_H * 0.99);
  ctx.fillStyle = isBridge
    ? isNight
      ? '#64748b'
      : '#d1dae3'
    : isNight
    ? '#4b5563'
    : '#dbd7cd';
  ctx.fill();

  const asphalt = isNight ? '#1e293b' : '#455160';
  const centerLine = isNight ? '#fbbf24' : '#f8fafc';

  // Center asphalt hub
  diamondPath(ctx, cx, cy, HALF_W * 0.58, HALF_H * 0.58);
  ctx.fillStyle = asphalt;
  ctx.fill();

  const drawArm = (dx: number, dy: number, showCrosswalk: boolean) => {
    const ex = cx + (dx - dy) * (HALF_W * 0.5);
    const ey = cy + (dx + dy) * (HALF_H * 0.5);
    const px = (dy + dx) * (HALF_W * 0.3);
    const py = (dy - dx) * (HALF_H * 0.3);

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
    ctx.strokeStyle = centerLine;
    ctx.lineWidth = 1.3;
    ctx.setLineDash([3.2, 2.8]);
    ctx.beginPath();
    ctx.moveTo(cx + (dx - dy) * 5, cy + (dx + dy) * 2.5);
    ctx.lineTo(ex, ey);
    ctx.stroke();
    ctx.restore();

    // Zebra crosswalk stripes at T-junctions & crossroads
    if (showCrosswalk) {
      ctx.save();
      ctx.strokeStyle = isNight ? 'rgba(241,245,249,0.65)' : 'rgba(255,255,255,0.85)';
      ctx.lineWidth = 1.4;
      const mx = cx + (dx - dy) * (HALF_W * 0.36);
      const my = cy + (dx + dy) * (HALF_H * 0.36);
      for (const s of [-0.55, -0.18, 0.18, 0.55]) {
        ctx.beginPath();
        ctx.moveTo(mx + px * s - (dx - dy) * 1.8, my + py * s - (dx + dy) * 0.9);
        ctx.lineTo(mx + px * s + (dx - dy) * 1.8, my + py * s + (dx + dy) * 0.9);
        ctx.stroke();
      }
      ctx.restore();
    }
  };

  const hasCross = shape === 'crossroads' || shape === 't_junction';
  if (mask & 1) drawArm(0, -1, hasCross);
  if (mask & 2) drawArm(1, 0, hasCross);
  if (mask & 4) drawArm(0, 1, hasCross);
  if (mask & 8) drawArm(-1, 0, hasCross);

  // Dead-end roundabout cap / isolated plaza
  if (shape === 'isolated' || shape === 'dead_end') {
    diamondPath(ctx, cx, cy, HALF_W * 0.22, HALF_H * 0.22);
    ctx.fillStyle = isNight ? '#334155' : '#cbd5e1';
    ctx.fill();
  }

  // Bridge railings
  if (isBridge) {
    ctx.strokeStyle = isNight ? '#94a3b8' : '#f8fafc';
    ctx.lineWidth = 1.7;
    const isHorizontal = (mask & 2) !== 0 || (mask & 8) !== 0;
    if (isHorizontal) {
      ctx.beginPath();
      ctx.moveTo(cx - HALF_W * 0.5, cy - HALF_H * 0.5 - 4);
      ctx.lineTo(cx + HALF_W * 0.5, cy + HALF_H * 0.5 - 4);
      ctx.moveTo(cx - HALF_W * 0.5, cy + HALF_H * 0.5 + 1);
      ctx.lineTo(cx + HALF_W * 0.5, cy - HALF_H * 0.5 + 1);
      ctx.stroke();
    } else {
      ctx.beginPath();
      ctx.moveTo(cx + HALF_W * 0.5, cy - HALF_H * 0.5 - 4);
      ctx.lineTo(cx - HALF_W * 0.5, cy + HALF_H * 0.5 - 4);
      ctx.stroke();
    }
  }

  // Corner street lamps on intersections, corners & bridges
  if (shape === 'crossroads' || shape === 't_junction' || shape === 'corner' || isBridge) {
    const lamps: Array<[number, number]> = [
      [cx - 17, cy - 1],
      [cx + 17, cy + 1],
    ];
    for (const [lx, ly] of lamps) {
      ctx.strokeStyle = isNight ? '#64748b' : '#475569';
      ctx.lineWidth = 1.3;
      ctx.beginPath();
      ctx.moveTo(lx, ly);
      ctx.lineTo(lx, ly - 10);
      ctx.stroke();
      ctx.fillStyle = isNight ? '#fde047' : '#f1f5f9';
      ctx.beginPath();
      ctx.arc(lx, ly - 10.5, isNight ? 2.2 : 1.5, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

function paintBuilding(ctx: CanvasRenderingContext2D, entry: AssetEntry): void {
  const cx = entry.width / entry.supersample / 2;
  const cy = entry.anchorY * (entry.height / entry.supersample);
  const type = String(entry.meta?.type ?? 'residential') as BuildingType;
  const level = Number(entry.meta?.level ?? 1) as 1 | 2 | 3;
  const variant = Number(entry.meta?.variant ?? 0);
  const isNight = entry.meta?.mode === 'night';

  const winLit = isNight ? '#fde08d' : '#9ad0f0';
  const winDim = isNight ? '#475569' : '#6ea8cf';
  const winFrame = isNight ? 'rgba(15,23,42,0.5)' : 'rgba(255,255,255,0.45)';

  // Ground lot pad
  diamondPath(ctx, cx, cy, HALF_W * 0.96, HALF_H * 0.96);
  if (type === 'park') {
    ctx.fillStyle = isNight ? '#1c4430' : '#64be69';
  } else if (type === 'industrial' || type === 'coal_power') {
    ctx.fillStyle = isNight ? '#313946' : '#bebcb4';
  } else if (type === 'commercial' || type === 'hospital' || type === 'school') {
    ctx.fillStyle = isNight ? '#384152' : '#dedbd2';
  } else {
    ctx.fillStyle = isNight ? '#244030' : '#76bf69';
  }
  ctx.fill();
  ctx.strokeStyle = isNight ? 'rgba(255,255,255,0.06)' : 'rgba(255,255,255,0.35)';
  ctx.lineWidth = 0.7;
  ctx.stroke();

  if (type === 'residential') {
    if (level === 1) {
      drawCastShadow(ctx, cx, cy + 2, 0.72, 0.6, 5, 2, isNight ? 0.42 : 0.2);
      const wallL = isNight ? '#b5a897' : '#f7f1e6';
      const wallR = isNight ? '#8f8373' : '#e0d5c3';
      const roof =
        variant === 0 ? ['#d96b4e', '#b54d33'] : ['#3d7a80', '#2a565b'];
      const box = drawIsoBox(ctx, cx, cy + 1, 0.54, 0.5, 14, wallL, wallL, wallR, 'rgba(0,0,0,0.08)');
      drawPitchedRoof(ctx, box, 14, 9.5, roof[0], roof[1], wallL);
      drawWindows(ctx, box.wx, box.wy, box.sx, box.sy, 13, 2, 1, winLit, winFrame, 4, 4);
      drawWindows(ctx, box.sx, box.sy, box.ex, box.ey, 13, 2, 1, winLit, winFrame, 4, 4);
      // Warm porch door
      ctx.fillStyle = isNight ? '#5c3c28' : '#8d5b3c';
      ctx.fillRect(cx - 10, cy + 1, 4, 6);
      drawTree(ctx, cx - 18, cy + 3, 0.5, false, isNight);
      drawTree(ctx, cx + 17, cy + 2, 0.46, true, isNight);
    } else if (level === 2) {
      drawCastShadow(ctx, cx, cy + 2, 0.8, 0.68, 7, 2.5, isNight ? 0.45 : 0.22);
      const wallL = isNight ? '#a3adb8' : variant === 0 ? '#f8fafc' : '#fef3c7';
      const wallR = isNight ? '#7f8b99' : variant === 0 ? '#cbd5e1' : '#e7d5a8';
      const accent = variant === 0 ? '#d97757' : '#3b82f6';
      const box = drawIsoBox(ctx, cx, cy + 2, 0.64, 0.6, 28, '#e2e8f0', wallL, wallR, 'rgba(0,0,0,0.08)');
      drawIsoBox(ctx, cx, cy - 26, 0.67, 0.63, 3.2, accent, accent, '#334155');
      // Rooftop HVAC unit
      drawIsoBox(ctx, cx - 4, cy - 29, 0.16, 0.14, 4.5, '#cbd5e1', '#94a3b8', '#64748b');
      drawWindows(ctx, box.wx, box.wy, box.sx, box.sy, 26, 3, 2, winLit, winFrame, 5, 4);
      drawWindows(ctx, box.sx, box.sy, box.ex, box.ey, 26, 3, 2, winLit, winFrame, 5, 4);
      drawTree(ctx, cx + 19, cy + 4, 0.48, false, isNight);
    } else {
      drawCastShadow(ctx, cx, cy + 3, 0.84, 0.72, 10, 3, isNight ? 0.48 : 0.24);
      const wallL = isNight ? '#8f9eb3' : variant === 0 ? '#f8fafc' : '#eef2ff';
      const wallR = isNight ? '#69788d' : variant === 0 ? '#d1dbe6' : '#c7d2fe';
      const box = drawIsoBox(ctx, cx, cy + 2, 0.66, 0.64, 52, '#6cb079', wallL, wallR, 'rgba(0,0,0,0.08)');
      drawWindows(ctx, box.wx, box.wy, box.sx, box.sy, 49, 3, 5, winLit, winFrame, 6, 4);
      drawWindows(ctx, box.sx, box.sy, box.ex, box.ey, 49, 3, 5, winLit, winFrame, 6, 4);
      // Penthouse + solar panel
      drawIsoBox(ctx, cx - 3, cy - 50, 0.34, 0.32, 10, '#e2e8f0', '#cbd5e1', '#94a3b8');
      drawIsoBox(ctx, cx + 8, cy - 50, 0.2, 0.16, 2.5, '#0284c7', '#0369a1', '#075985');
      drawTree(ctx, cx + 7, cy - 52, 0.36, false, isNight);
    }
  } else if (type === 'commercial') {
    if (level === 1) {
      drawCastShadow(ctx, cx, cy + 2, 0.74, 0.6, 5, 2, isNight ? 0.42 : 0.2);
      const wallL = isNight ? '#90a6bd' : '#ecf4fb';
      const wallR = isNight ? '#6b839c' : '#c9dceb';
      const awning = variant === 0 ? '#e11d48' : '#2563eb';
      const box = drawIsoBox(ctx, cx, cy + 1, 0.62, 0.58, 17, '#64748b', wallL, wallR);
      drawIsoBox(ctx, cx, cy - 15, 0.66, 0.62, 3.6, awning, awning, '#1e293b');
      drawWindows(ctx, box.wx, box.wy, box.sx, box.sy, 15, 2, 1, isNight ? '#fef08a' : '#7dd3fc', winFrame, 3, 4);
      drawWindows(ctx, box.sx, box.sy, box.ex, box.ey, 15, 2, 1, isNight ? '#fef08a' : '#38bdf8', winFrame, 3, 4);
    } else if (level === 2) {
      drawCastShadow(ctx, cx, cy + 2, 0.82, 0.68, 8, 2.5, isNight ? 0.45 : 0.22);
      const wallL = isNight ? '#6485ab' : '#dbeafe';
      const wallR = isNight ? '#466587' : '#93c5fd';
      const box = drawIsoBox(ctx, cx, cy + 2, 0.68, 0.64, 34, '#475569', wallL, wallR, 'rgba(0,0,0,0.08)');
      drawWindows(ctx, box.wx, box.wy, box.sx, box.sy, 32, 3, 3, winLit, winFrame, 4, 4);
      drawWindows(ctx, box.sx, box.sy, box.ex, box.ey, 32, 3, 3, winLit, winFrame, 4, 4);
      drawIsoBox(ctx, cx - 5, cy - 32, 0.28, 0.22, 7, variant === 0 ? '#38bdf8' : '#f59e0b', '#0284c7', '#0369a1');
    } else {
      drawCastShadow(ctx, cx, cy + 3, 0.88, 0.76, 12, 3.5, isNight ? 0.5 : 0.26);
      const wallL = isNight ? '#3a577a' : variant === 0 ? '#60a5fa' : '#38bdf8';
      const wallR = isNight ? '#243a54' : variant === 0 ? '#2563eb' : '#0284c7';
      const box = drawIsoBox(ctx, cx, cy + 2, 0.68, 0.68, 66, '#cbd5e1', wallL, wallR, 'rgba(255,255,255,0.2)');
      const glass = isNight ? '#fef08a' : '#e0f2fe';
      drawWindows(ctx, box.wx, box.wy, box.sx, box.sy, 63, 4, 7, glass, 'rgba(15,23,42,0.18)', 5, 4);
      drawWindows(ctx, box.sx, box.sy, box.ex, box.ey, 63, 4, 7, glass, 'rgba(15,23,42,0.18)', 5, 4);
      // Setback crown + spire
      drawIsoBox(ctx, cx, cy - 64, 0.44, 0.44, 12, '#e2e8f0', '#3b82f6', '#1d4ed8');
      ctx.strokeStyle = isNight ? '#e2e8f0' : '#475569';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(cx, cy - 76);
      ctx.lineTo(cx, cy - 94);
      ctx.stroke();
    }
  } else if (type === 'industrial') {
    const h = level === 1 ? 16 : level === 2 ? 25 : 34;
    drawCastShadow(ctx, cx, cy + 2, 0.85, 0.7, 7, 2.5, isNight ? 0.45 : 0.24);
    const box = drawIsoBox(
      ctx,
      cx - 2,
      cy + 2,
      0.74,
      0.66,
      h,
      isNight ? '#4a3d33' : '#9c6644',
      isNight ? '#6e655c' : '#d6ccc2',
      isNight ? '#514942' : '#b2a699'
    );
    drawWindows(ctx, box.wx, box.wy, box.sx, box.sy, h, 3, level, isNight ? '#fcd34d' : winDim, undefined, 4, 5);
    // Loading dock door
    ctx.fillStyle = '#334155';
    ctx.fillRect(cx - 14, cy - 2, 7, 7);
    // Smokestack + orange safety band
    drawIsoBox(ctx, cx + 11, cy - 2, 0.14, 0.14, h + 20, '#334155', '#94a3b8', '#64748b');
    drawIsoBox(ctx, cx + 11, cy - (h + 15), 0.148, 0.148, 4.5, '#ea580c', '#ea580c', '#c2410c');
    if (level >= 3) {
      drawIsoBox(ctx, cx - 13, cy - h + 2, 0.18, 0.18, 22, '#cbd5e1', '#e2e8f0', '#94a3b8');
      drawIsoBox(ctx, cx + 1, cy - h + 2, 0.12, 0.12, 18, '#334155', '#94a3b8', '#64748b');
    }
  } else if (type === 'wind_power') {
    drawCastShadow(ctx, cx, cy + 2, 0.45, 0.32, 4, 1.5, isNight ? 0.38 : 0.18);
    drawIsoBox(ctx, cx, cy + 2, 0.36, 0.36, 3.5, '#e2e8f0', '#cbd5e1', '#94a3b8');
    // Sculpted white turbine tower (spinning rotor added as native animated Phaser sprite)
    ctx.beginPath();
    ctx.moveTo(cx - 4.2, cy - 1);
    ctx.lineTo(cx + 4.2, cy - 1);
    ctx.lineTo(cx + 1.8, cy - 48);
    ctx.lineTo(cx - 1.8, cy - 48);
    ctx.closePath();
    const grad = ctx.createLinearGradient(cx - 4, cy, cx + 4, cy);
    grad.addColorStop(0, isNight ? '#cbd5e1' : '#ffffff');
    grad.addColorStop(1, isNight ? '#64748b' : '#cbd5e1');
    ctx.fillStyle = grad;
    ctx.fill();
    // Nacelle housing
    ctx.fillStyle = '#0ea5e9';
    ctx.beginPath();
    ctx.arc(cx, cy - 48, 3.2, 0, Math.PI * 2);
    ctx.fill();
  } else if (type === 'coal_power') {
    drawCastShadow(ctx, cx, cy + 2, 0.88, 0.72, 8, 2.5, isNight ? 0.45 : 0.24);
    drawIsoBox(ctx, cx - 5, cy + 3, 0.72, 0.64, 21, '#475569', '#64748b', '#475569');
    // Cooling tower
    ctx.beginPath();
    ctx.moveTo(cx + 4, cy + 1);
    ctx.quadraticCurveTo(cx + 8, cy - 16, cx + 6, cy - 36);
    ctx.lineTo(cx + 18, cy - 36);
    ctx.quadraticCurveTo(cx + 16, cy - 16, cx + 20, cy + 1);
    ctx.closePath();
    const ctGrad = ctx.createLinearGradient(cx + 4, cy, cx + 20, cy);
    ctGrad.addColorStop(0, isNight ? '#94a3b8' : '#e2e8f0');
    ctGrad.addColorStop(1, isNight ? '#475569' : '#94a3b8');
    ctx.fillStyle = ctGrad;
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(cx + 12, cy - 36, 6, 3, 0, 0, Math.PI * 2);
    ctx.fillStyle = '#334155';
    ctx.fill();
    // Striped stack
    drawIsoBox(ctx, cx - 12, cy - 17, 0.14, 0.14, 30, '#1e293b', '#f8fafc', '#94a3b8');
    drawIsoBox(ctx, cx - 12, cy - 41, 0.148, 0.148, 5, '#dc2626', '#dc2626', '#991b1b');
  } else if (type === 'water_tower') {
    drawCastShadow(ctx, cx, cy + 2, 0.56, 0.42, 6, 2, isNight ? 0.38 : 0.2);
    // Steel cross-braced stilts
    ctx.strokeStyle = isNight ? '#64748b' : '#475569';
    ctx.lineWidth = 2.2;
    const legs = [
      [cx - 10, cy + 3, cx - 7, cy - 22],
      [cx + 10, cy + 3, cx + 7, cy - 22],
      [cx, cy + 7, cx, cy - 20],
    ];
    for (const [x1, y1, x2, y2] of legs) {
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.stroke();
    }
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(cx - 8, cy - 9);
    ctx.lineTo(cx + 8, cy - 9);
    ctx.stroke();
    // Tank body with cylindrical shading
    const tGrad = ctx.createLinearGradient(cx - 13, cy, cx + 13, cy);
    tGrad.addColorStop(0, isNight ? '#0ea5e9' : '#38bdf8');
    tGrad.addColorStop(1, isNight ? '#075985' : '#0284c7');
    ctx.fillStyle = tGrad;
    ctx.fillRect(cx - 13, cy - 37, 26, 16);
    ctx.beginPath();
    ctx.ellipse(cx, cy - 21, 13, 6, 0, 0, Math.PI);
    ctx.fillStyle = isNight ? '#0c4a6e' : '#0369a1';
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(cx, cy - 37, 13, 6, 0, 0, Math.PI * 2);
    ctx.fillStyle = '#7dd3fc';
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(cx - 13, cy - 37);
    ctx.lineTo(cx, cy - 49);
    ctx.lineTo(cx + 13, cy - 37);
    ctx.closePath();
    ctx.fillStyle = isNight ? '#0284c7' : '#38bdf8';
    ctx.fill();
  } else if (type === 'park') {
    // Stone plaza & central fountain
    diamondPath(ctx, cx, cy, HALF_W * 0.48, HALF_H * 0.48);
    ctx.fillStyle = isNight ? '#475569' : '#e8e3d6';
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(cx, cy, 11.5, 5.8, 0, 0, Math.PI * 2);
    ctx.fillStyle = isNight ? '#0369a1' : '#38bdf8';
    ctx.fill();
    ctx.strokeStyle = isNight ? '#94a3b8' : '#f8fafc';
    ctx.lineWidth = 2;
    ctx.stroke();
    // Fountain jet
    ctx.strokeStyle = '#e0f2fe';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(cx, cy - 10);
    ctx.stroke();
    // Shade trees
    drawTree(ctx, cx - 17, cy - 2, 0.72, false, isNight);
    drawTree(ctx, cx + 17, cy - 2, 0.68, true, isNight);
    drawTree(ctx, cx, cy - 11, 0.6, false, isNight);
  } else if (type === 'school') {
    drawCastShadow(ctx, cx, cy + 2, 0.85, 0.7, 7, 2.5, isNight ? 0.45 : 0.22);
    const box = drawIsoBox(ctx, cx, cy + 2, 0.74, 0.62, 19, '#fef3c7', '#fef9e7', '#f0ddaf');
    drawPitchedRoof(ctx, box, 19, 10, '#d97706', '#b45309', '#fef3c7');
    drawWindows(ctx, box.wx, box.wy, box.sx, box.sy, 17, 3, 1, winLit, winFrame, 4, 4);
    drawWindows(ctx, box.sx, box.sy, box.ex, box.ey, 17, 3, 1, winLit, winFrame, 4, 4);
    // Flagpole with red-white Indonesian flag
    ctx.strokeStyle = '#64748b';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(cx + 19, cy + 4);
    ctx.lineTo(cx + 19, cy - 23);
    ctx.stroke();
    ctx.fillStyle = '#dc2626';
    ctx.fillRect(cx + 19, cy - 23, 9.5, 3.4);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(cx + 19, cy - 19.6, 9.5, 3.4);
  } else if (type === 'hospital') {
    drawCastShadow(ctx, cx, cy + 2, 0.88, 0.72, 8, 2.5, isNight ? 0.45 : 0.22);
    const box = drawIsoBox(ctx, cx, cy + 2, 0.76, 0.72, 30, '#f8fafc', '#ffffff', '#e2e8f0');
    drawWindows(ctx, box.wx, box.wy, box.sx, box.sy, 28, 4, 2, isNight ? '#bae6fd' : '#38bdf8', winFrame, 5, 4);
    drawWindows(ctx, box.sx, box.sy, box.ex, box.ey, 28, 4, 2, isNight ? '#bae6fd' : '#0284c7', winFrame, 5, 4);
    // Rooftop Red Cross pad
    ctx.fillStyle = '#dc2626';
    ctx.fillRect(cx - 7.5, cy - 32, 15, 4.4);
    ctx.fillRect(cx - 2.2, cy - 37.3, 4.4, 15);
    // Emergency canopy
    drawIsoBox(ctx, cx + 6, cy + 8, 0.22, 0.14, 5.5, '#ef4444', '#dc2626', '#b91c1c');
  }
}

function paintEffect(ctx: CanvasRenderingContext2D, entry: AssetEntry): void {
  const fx = String(entry.meta?.fx ?? '');
  const w = entry.width / entry.supersample;
  const h = entry.height / entry.supersample;
  const cx = w / 2;
  const cy = h / 2;

  if (fx === 'wind_rotor') {
    ctx.save();
    ctx.translate(cx, cy);
    for (let i = 0; i < 3; i++) {
      ctx.save();
      ctx.rotate((i * Math.PI * 2) / 3);
      ctx.beginPath();
      ctx.moveTo(-1.6, 0);
      ctx.lineTo(0, -23);
      ctx.lineTo(2.7, -2);
      ctx.closePath();
      ctx.fillStyle = '#ffffff';
      ctx.fill();
      ctx.strokeStyle = '#94a3b8';
      ctx.lineWidth = 0.6;
      ctx.stroke();
      ctx.restore();
    }
    ctx.beginPath();
    ctx.arc(0, 0, 3.2, 0, Math.PI * 2);
    ctx.fillStyle = '#0ea5e9';
    ctx.fill();
    ctx.restore();
  } else if (fx === 'light_pool') {
    const grad = ctx.createRadialGradient(cx, cy, 2, cx, cy, cx);
    grad.addColorStop(0, 'rgba(254, 240, 138, 0.52)');
    grad.addColorStop(0.5, 'rgba(251, 191, 36, 0.18)');
    grad.addColorStop(1, 'rgba(251, 191, 36, 0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.ellipse(cx, cy, cx, cy, 0, 0, Math.PI * 2);
    ctx.fill();
  } else if (fx === 'cloud_shadow') {
    const grad = ctx.createRadialGradient(cx, cy, 12, cx, cy, cx * 0.95);
    grad.addColorStop(0, 'rgba(255, 255, 255, 0.22)');
    grad.addColorStop(1, 'rgba(255, 255, 255, 0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.ellipse(cx, cy, cx, cy * 0.82, -0.15, 0, Math.PI * 2);
    ctx.fill();
  } else if (fx === 'headlight_cone') {
    const grad = ctx.createRadialGradient(cx, cy, 1, cx, cy, cx);
    grad.addColorStop(0, 'rgba(254, 240, 138, 0.72)');
    grad.addColorStop(1, 'rgba(254, 240, 138, 0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(cx, cy, cx, 0, Math.PI * 2);
    ctx.fill();
  } else if (fx.startsWith('vehicle_')) {
    const colors: Record<string, string> = {
      vehicle_red: '#e05a47',
      vehicle_blue: '#3b82f6',
      vehicle_amber: '#f59e0b',
      vehicle_emerald: '#10b981',
      vehicle_white: '#f8fafc',
      vehicle_indigo: '#6366f1',
    };
    const body = colors[fx] ?? '#3b82f6';
    ctx.fillStyle = 'rgba(15,23,42,0.32)';
    ctx.beginPath();
    ctx.ellipse(cx, cy + 3, 5.5, 2.8, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = body;
    ctx.fillRect(cx - 4.5, cy - 3.2, 9, 5.4);
    ctx.fillStyle = '#dbeafe';
    ctx.fillRect(cx - 2.8, cy - 5.5, 5.6, 2.8);
  } else if (fx === 'badge_road' || fx === 'badge_power' || fx === 'badge_water') {
    const bg = fx === 'badge_road' ? '#f59e0b' : fx === 'badge_power' ? '#eab308' : '#0284c7';
    const glyph = fx === 'badge_road' ? 'R' : fx === 'badge_power' ? '⚡' : '💧';
    ctx.fillStyle = bg;
    ctx.beginPath();
    ctx.arc(cx, cy, 8.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 1.6;
    ctx.stroke();
    ctx.fillStyle = '#ffffff';
    ctx.font = '700 9.5px "Plus Jakarta Sans", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(glyph, cx, cy + 0.5);
  } else if (fx === 'particle_circle') {
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(cx, cy, 6.5, 0, Math.PI * 2);
    ctx.fill();
  } else if (fx === 'particle_sparkle') {
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.moveTo(cx, cy - 7);
    ctx.lineTo(cx + 2, cy - 2);
    ctx.lineTo(cx + 7, cy);
    ctx.lineTo(cx + 2, cy + 2);
    ctx.lineTo(cx, cy + 7);
    ctx.lineTo(cx - 2, cy + 2);
    ctx.lineTo(cx - 7, cy);
    ctx.lineTo(cx - 2, cy - 2);
    ctx.closePath();
    ctx.fill();
  }
}

/**
 * Master procedural asset painter producing 2x supersampled isometric textures.
 */
export function paintAssetEntry(entry: AssetEntry): HTMLCanvasElement {
  const { canvas, ctx } = makeCanvas(entry.width, entry.height);
  ctx.scale(entry.supersample, entry.supersample);

  if (entry.key === FALLBACK_TEXTURE_KEY) {
    diamondPath(ctx, entry.width / 2, entry.height / 2, 28, 14);
    ctx.fillStyle = '#94a3b8';
    ctx.fill();
    ctx.strokeStyle = '#475569';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    return canvas;
  }

  switch (entry.category) {
    case 'terrain':
      paintTerrain(ctx, entry);
      break;
    case 'nature':
      paintProp(ctx, entry);
      break;
    case 'roads':
      paintRoad(ctx, entry);
      break;
    case 'residential':
    case 'commercial':
    case 'industrial':
    case 'utilities':
    case 'public-services':
      if (entry.meta?.fx) paintEffect(ctx, entry);
      else paintBuilding(ctx, entry);
      break;
    case 'effects':
    case 'lighting':
      paintEffect(ctx, entry);
      break;
  }

  return canvas;
}
