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

// ---------------------------------------------------------------------------
// Shared drawing kit. One sun from the upper left: left faces are lit, right
// faces are shaded with a cool tint, and shadows fall to the right.
// ---------------------------------------------------------------------------

type Ctx = CanvasRenderingContext2D;
type Pt = [number, number];
type Face = 'L' | 'R';

/** Mix two #rrggbb colors; t = 0 returns a, t = 1 returns b. */
function mix(a: string, b: string, t: number): string {
  const pa = Number.parseInt(a.slice(1), 16);
  const pb = Number.parseInt(b.slice(1), 16);
  const ch = (shift: number) =>
    Math.round(((pa >> shift) & 255) * (1 - t) + ((pb >> shift) & 255) * t);
  return `#${((1 << 24) | (ch(16) << 16) | (ch(8) << 8) | ch(0)).toString(16).slice(1)}`;
}

/** Surface color adjusted for day or night. */
const tone = (hex: string, night: boolean) => (night ? mix(hex, '#0f1c3a', 0.56) : hex);

/** Deterministic pseudo random generator so textures are identical on every boot. */
function seeded(seed: number): () => number {
  let s = (seed * 9301 + 49297) % 233280;
  return () => {
    s = (s * 9301 + 49297) % 233280;
    return s / 233280;
  };
}

function poly(ctx: Ctx, pts: Pt[], fill: string | CanvasGradient) {
  ctx.beginPath();
  pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
}

function line(ctx: Ctx, a: Pt, b: Pt, color: string, width: number) {
  ctx.beginPath();
  ctx.moveTo(a[0], a[1]);
  ctx.lineTo(b[0], b[1]);
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.stroke();
}

function oval(ctx: Ctx, x: number, y: number, rx: number, ry: number, fill: string) {
  ctx.beginPath();
  ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
  ctx.fillStyle = fill;
  ctx.fill();
}

interface Iso {
  ctx: Ctx;
  cx: number;
  cy: number;
  night: boolean;
}

/** Tile space (u east, v south, -0.5..0.5) plus height z to screen space. */
function at(k: Iso, u: number, v: number, z = 0): Pt {
  return [k.cx + (u - v) * HALF_W, k.cy + (u + v) * HALF_H - z];
}

/** Volume described by centre (u, v), half extents (a, b), base z and height h. */
interface Vol {
  u: number;
  v: number;
  a: number;
  b: number;
  z: number;
  h: number;
}

const vol = (u: number, v: number, a: number, b: number, h: number, z = 0): Vol => ({
  u,
  v,
  a,
  b,
  z,
  h,
});

function corners(k: Iso, o: Vol, z: number) {
  return {
    n: at(k, o.u - o.a, o.v - o.b, z),
    e: at(k, o.u + o.a, o.v - o.b, z),
    s: at(k, o.u + o.a, o.v + o.b, z),
    w: at(k, o.u - o.a, o.v + o.b, z),
  };
}

/** Soft directional ground shadow, built from stacked translucent hulls. */
function shadow(k: Iso, o: Vol) {
  const reach = Math.min(14, 4 + o.h * 0.22);
  for (let i = 3; i >= 1; i--) {
    const g = i * 0.018;
    const c = corners(k, { ...o, a: o.a + g, b: o.b + g }, 0);
    const off = ([x, y]: Pt): Pt => [x + reach, y + reach * 0.16];
    poly(
      k.ctx,
      [c.w, c.n, off(c.n), off(c.e), off(c.s), c.s],
      `rgba(20, 32, 60, ${k.night ? 0.16 : 0.085})`
    );
  }
}

/** Extruded box with vertical light falloff, contact occlusion and a lit rim. */
function box(k: Iso, o: Vol, wall: string, top?: string) {
  const { ctx, night } = k;
  const lo = corners(k, o, o.z);
  const hi = corners(k, o, o.z + o.h);
  const lit = tone(wall, night);
  const dim = tone(mix(wall, '#3b3f6e', 0.3), night);
  const grad = (col: string) => {
    const g = ctx.createLinearGradient(0, hi.s[1], 0, lo.s[1]);
    g.addColorStop(0, mix(col, '#ffffff', night ? 0.03 : 0.12));
    g.addColorStop(0.72, col);
    g.addColorStop(1, mix(col, '#18213d', 0.22));
    return g;
  };
  poly(ctx, [lo.w, lo.s, hi.s, hi.w], grad(lit));
  poly(ctx, [lo.s, lo.e, hi.e, hi.s], grad(dim));
  poly(ctx, [hi.n, hi.e, hi.s, hi.w], tone(top ?? mix(wall, '#ffffff', 0.25), night));
  line(ctx, hi.w, hi.s, night ? 'rgba(160,190,255,0.22)' : 'rgba(255,255,255,0.75)', 0.6);
  line(ctx, hi.s, hi.e, night ? 'rgba(160,190,255,0.12)' : 'rgba(255,255,255,0.4)', 0.6);
  line(ctx, lo.s, hi.s, 'rgba(255,255,255,0.22)', 0.5);
}

/** Point on a visible wall. t runs left to right across the face, z is height. */
function onFace(k: Iso, o: Vol, face: Face, t: number, z: number): Pt {
  return face === 'L'
    ? at(k, o.u - o.a + 2 * o.a * t, o.v + o.b, o.z + z)
    : at(k, o.u + o.a, o.v + o.b - 2 * o.b * t, o.z + z);
}

function panel(
  k: Iso,
  o: Vol,
  face: Face,
  t0: number,
  t1: number,
  z0: number,
  z1: number,
  color: string
) {
  poly(
    k.ctx,
    [
      onFace(k, o, face, t0, z0),
      onFace(k, o, face, t1, z0),
      onFace(k, o, face, t1, z1),
      onFace(k, o, face, t0, z1),
    ],
    color
  );
}

/** Window grid with recessed frames, sky reflection by day and warm light by night. */
function windows(
  k: Iso,
  o: Vol,
  cols: number,
  rows: number,
  opts: { z0?: number; z1?: number; glass?: string; frame?: string; gapT?: number } = {}
) {
  const z0 = opts.z0 ?? 3;
  const z1 = opts.z1 ?? o.h - 3;
  const rowH = (z1 - z0) / rows;
  const rand = seeded(Math.round(o.h * 7 + cols * 13 + rows));
  const glass = opts.glass ?? '#4f9fd0';
  for (const face of ['L', 'R'] as Face[]) {
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const gap = opts.gapT ?? 0.18;
        const t0 = (c + gap) / cols;
        const t1 = (c + 1 - gap) / cols;
        const a = z0 + rowH * (r + 0.2);
        const b = z0 + rowH * (r + 0.82);
        const on = k.night && rand() > 0.32;
        const base = face === 'L' ? glass : mix(glass, '#1f2a55', 0.28);
        panel(k, o, face, t0, t1, a - 0.5, b + 0.5, tone(opts.frame ?? '#f4f6fb', k.night));
        panel(k, o, face, t0 + 0.015, t1 - 0.015, a, b, on ? '#ffd978' : tone(base, k.night));
        if (!k.night) {
          panel(k, o, face, t0 + 0.015, t1 - 0.015, a + (b - a) * 0.55, b, 'rgba(255,255,255,0.3)');
        }
      }
    }
  }
}

/** Limasan (hip) roof with roof-tile courses, a familiar Nusantara silhouette. */
function hipRoof(k: Iso, o: Vol, peak: number, color: string, eave = 0.07) {
  const { ctx, night } = k;
  const z = o.z + o.h;
  const c = corners(k, { ...o, a: o.a + eave, b: o.b + eave }, z - 1);
  const alongU = o.a >= o.b;
  const ridge = Math.abs(o.a - o.b) * 0.8 + Math.min(o.a, o.b) * 0.25;
  const r1 = alongU ? at(k, o.u - ridge, o.v, z + peak) : at(k, o.u, o.v - ridge, z + peak);
  const r2 = alongU ? at(k, o.u + ridge, o.v, z + peak) : at(k, o.u, o.v + ridge, z + peak);
  const west = alongU ? r1 : r2;
  const east = alongU ? r2 : r1;
  const front = tone(mix(color, '#ffd9a0', 0.14), night);
  const side = tone(mix(color, '#2b2350', 0.3), night);
  const back = tone(mix(color, '#2b2350', 0.1), night);

  poly(ctx, [c.n, c.e, east, r1], back);
  poly(ctx, [c.n, c.w, west, r1], back);
  const south: Pt[] = alongU ? [c.w, c.s, r2, r1] : [c.w, c.s, r2];
  const eastFace: Pt[] = alongU ? [c.s, c.e, r2] : [c.s, c.e, r1, r2];
  poly(ctx, south, front);
  poly(ctx, eastFace, side);

  const lerp = (p: Pt, q: Pt, t: number): Pt => [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t];
  for (const t of [0.25, 0.5, 0.75]) {
    line(ctx, lerp(c.w, alongU ? r1 : r2, t), lerp(c.s, r2, t), 'rgba(50,20,30,0.24)', 0.6);
    line(ctx, lerp(c.s, r2, t), lerp(c.e, alongU ? r2 : r1, t), 'rgba(50,20,30,0.2)', 0.6);
  }
  const rim = night ? 'rgba(170,190,255,0.25)' : 'rgba(255,240,215,0.85)';
  line(ctx, r1, r2, rim, 1.1);
  line(ctx, r2, c.s, rim, 0.6);
  line(ctx, c.w, c.s, tone(mix(color, '#000000', 0.35), night), 0.9);
  line(ctx, c.s, c.e, tone(mix(color, '#000000', 0.45), night), 0.9);
}

/** Flat roof with a raised parapet. */
function flatRoof(k: Iso, o: Vol, trim: string, deck: string) {
  const z = o.z + o.h;
  box(k, vol(o.u, o.v, o.a + 0.025, o.b + 0.025, 2.6, z), trim);
  const c = corners(k, vol(o.u, o.v, o.a - 0.035, o.b - 0.035, 0), z + 2.6);
  poly(k.ctx, [c.n, c.e, c.s, c.w], tone(deck, k.night));
  line(k.ctx, c.w, c.n, 'rgba(15,23,42,0.28)', 0.8);
  line(k.ctx, c.n, c.e, 'rgba(15,23,42,0.28)', 0.8);
}

/** Striped shop awning over one wall. */
function awning(k: Iso, o: Vol, face: Face, z: number, color: string) {
  const out = 0.09;
  const lip = (t: number): Pt => {
    const [x, y] = onFace(k, o, face, t, z - 3.4);
    return [x + (face === 'L' ? -1 : 1) * out * HALF_W, y + out * HALF_H];
  };
  for (let i = 0; i < 6; i++) {
    const a = i / 6;
    const b = (i + 1) / 6;
    const col = i % 2 ? '#fff6e8' : color;
    poly(k.ctx, [onFace(k, o, face, a, z), onFace(k, o, face, b, z), lip(b), lip(a)], tone(col, k.night));
    const [x0, y0] = lip(a);
    const [x1, y1] = lip(b);
    poly(k.ctx, [[x0, y0], [x1, y1], [x1, y1 + 1.6], [x0, y0 + 1.6]], tone(mix(col, '#2b2350', 0.22), k.night));
  }
}

function cylinder(k: Iso, x: number, y: number, r0: number, r1: number, h: number, color: string) {
  const { ctx, night } = k;
  const g = ctx.createLinearGradient(x - r0, 0, x + r0, 0);
  g.addColorStop(0, tone(mix(color, '#ffffff', 0.15), night));
  g.addColorStop(0.35, tone(mix(color, '#ffffff', 0.35), night));
  g.addColorStop(1, tone(mix(color, '#2b2350', 0.4), night));
  ctx.beginPath();
  ctx.moveTo(x - r0, y);
  ctx.quadraticCurveTo(x - r1 * 0.85, y - h * 0.5, x - r1, y - h);
  ctx.lineTo(x + r1, y - h);
  ctx.quadraticCurveTo(x + r1 * 0.85, y - h * 0.5, x + r0, y);
  ctx.ellipse(x, y, r0, r0 * 0.45, 0, 0, Math.PI);
  ctx.closePath();
  ctx.fillStyle = g;
  ctx.fill();
  oval(ctx, x, y - h, r1, r1 * 0.45, tone(mix(color, '#2b2350', 0.15), night));
}

type TreeKind = 'round' | 'pine' | 'palm' | 'frangipani';

function tree(k: Iso, x: number, y: number, s: number, kind: TreeKind) {
  const { ctx, night } = k;
  oval(ctx, x + 4 * s, y + 0.8, 8 * s, 3.4 * s, `rgba(20,32,60,${night ? 0.34 : 0.2})`);
  const t = (c: string) => tone(c, night);

  if (kind === 'palm') {
    const tipX = x + 2.5 * s;
    const tipY = y - 22 * s;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.quadraticCurveTo(x - 1.5 * s, y - 12 * s, tipX, tipY);
    ctx.strokeStyle = t('#9a6b43');
    ctx.lineWidth = 2.2 * s;
    ctx.lineCap = 'round';
    ctx.stroke();
    const fronds: Array<[number, number, string]> = [
      [-11, -1, '#2f8a4b'],
      [10, -2, '#27774a'],
      [-7, 6, '#43a653'],
      [8, 6, '#2f8a4b'],
      [-3, -7, '#58b957'],
      [5, -6, '#43a653'],
    ];
    for (const [dx, dy, col] of fronds) {
      const ex = tipX + dx * s;
      const ey = tipY + dy * s;
      ctx.beginPath();
      ctx.moveTo(tipX, tipY);
      ctx.quadraticCurveTo(tipX + dx * s * 0.5, tipY + (dy - 7) * s, ex, ey);
      ctx.quadraticCurveTo(tipX + dx * s * 0.45, tipY + (dy - 2) * s, tipX, tipY + 1.5 * s);
      ctx.fillStyle = t(col);
      ctx.fill();
    }
    oval(ctx, tipX, tipY + 1.5 * s, 1.9 * s, 1.7 * s, t('#b98a3e'));
    return;
  }

  ctx.fillStyle = t('#7a5238');
  ctx.fillRect(x - 1.1 * s, y - 7 * s, 2.2 * s, 7.4 * s);

  if (kind === 'pine') {
    for (const [oy, w, h, col] of [
      [4, 7.6, 10, '#246a4c'],
      [9, 6.2, 9, '#2f8258'],
      [14, 4.6, 8, '#3f9c62'],
    ] as const) {
      poly(ctx, [[x, y - (oy + h) * s], [x, y - (oy - 1.6) * s], [x - w * s, y - oy * s]], t(mix(col, '#d8f070', 0.16)));
      poly(ctx, [[x, y - (oy + h) * s], [x + w * s, y - oy * s], [x, y - (oy - 1.6) * s]], t(col));
    }
    return;
  }

  const [deep, mid, light] =
    kind === 'frangipani' ? ['#2c7348', '#3f9452', '#6cbb5c'] : ['#2a7044', '#3f9a50', '#7cc75a'];
  const blob = (dx: number, dy: number, r: number, col: string) =>
    oval(ctx, x + dx * s, y + dy * s, r * s, r * 0.94 * s, t(col));
  blob(0, -10.5, 7.2, deep);
  blob(4, -11.5, 4.8, deep);
  blob(-1.4, -12.4, 6.2, mid);
  blob(-4, -10.6, 3.8, mid);
  blob(-2.6, -14.4, 3.9, light);
  blob(1.8, -15, 2.4, light);
  if (kind === 'frangipani') {
    for (const [dx, dy] of [[-4, -13], [2, -15.5], [3.5, -9], [-1, -8.5], [-6, -9.5]] as const) {
      blob(dx, dy, 1.1, '#fff7e0');
      blob(dx, dy, 0.45, '#ffc53d');
    }
  }
}

function paintTerrain(ctx: CanvasRenderingContext2D, entry: AssetEntry): void {
  const cx = entry.width / entry.supersample / 2;
  const cy = entry.anchorY * (entry.height / entry.supersample);
  const terrain = String(entry.meta?.terrain ?? 'grass');
  const variant = Number(entry.meta?.variant ?? 0);
  const frame = Number(entry.meta?.frame ?? 0);
  const night = entry.meta?.mode === 'night';
  const t = (c: string) => tone(c, night);

  // Front cliff faces (only visible on the diorama edge and shorelines)
  const layers: Array<[number, number, string]> =
    terrain === 'water'
      ? [
          [0, 7, '#2b93ad'],
          [7, 14, '#1c6f93'],
        ]
      : [
          [0, 3.5, '#5f9c45'],
          [3.5, 12, '#b57a4c'],
          [12, 19, '#95603f'],
          [19, 26, '#6d5a56'],
        ];
  for (const [y0, y1, col] of layers) {
    poly(ctx, [[cx - HALF_W, cy + y0], [cx, cy + HALF_H + y0], [cx, cy + HALF_H + y1], [cx - HALF_W, cy + y1]], t(col));
    poly(ctx, [[cx, cy + HALF_H + y0], [cx + HALF_W, cy + y0], [cx + HALF_W, cy + y1], [cx, cy + HALF_H + y1]], t(mix(col, '#2b2350', 0.28)));
  }

  // Flat base colours keep neighbouring tiles seamless (no checkerboard grid)
  const base =
    terrain === 'water'
      ? '#3fb0c9'
      : terrain === 'sand'
      ? '#f2dca6'
      : ['#85c35a', '#83c158', '#87c55b', '#82bf58'][variant % 4];
  diamondPath(ctx, cx, cy, HALF_W + 0.6, HALF_H + 0.6);
  ctx.fillStyle = t(base);
  ctx.fill();

  ctx.save();
  ctx.clip();
  const rand = seeded(variant * 31 + terrain.length * 7 + 3);
  const spot = (): Pt => {
    const u = rand() * 0.8 - 0.4;
    const v = rand() * 0.8 - 0.4;
    return [cx + (u - v) * HALF_W, cy + (u + v) * HALF_H];
  };

  if (terrain === 'water') {
    for (let i = 0; i < 4; i++) {
      const [x, y] = spot();
      const dx = ((frame + i) % 3) * 3 - 3;
      line(ctx, [x + dx - 4, y], [x + dx + 4, y], night ? 'rgba(180,225,255,0.14)' : 'rgba(225,252,255,0.55)', 1);
      line(ctx, [x + dx - 2, y + 2], [x + dx + 6, y + 2], 'rgba(10,70,110,0.16)', 1);
    }
  } else if (terrain === 'sand') {
    for (let i = 0; i < 14; i++) {
      const [x, y] = spot();
      oval(ctx, x, y, 0.9, 0.6, t(i % 2 ? '#dcc084' : '#fff0c8'));
    }
  } else {
    for (let i = 0; i < 9; i++) {
      const [x, y] = spot();
      line(ctx, [x - 1.2, y - 1.6], [x, y], t('#6dab48'), 0.8);
      line(ctx, [x, y], [x + 1.2, y - 2], t('#a5d970'), 0.8);
    }
    if (variant === 2) {
      for (const col of ['#fff6c2', '#ffffff', '#ffb4c8']) {
        const [x, y] = spot();
        oval(ctx, x, y - 1, 1.1, 0.9, t(col));
      }
    }
  }
  ctx.restore();
}

function paintProp(ctx: CanvasRenderingContext2D, entry: AssetEntry): void {
  const cx = entry.width / entry.supersample / 2;
  const cy = entry.anchorY * (entry.height / entry.supersample);
  const prop = String(entry.meta?.prop ?? 'forest_a');
  const k: Iso = { ctx, cx, cy, night: entry.meta?.mode === 'night' };

  if (prop === 'forest_a') {
    tree(k, cx - 2, cy - 9, 0.95, 'pine');
    tree(k, cx + 11, cy - 3, 0.72, 'round');
    tree(k, cx - 15, cy, 0.86, 'round');
    tree(k, cx + 17, cy + 3, 0.62, 'pine');
    tree(k, cx, cy + 7, 0.8, 'round');
  } else if (prop === 'forest_b') {
    tree(k, cx + 4, cy - 9, 0.9, 'round');
    tree(k, cx - 11, cy - 2, 0.95, 'palm');
    tree(k, cx + 14, cy + 1, 0.78, 'pine');
    tree(k, cx - 1, cy + 6, 0.7, 'round');
  } else {
    const big = prop === 'rock_a';
    const rock = (x: number, y: number, w: number, h: number) => {
      oval(ctx, x + 4, y + 1, w * 1.15, w * 0.42, 'rgba(20,32,60,0.2)');
      poly(ctx, [[x - w, y], [x - w * 0.6, y - h * 0.8], [x + w * 0.1, y - h], [x, y + w * 0.4]], tone('#c6cbd4', k.night));
      poly(ctx, [[x, y + w * 0.4], [x + w * 0.1, y - h], [x + w * 0.75, y - h * 0.65], [x + w, y]], tone('#8b91a5', k.night));
      line(ctx, [x - w * 0.6, y - h * 0.8], [x + w * 0.1, y - h], 'rgba(255,255,255,0.45)', 0.8);
    };
    rock(cx - 6, cy + 1, big ? 12 : 9, big ? 14 : 10);
    rock(cx + 10, cy + 5, big ? 7 : 8, big ? 8 : 12);
  }
}

function paintRoad(ctx: CanvasRenderingContext2D, entry: AssetEntry): void {
  const cx = entry.width / entry.supersample / 2;
  const cy = entry.anchorY * (entry.height / entry.supersample);
  const mask = Number(entry.meta?.mask ?? 0);
  const isBridge = Boolean(entry.meta?.isBridge);
  const night = entry.meta?.mode === 'night';
  const shape = classifyRoadShape(mask);
  const k: Iso = { ctx, cx, cy, night };
  const t = (c: string) => tone(c, night);

  if (isBridge) {
    for (const x of [cx - 17, cx + 12.5]) {
      ctx.fillStyle = t('#8d93a6');
      ctx.fillRect(x, cy + 6, 4.5, 16);
      ctx.fillStyle = t('#646a80');
      ctx.fillRect(x + 2.8, cy + 6, 1.7, 16);
    }
    diamondPath(ctx, cx, cy + 4, HALF_W, HALF_H);
    ctx.fillStyle = t('#7d8397');
    ctx.fill();
  }

  diamondPath(ctx, cx, cy, HALF_W + 0.4, HALF_H + 0.4);
  ctx.fillStyle = t(isBridge ? '#dfe3ea' : '#e2d9c6');
  ctx.fill();

  const W = 0.3; // half width of the carriageway in tile units
  const quad = (u0: number, v0: number, u1: number, v1: number, col: string) =>
    poly(ctx, [at(k, u0, v0), at(k, u1, v0), at(k, u1, v1), at(k, u0, v1)], col);
  const asphalt = t('#575d6e');
  const arms: Array<[number, number, number]> = [
    [1, 0, -1],
    [2, 1, 0],
    [4, 0, 1],
    [8, -1, 0],
  ];
  quad(-W, -W, W, W, asphalt);
  for (const [bit, du, dv] of arms) {
    if (!(mask & bit)) continue;
    quad(
      du > 0 ? W - 0.01 : du < 0 ? -0.5 : -W,
      dv > 0 ? W - 0.01 : dv < 0 ? -0.5 : -W,
      du > 0 ? 0.5 : du < 0 ? -W + 0.01 : W,
      dv > 0 ? 0.5 : dv < 0 ? -W + 0.01 : W,
      asphalt
    );
  }

  const junction = shape === 'crossroads' || shape === 't_junction';
  for (const [bit, du, dv] of arms) {
    if (!(mask & bit)) continue;
    // Kerb-side edge lines
    for (const side of [-W + 0.035, W - 0.035]) {
      const p = du ? at(k, du * W, side) : at(k, side, dv * W);
      const q = du ? at(k, du * 0.5, side) : at(k, side, dv * 0.5);
      line(ctx, p, q, 'rgba(255,255,255,0.28)', 0.6);
    }
    ctx.save();
    ctx.setLineDash([3, 3]);
    line(ctx, at(k, du * (junction ? 0.44 : 0.02), dv * (junction ? 0.44 : 0.02)), at(k, du * 0.5, dv * 0.5), t('#ffd45c'), 1);
    ctx.restore();
    if (junction) {
      for (const s of [-0.21, -0.07, 0.07, 0.21]) {
        line(
          ctx,
          du ? at(k, du * 0.33, s) : at(k, s, dv * 0.33),
          du ? at(k, du * 0.43, s) : at(k, s, dv * 0.43),
          night ? 'rgba(226,232,240,0.55)' : 'rgba(255,255,255,0.92)',
          1.7
        );
      }
    }
  }

  if (shape === 'isolated' || shape === 'dead_end') {
    oval(ctx, cx, cy, 7, 3.5, t('#e2d9c6'));
    oval(ctx, cx, cy - 1, 4.5, 2.2, t('#6fb04d'));
  }

  if (isBridge) {
    const alongU = (mask & 2) !== 0 || (mask & 8) !== 0;
    for (const side of [-0.42, 0.42]) {
      const p = alongU ? at(k, -0.5, side, 5) : at(k, side, -0.5, 5);
      const q = alongU ? at(k, 0.5, side, 5) : at(k, side, 0.5, 5);
      line(ctx, p, q, t('#f4f6fb'), 1.6);
      for (let i = 0; i <= 4; i++) {
        const x = p[0] + ((q[0] - p[0]) * i) / 4;
        const y = p[1] + ((q[1] - p[1]) * i) / 4;
        line(ctx, [x, y], [x, y + 5], t('#c3c9d6'), 1);
      }
    }
  }

  if (shape === 'crossroads' || shape === 't_junction' || shape === 'corner' || isBridge) {
    for (const [x, y] of [
      [cx - 19, cy - 1],
      [cx + 19, cy + 1],
    ]) {
      line(ctx, [x, y], [x, y - 12], t('#4a5068'), 1.2);
      if (night) oval(ctx, x, y - 12.5, 4.5, 4.5, 'rgba(255,217,120,0.3)');
      oval(ctx, x, y - 12.5, 1.9, 1.9, night ? '#ffe18a' : '#fdfcf5');
    }
  }
}

function paintBuilding(ctx: CanvasRenderingContext2D, entry: AssetEntry): void {
  const cx = entry.width / entry.supersample / 2;
  const cy = entry.anchorY * (entry.height / entry.supersample);
  const type = String(entry.meta?.type ?? 'residential') as BuildingType;
  const level = Number(entry.meta?.level ?? 1) as 1 | 2 | 3;
  const variant = Number(entry.meta?.variant ?? 0);
  const night = entry.meta?.mode === 'night';
  const k: Iso = { ctx, cx, cy, night };
  const t = (c: string) => tone(c, night);
  const pick = <T,>(list: T[]): T => list[variant % list.length];
  const flat = (u0: number, v0: number, u1: number, v1: number, col: string) =>
    poly(ctx, [at(k, u0, v0), at(k, u1, v0), at(k, u1, v1), at(k, u0, v1)], t(col));
  const tr = (u: number, v: number, s: number, kind: TreeKind) => {
    const [x, y] = at(k, u, v);
    tree(k, x, y, s, kind);
  };

  // Ground lot
  const paved = ['commercial', 'industrial', 'coal_power', 'hospital', 'school', 'water_tower'].includes(type);
  diamondPath(ctx, cx, cy, HALF_W + 0.4, HALF_H + 0.4);
  ctx.fillStyle = t(paved ? '#ded6c4' : '#8cc75c');
  ctx.fill();
  diamondPath(ctx, cx, cy, HALF_W * 0.9, HALF_H * 0.9);
  ctx.fillStyle = t(paved ? '#e9e2d2' : '#97d066');
  ctx.fill();

  if (type === 'residential') {
    if (level === 1) {
      const wall = pick(['#fff1d8', '#e4f3ee']);
      const roof = pick(['#d8603f', '#2f7f8c']);
      const house = vol(-0.04, -0.06, 0.29, 0.23, 14);
      tr(0.3, -0.34, 0.66, 'palm');
      flat(-0.16, 0.16, -0.02, 0.5, '#e6d6b4'); // garden path
      shadow(k, house);
      box(k, house, wall);
      panel(k, house, 'L', 0.38, 0.56, 0, 9, t('#8a5236'));
      panel(k, house, 'L', 0.08, 0.3, 4, 9.5, night ? '#ffd978' : '#5b9fc4');
      panel(k, house, 'L', 0.66, 0.9, 4, 9.5, night ? '#ffd978' : '#5b9fc4');
      panel(k, house, 'R', 0.18, 0.42, 4, 9.5, night ? '#ffd978' : '#3f7fa8');
      panel(k, house, 'R', 0.6, 0.84, 4, 9.5, night ? '#ffd978' : '#3f7fa8');
      hipRoof(k, house, 11, roof);
      // Teras (front porch)
      box(k, vol(-0.09, 0.23, 0.14, 0.06, 1.6), '#cbb694');
      tr(-0.38, 0.14, 0.52, 'frangipani');
      tr(0.28, 0.28, 0.42, 'round');
    } else if (level === 2) {
      const wall = pick(['#ffe3c2', '#f3f0ff']);
      const roof = pick(['#c94f3b', '#42649c']);
      const house = vol(-0.02, -0.04, 0.33, 0.28, 29);
      shadow(k, house);
      box(k, house, wall);
      windows(k, house, 3, 2, { z0: 4, z1: 28 });
      panel(k, house, 'L', 0, 1, 14.5, 16.5, t('#fffaf0'));
      panel(k, house, 'R', 0, 1, 14.5, 16.5, t('#d8d2e0'));
      panel(k, house, 'L', 0.4, 0.6, 0, 9, t('#8a5236'));
      hipRoof(k, house, 13, roof);
      tr(-0.37, 0.28, 0.55, 'round');
      tr(0.36, 0.22, 0.6, 'palm');
    } else {
      const wall = pick(['#fbf7f0', '#fde9e0']);
      const accent = pick(['#e0764f', '#3f8f8a']);
      const tower = vol(-0.03, -0.03, 0.32, 0.3, 54);
      shadow(k, tower);
      box(k, tower, wall);
      windows(k, tower, 3, 5, { z0: 7, z1: 53 });
      for (let i = 1; i <= 5; i++) {
        const z = 7 + (i - 1) * 9.2;
        panel(k, tower, 'L', 0.03, 0.97, z, z + 1.8, t(accent));
        panel(k, tower, 'R', 0.03, 0.97, z, z + 1.8, t(mix(accent, '#2b2350', 0.25)));
      }
      panel(k, tower, 'L', 0.38, 0.62, 0, 7, t('#3d4a6b'));
      flatRoof(k, tower, accent, '#d9d3c6');
      const lift = vol(-0.13, -0.11, 0.13, 0.12, 9, 56.6);
      box(k, lift, wall);
      // Rooftop garden
      for (const [u, v] of [[0.13, -0.12], [0.14, 0.11], [-0.1, 0.14]] as const) {
        const [x, y] = at(k, u, v, 56.6);
        tree(k, x, y, 0.38, 'round');
      }
      tr(-0.38, 0.3, 0.55, 'frangipani');
      tr(0.37, 0.26, 0.55, 'palm');
    }
  } else if (type === 'commercial') {
    if (level === 1) {
      // Ruko: ground floor shop with a striped awning
      const wall = pick(['#ffd9a8', '#c9ecf2']);
      const color = pick(['#e0435c', '#2f74d0']);
      const shop = vol(-0.04, -0.05, 0.32, 0.27, 24);
      shadow(k, shop);
      box(k, shop, wall);
      for (const face of ['L', 'R'] as Face[]) {
        panel(k, shop, face, 0.1, 0.9, 0, 9, night ? '#ffd978' : '#4b8fb8');
        panel(k, shop, face, 0.49, 0.51, 0, 9, t('#f4f6fb'));
        panel(k, shop, face, 0.12, 0.42, 15, 21, night ? '#ffd978' : '#5b9fc4');
        panel(k, shop, face, 0.58, 0.88, 15, 21, night ? '#ffd978' : '#5b9fc4');
      }
      awning(k, shop, 'L', 13, color);
      awning(k, shop, 'R', 13, color);
      flatRoof(k, shop, color, '#cfc8ba');
      box(k, vol(-0.1, -0.1, 0.08, 0.08, 5, 26.6), '#d6dbe6');
      tr(0.36, 0.3, 0.45, 'round');
    } else if (level === 2) {
      const wall = pick(['#f4e6d4', '#dbe9ff']);
      const color = pick(['#e58a2b', '#4a67c9']);
      const office = vol(-0.02, -0.03, 0.34, 0.31, 40);
      shadow(k, office);
      box(k, office, wall);
      windows(k, office, 4, 3, { z0: 11, z1: 38, gapT: 0.1 });
      for (const face of ['L', 'R'] as Face[]) {
        panel(k, office, face, 0.06, 0.94, 0, 8, night ? '#ffd978' : '#3f7fa8');
      }
      awning(k, office, 'L', 11, color);
      flatRoof(k, office, color, '#cfc8ba');
      box(k, vol(-0.1, -0.09, 0.13, 0.12, 8, 42.6), '#e8ecf4');
      box(k, vol(0.12, 0.08, 0.09, 0.09, 4, 42.6), '#aab3c5');
      tr(-0.38, 0.31, 0.45, 'round');
    } else {
      const glass = pick(['#3c8fe0', '#1ea6a0']);
      const trim = pick(['#dfe9fb', '#f6e2a8']);
      const podium = vol(0, 0, 0.38, 0.36, 12);
      const shaft = vol(-0.03, -0.03, 0.27, 0.27, 56, 12);
      shadow(k, vol(0, 0, 0.36, 0.34, 70));
      box(k, podium, '#eef1f7');
      windows(k, podium, 4, 1, { z0: 1, z1: 11, gapT: 0.08 });
      box(k, shaft, glass, trim);
      // Curtain wall: mullions, floor plates and a diagonal sky reflection
      for (const face of ['L', 'R'] as Face[]) {
        for (let z = 6; z < 55; z += 6) {
          panel(k, shaft, face, 0, 1, z, z + 0.8, 'rgba(255,255,255,0.45)');
          if (night) {
            for (let c = 0; c < 4; c++) {
              if ((c * 5 + z + variant) % 7 < 4) {
                panel(k, shaft, face, c / 4 + 0.04, (c + 1) / 4 - 0.04, z + 1.5, z + 5, '#ffd978');
              }
            }
          }
        }
        for (const u of [0.25, 0.5, 0.75]) {
          panel(k, shaft, face, u - 0.008, u + 0.008, 0, 56, 'rgba(255,255,255,0.35)');
        }
      }
      if (!night) {
        poly(
          ctx,
          [onFace(k, shaft, 'L', 0.1, 8), onFace(k, shaft, 'L', 0.4, 8), onFace(k, shaft, 'L', 0.9, 50), onFace(k, shaft, 'L', 0.6, 50)],
          'rgba(255,255,255,0.22)'
        );
      }
      box(k, vol(-0.03, -0.03, 0.29, 0.29, 3, 68), trim);
      box(k, vol(-0.03, -0.03, 0.17, 0.17, 9, 71), glass, trim);
      line(ctx, at(k, -0.03, -0.03, 80), at(k, -0.03, -0.03, 94), t('#5a6076'), 1.4);
      oval(ctx, ...at(k, -0.03, -0.03, 94), 1.5, 1.5, '#ff5a5a');
      tr(-0.4, 0.34, 0.45, 'round');
      tr(0.39, 0.3, 0.45, 'round');
    }
  } else if (type === 'industrial') {
    const h = level === 1 ? 15 : level === 2 ? 21 : 27;
    const hall = vol(-0.08, 0.02, 0.33, 0.34, h);
    shadow(k, hall);
    box(k, hall, '#e3d6c4', '#b8704a');
    windows(k, hall, 3, 1, { z0: h - 10, z1: h - 2, gapT: 0.14 });
    panel(k, hall, 'L', 0.12, 0.46, 0, 9, t('#4a5068'));
    for (let z = 2; z < 9; z += 2) panel(k, hall, 'L', 0.12, 0.46, z, z + 0.6, t('#7d8397'));
    panel(k, hall, 'L', 0, 1, h - 1.6, h, t('#c4553a'));
    // Sawtooth roof
    for (let i = 0; i < 3; i++) {
      const u = -0.3 + i * 0.22;
      const p = (du: number, v: number, z: number) => at(k, u + du, v, h + z);
      poly(ctx, [p(-0.11, -0.3, 0), p(-0.11, 0.34, 0), p(0.11, 0.34, 8), p(0.11, -0.3, 8)], t('#c96f4a'));
      poly(ctx, [p(0.11, -0.3, 8), p(0.11, 0.34, 8), p(0.11, 0.34, 0), p(0.11, -0.3, 0)], t('#6f9fc0'));
      poly(ctx, [p(-0.11, 0.34, 0), p(0.11, 0.34, 8), p(0.11, 0.34, 0)], t('#d8c8b2'));
    }
    const stack = (u: number, v: number, sh: number) => {
      const [x, y] = at(k, u, v);
      cylinder(k, x, y, 4, 3.3, sh, '#d9dde6');
      cylinder(k, x, y - sh + 6, 3.6, 3.5, 4, '#e0633a');
      for (let i = 0; i < 3; i++) {
        oval(ctx, x + i * 3.5, y - sh - 6 - i * 4.5, 3.4 + i * 1.1, 2.8 + i * 0.8, `rgba(245,247,252,${0.7 - i * 0.18})`);
      }
    };
    stack(0.33, -0.2, h + 20);
    if (level >= 2) stack(0.33, 0.08, h + 11);
    if (level >= 3) {
      const [x, y] = at(k, 0.34, 0.33);
      cylinder(k, x, y, 7, 7, 15, '#9fb6c9');
    }
  } else if (type === 'wind_power') {
    const [x, y] = at(k, 0, 0);
    oval(ctx, x + 9, y + 3, 13, 3.6, 'rgba(20,32,60,0.18)');
    cylinder(k, x, y + 2, 9, 9, 3.5, '#d6dbe6');
    cylinder(k, x, y - 1, 3.8, 1.8, 47, '#f4f6fb'); // rotor sprite sits at the hub
    oval(ctx, x, y - 48, 3.4, 3.4, t('#e0435c'));
    tr(-0.34, 0.26, 0.45, 'round');
  } else if (type === 'coal_power') {
    const hall = vol(-0.14, 0.04, 0.26, 0.32, 20);
    shadow(k, hall);
    box(k, hall, '#8f97ab', '#5d6478');
    windows(k, hall, 3, 1, { z0: 7, z1: 16 });
    panel(k, hall, 'L', 0, 1, 1, 4, t('#e9a23b'));
    const [sx, sy] = at(k, -0.28, -0.22, 20);
    cylinder(k, sx, sy, 3.6, 3, 30, '#f4f6fb');
    cylinder(k, sx, sy - 22, 3.3, 3.2, 4, '#d8413f');
    const [x, y] = at(k, 0.26, 0.04);
    cylinder(k, x, y, 11, 7.5, 34, '#d9d5cc');
    oval(ctx, x, y - 34, 5.8, 2.6, t('#4a5068'));
    for (let i = 0; i < 4; i++) {
      oval(ctx, x + i * 2.6, y - 41 - i * 6, 5 + i * 1.3, 4 + i, `rgba(245,247,252,${0.82 - i * 0.17})`);
    }
  } else if (type === 'water_tower') {
    const [x, y] = at(k, 0, 0);
    oval(ctx, x + 10, y + 3, 16, 6, 'rgba(20,32,60,0.2)');
    for (const [dx, dy] of [[-10, 1], [10, 1], [0, 6]] as const) {
      line(ctx, [x + dx, y + dy], [x + dx * 0.65, y - 24], t('#5a6076'), 2);
    }
    line(ctx, [x - 9, y - 4], [x + 8, y - 16], t('#7d8397'), 1);
    line(ctx, [x + 9, y - 4], [x - 8, y - 16], t('#7d8397'), 1);
    cylinder(k, x, y - 23, 14, 14, 19, '#34a5dc');
    ctx.fillStyle = t('#f4f6fb');
    ctx.fillRect(x - 14, y - 34, 28, 2.4);
    poly(ctx, [[x - 15, y - 42], [x, y - 53], [x, y - 36]], t('#f08a4b'));
    poly(ctx, [[x, y - 36], [x, y - 53], [x + 15, y - 42]], t('#c75a38'));
    tr(0.34, 0.24, 0.45, 'round');
  } else if (type === 'park') {
    // Alun-alun: crossing paths, a fountain and shade trees
    flat(-0.09, -0.46, 0.09, 0.46, '#efe3c6');
    flat(-0.46, -0.09, 0.46, 0.09, '#efe3c6');
    tr(-0.28, -0.28, 0.85, 'round');
    tr(0.28, -0.28, 0.85, 'palm');
    oval(ctx, cx, cy + 1, 14, 7, t('#c9bfa8'));
    oval(ctx, cx, cy, 14, 7, t('#f4efe2'));
    oval(ctx, cx, cy, 11, 5.4, t('#3fb0c9'));
    line(ctx, [cx, cy], [cx, cy - 11], '#eafcff', 1.6);
    for (const d of [-5, 5]) {
      ctx.beginPath();
      ctx.moveTo(cx, cy - 11);
      ctx.quadraticCurveTo(cx + d, cy - 11, cx + d * 1.4, cy - 2);
      ctx.strokeStyle = 'rgba(230,252,255,0.85)';
      ctx.lineWidth = 1;
      ctx.stroke();
    }
    tr(-0.28, 0.28, 0.78, 'frangipani');
    tr(0.28, 0.28, 0.72, 'round');
  } else if (type === 'school') {
    const wing = vol(-0.04, -0.13, 0.38, 0.22, 18);
    flat(-0.36, 0.14, 0.3, 0.44, '#c98d6a'); // schoolyard
    shadow(k, wing);
    box(k, wing, '#fff3d2');
    windows(k, wing, 4, 1, { z0: 4, z1: 15 });
    panel(k, wing, 'L', 0, 1, 0, 3, t('#c4553a'));
    hipRoof(k, wing, 12, '#c4553a');
    const [x, y] = at(k, 0.36, 0.25);
    line(ctx, [x, y], [x, y - 30], t('#8d93a6'), 1.4);
    ctx.fillStyle = '#e0252f';
    ctx.fillRect(x, y - 30, 11, 3.8);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(x, y - 26.2, 11, 3.8);
    tr(-0.4, 0.3, 0.55, 'round');
  } else if (type === 'hospital') {
    const main = vol(-0.04, -0.05, 0.35, 0.31, 34);
    shadow(k, main);
    box(k, main, '#fbfcff');
    windows(k, main, 4, 3, { z0: 9, z1: 32, gapT: 0.14, frame: '#d5dce9' });
    panel(k, main, 'L', 0.34, 0.66, 0, 8, night ? '#ffd978' : '#3f7fa8');
    awning(k, main, 'L', 10, '#e0435c');
    flatRoof(k, main, '#e0435c', '#e6eaf2');
    const cross = (u: number, v: number, a: number, b: number) =>
      poly(ctx, [at(k, u - a, v - b, 36.6), at(k, u + a, v - b, 36.6), at(k, u + a, v + b, 36.6), at(k, u - a, v + b, 36.6)], '#e0252f');
    cross(-0.04, -0.05, 0.19, 0.06);
    cross(-0.04, -0.05, 0.06, 0.19);
    tr(-0.38, 0.31, 0.5, 'frangipani');
    tr(0.38, 0.28, 0.5, 'round');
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
    oval(ctx, cx + 1, cy + 3.2, 7, 3, 'rgba(15,23,42,0.3)');
    for (const dx of [-4.2, 4.2]) oval(ctx, cx + dx, cy + 2.2, 1.7, 1.7, '#1f2438');
    poly(ctx, [[cx - 7, cy - 1], [cx, cy - 4], [cx + 7, cy - 1], [cx, cy + 2]], mix(body, '#ffffff', 0.3));
    poly(ctx, [[cx - 7, cy - 1], [cx, cy + 2], [cx, cy + 4], [cx - 7, cy + 1.4]], body);
    poly(ctx, [[cx, cy + 2], [cx + 7, cy - 1], [cx + 7, cy + 1.4], [cx, cy + 4]], mix(body, '#2b2350', 0.32));
    poly(ctx, [[cx - 4, cy - 2.4], [cx - 2, cy - 6], [cx + 2.5, cy - 6], [cx + 4, cy - 1.6], [cx, cy]], '#cfe8ff');
    poly(ctx, [[cx - 2.4, cy - 6], [cx, cy - 7.2], [cx + 2.8, cy - 6], [cx, cy - 4.8]], mix(body, '#ffffff', 0.4));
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
