/*
 * The figure painter. The scene needs well over a thousand people, a hundred
 * of them tumbling at any moment, so they are not built from engine Masks:
 * this is a small dedicated rasteriser that draws a jointed, cel-shaded
 * person of any height at any rotation straight into a scratch buffer, inks
 * the silhouette, and either stamps it onto the frame (the fallers) or bakes
 * it into a compact sprite (the standing crowd, baked once at start-up).
 *
 * Lighting is per pixel and in screen space: the sun is up and to the left,
 * the relief moon throws a cool rim from the right. Because the tones come
 * from each pixel's offset from its limb's axis, a tumbling body is relit
 * correctly on every frame.
 */
import { PixelBuffer } from '../../engine/buffer';
import { type Color, mix } from '../../engine/color';
import { rand } from '../../engine/rng';
import { DYES, HAIRS, HATS, P, PANTS, SHIRTS, SHOES, SKINS, T, type Tone } from './palette';

// Unit vectors toward the key light and the rim light.
const LX = -0.6;
const LY = -0.8;
const RX = 0.94;
const RY = 0.34;

/** Scratch buffer: a figure is drawn with its pelvis near the centre. */
export const SCR = 192;
export const C0 = SCR / 2;
const scratch = new PixelBuffer(SCR, SCR);
const sd = scratch.data;
const marks = new Int32Array(SCR * SCR);

// Bounding box of what has been drawn since beginFigure().
let bx0 = SCR;
let by0 = SCR;
let bx1 = -1;
let by1 = -1;

export function beginFigure(): void {
  for (let y = by0; y <= by1; y++) sd.fill(0, y * SCR + bx0, y * SCR + bx1 + 1);
  bx0 = SCR;
  by0 = SCR;
  bx1 = -1;
  by1 = -1;
}

function grow(xa: number, ya: number, xb: number, yb: number): void {
  if (xa < bx0) bx0 = xa;
  if (ya < by0) by0 = ya;
  if (xb > bx1) bx1 = xb;
  if (yb > by1) by1 = yb;
}

function shadeOf(t: Tone, ox: number, oy: number, rr: number): Color {
  if (rr < 1.45) return t.mid;
  const l = (ox * LX + oy * LY) / rr;
  if (l < -0.3) return (ox * RX + oy * RY) / rr > 0.8 ? t.rim : t.lo;
  if (l > 0.55 && rr >= 2.2) return t.hi;
  return t.mid;
}

/**
 * A tapered stroke of one or two segments, shaded from its own axis. With
 * `inner`, it also inks a one-pixel line wherever it overlaps what is already
 * there, so an arm reads across a chest. `stripes` bands the first segment.
 */
export function limb(
  x0: number, y0: number, r0: number,
  x1: number, y1: number, r1: number,
  x2: number, y2: number, r2: number,
  two: boolean,
  t1: Tone, t2: Tone,
  inner: boolean,
  stripe: Tone | null = null,
  stripes = 0,
): void {
  const pad = Math.max(r0, r1, two ? r2 : 0) + (inner ? 1.6 : 0.6);
  const xa = Math.max(0, Math.floor(Math.min(x0, x1, two ? x2 : x0) - pad));
  const xb = Math.min(SCR - 1, Math.ceil(Math.max(x0, x1, two ? x2 : x0) + pad));
  const ya = Math.max(0, Math.floor(Math.min(y0, y1, two ? y2 : y0) - pad));
  const yb = Math.min(SCR - 1, Math.ceil(Math.max(y0, y1, two ? y2 : y0) + pad));
  if (xb < xa || yb < ya) return;
  grow(xa, ya, xb, yb);
  const ax = x1 - x0;
  const ay = y1 - y0;
  const al = ax * ax + ay * ay || 1e-6;
  const bx = x2 - x1;
  const by = y2 - y1;
  const bl = bx * bx + by * by || 1e-6;
  for (let y = ya; y <= yb; y++) {
    const py = y + 0.5;
    for (let x = xa; x <= xb; x++) {
      const px = x + 0.5;
      let k = ((px - x0) * ax + (py - y0) * ay) / al;
      k = k < 0 ? 0 : k > 1 ? 1 : k;
      let ox = px - (x0 + ax * k);
      let oy = py - (y0 + ay * k);
      let rr = r0 + (r1 - r0) * k;
      let d2 = ox * ox + oy * oy;
      let q = d2 / (rr * rr);
      let tn = stripe && (((k * stripes) | 0) & 1) === 1 ? stripe : t1;
      let near = d2 <= (rr + 1) * (rr + 1);
      if (two) {
        let k2 = ((px - x1) * bx + (py - y1) * by) / bl;
        k2 = k2 < 0 ? 0 : k2 > 1 ? 1 : k2;
        const ox2 = px - (x1 + bx * k2);
        const oy2 = py - (y1 + by * k2);
        const rr2 = r1 + (r2 - r1) * k2;
        const d22 = ox2 * ox2 + oy2 * oy2;
        const q2 = d22 / (rr2 * rr2);
        if (d22 <= (rr2 + 1) * (rr2 + 1)) near = true;
        if (q2 < q) {
          q = q2;
          ox = ox2;
          oy = oy2;
          rr = rr2;
          d2 = d22;
          tn = t2;
        }
      }
      const i = y * SCR + x;
      if (q <= 1) sd[i] = shadeOf(tn, ox, oy, rr);
      else if (inner && near && sd[i] !== 0) sd[i] = tn.ink;
    }
  }
}

export function blob(x: number, y: number, r: number, t: Tone, inner = false): void {
  limb(x, y, r, x, y, r, x, y, r, false, t, t, inner);
}

function pset(x: number, y: number, c: Color): void {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  if (xi < 0 || yi < 0 || xi >= SCR || yi >= SCR) return;
  sd[yi * SCR + xi] = c;
  grow(xi, yi, xi, yi);
}

/** A flat filled disc (eyes, mouths). */
function spot(x: number, y: number, r: number, c: Color): void {
  if (r < 0.75) {
    pset(x, y, c);
    return;
  }
  const xa = Math.floor(x - r);
  const xb = Math.ceil(x + r);
  const ya = Math.floor(y - r);
  const yb = Math.ceil(y + r);
  for (let yy = ya; yy <= yb; yy++)
    for (let xx = xa; xx <= xb; xx++) {
      const dx = xx + 0.5 - x;
      const dy = yy + 0.5 - y;
      if (dx * dx + dy * dy <= r * r) pset(xx, yy, c);
    }
}

/** A solid polygon in the scratch buffer (books, pages, balloons' knots). */
export function quad(pts: ReadonlyArray<readonly [number, number]>, c: Color): void {
  let xa = SCR;
  let xb = 0;
  let ya = SCR;
  let yb = 0;
  for (const [x, y] of pts) {
    xa = Math.min(xa, Math.floor(x));
    xb = Math.max(xb, Math.ceil(x));
    ya = Math.min(ya, Math.floor(y));
    yb = Math.max(yb, Math.ceil(y));
  }
  xa = Math.max(0, xa);
  ya = Math.max(0, ya);
  xb = Math.min(SCR - 1, xb);
  yb = Math.min(SCR - 1, yb);
  if (xb < xa || yb < ya) return;
  grow(xa, ya, xb, yb);
  const n = pts.length;
  for (let y = ya; y <= yb; y++)
    for (let x = xa; x <= xb; x++) {
      const px = x + 0.5;
      const py = y + 0.5;
      let inside = false;
      for (let i = 0, j = n - 1; i < n; j = i++) {
        const [xi, yi] = pts[i];
        const [xj, yj] = pts[j];
        if (yi > py !== yj > py && px < ((xj - xi) * (py - yi)) / (yj - yi) + xi) inside = !inside;
      }
      if (inside) sd[y * SCR + x] = c;
    }
}

export function scratchSet(x: number, y: number, c: Color): void {
  pset(x, y, c);
}

// ── Looks ──────────────────────────────────────────────────────────────────

export const STYLE = { bald: 0, short: 1, part: 2, long: 3, afro: 4, bun: 5, pony: 6, mohawk: 7, bowl: 8 } as const;
export const HAT = { none: 0, cap: 1, top: 2, tricorn: 3, beanie: 4, straw: 5 } as const;

export interface Look {
  skin: Tone;
  hair: Tone;
  shirt: Tone;
  /** Stripe colour, or null for a plain top. */
  shirt2: Tone | null;
  pants: Tone;
  shoe: Tone;
  hatC: Tone;
  style: number;
  hat: number;
  /** 0 bare arms, 1 short sleeves, 2 long sleeves. */
  sleeves: number;
  shorts: boolean;
  skirt: boolean;
  /** Build: torso width multiplier. */
  wide: number;
  /** Height multiplier (children are small). */
  tall: number;
  /** Mirrors partings, ponytails and cap brims. */
  side: number;
  patch: boolean;
}

export function makeLook(seed: number): Look {
  const r = (n: number) => rand(seed, n, 7741);
  const pick = <X>(xs: readonly X[], n: number): X => xs[Math.floor(r(n) * xs.length)];
  const pirate = r(20) < 0.018;
  const kid = !pirate && r(21) < 0.07;
  let hat: number = HAT.none;
  const hr = r(22);
  if (pirate) hat = HAT.tricorn;
  else if (hr < 0.11) hat = HAT.cap;
  else if (hr < 0.18) hat = HAT.beanie;
  else if (hr < 0.21) hat = HAT.straw;
  else if (hr < 0.23) hat = HAT.top;
  const sr = r(23);
  let style: number =
    sr < 0.06 ? STYLE.bald : sr < 0.3 ? STYLE.short : sr < 0.44 ? STYLE.part : sr < 0.62 ? STYLE.long : sr < 0.7 ? STYLE.afro : sr < 0.78 ? STYLE.bun : sr < 0.87 ? STYLE.pony : sr < 0.9 ? STYLE.mohawk : STYLE.bowl;
  if (hat === HAT.top || hat === HAT.tricorn || hat === HAT.straw) style = r(24) < 0.5 ? STYLE.short : STYLE.long;
  const dyed = style === STYLE.mohawk || r(25) < 0.09;
  const skirt = !pirate && r(26) < 0.2;
  return {
    skin: pick(SKINS, 1),
    hair: dyed ? pick(DYES, 2) : pick(HAIRS, 2),
    shirt: pirate ? SHIRTS[10] : pick(SHIRTS, 3),
    shirt2: pirate ? SHIRTS[0] : r(4) < 0.28 ? pick(SHIRTS, 5) : null,
    pants: pirate ? PANTS[4] : pick(PANTS, 6),
    shoe: pick(SHOES, 7),
    hatC: hat === HAT.tricorn || hat === HAT.top ? T.black : hat === HAT.straw ? T.straw : pick(HATS, 8),
    style,
    hat,
    sleeves: skirt ? (r(9) < 0.5 ? 0 : 1) : Math.floor(r(9) * 3),
    shorts: !skirt && r(10) < 0.22,
    skirt,
    wide: 0.84 + r(11) * 0.5,
    tall: kid ? 0.6 + r(12) * 0.12 : 0.9 + r(12) * 0.22,
    side: r(13) < 0.5 ? -1 : 1,
    patch: pirate,
  };
}

// ── Poses ──────────────────────────────────────────────────────────────────

export interface Pose {
  /** Whole-body rotation, clockwise, 0 = upright. */
  rot: number;
  /** Head tilt relative to the body. */
  tilt: number;
  /** Arms: shoulder angle out from hanging (0 down, π/2 level, π up) and elbow bend. */
  aL: number;
  eL: number;
  aR: number;
  eR: number;
  /** Legs: hip angle out from straight down, and knee bend. */
  lL: number;
  kL: number;
  lR: number;
  kR: number;
  /** 0 closed, 1 open, 2 screaming. */
  mouth: number;
  /** 0 dots, 1 wide, 2 shut. */
  eyes: number;
  /** −1 … 1, where the eyes point. */
  gaze: number;
  /** Seen from behind. */
  back: boolean;
  /** Screen angle the hair streams along, or NaN to let it hang. */
  wind: number;
  /** Arm length multiplier: anyone hanging by their hands gets a cartoonist's extra reach. */
  stretch: number;
}

export function pose(p: Partial<Pose> = {}): Pose {
  return { rot: 0, tilt: 0, aL: 0.18, eL: 0.1, aR: 0.18, eR: 0.1, lL: 0.06, kL: 0, lR: 0.06, kR: 0, mouth: 0, eyes: 0, gaze: 0, back: false, wind: NaN, stretch: 1, ...p };
}

/** Where the last figure's extremities ended up, in scratch coordinates. */
export const J = { hx: 0, hy: 0, R: 0, ux: 0, uy: 0, lhx: 0, lhy: 0, rhx: 0, rhy: 0, lfx: 0, lfy: 0, rfx: 0, rfy: 0, nx: 0, ny: 0 };

/** Body proportions for a figure `h` pixels tall. */
export function legLength(h: number): number {
  return h * 0.35;
}
export function armLength(h: number): number {
  return h * 0.3;
}
export function torsoLength(h: number): number {
  return h * 0.28;
}

/**
 * Draw a person into the scratch buffer with the pelvis at (px, py) in
 * scratch coordinates. Call beginFigure() first; several figures (or props)
 * may share one scratch before it is stamped.
 */
export function drawFigure(px: number, py: number, h: number, look: Look, p: Pose): void {
  const inner = h >= 17;
  const ux = Math.sin(p.rot);
  const uy = -Math.cos(p.rot);
  const vx = -uy;
  const vy = ux;
  const R = Math.max(1.3, h * 0.175);
  const torso = torsoLength(h);
  const legL = legLength(h);
  const armL = armLength(h) * p.stretch;
  const legR = Math.max(0.62, h * 0.058);
  const armR = Math.max(0.62, h * 0.048);
  const tw = look.wide;
  const nx = px + ux * torso;
  const ny = py + uy * torso;

  // Legs.
  const legT = look.skirt ? look.skin : look.pants;
  const shinT = look.skirt || look.shorts ? look.skin : look.pants;
  for (let s = -1; s <= 1; s += 2) {
    const g = s < 0 ? p.lL : p.lR;
    const kn = s < 0 ? p.kL : p.kR;
    const hx = px + vx * s * h * 0.05 * tw;
    const hy = py + vy * s * h * 0.05 * tw;
    const c1 = Math.cos(g);
    const s1 = Math.sin(g) * s;
    const kx = hx + (-ux * c1 + vx * s1) * legL * 0.5;
    const ky = hy + (-uy * c1 + vy * s1) * legL * 0.5;
    const c2 = Math.cos(g - kn);
    const s2 = Math.sin(g - kn) * s;
    const fx = kx + (-ux * c2 + vx * s2) * legL * 0.5;
    const fy = ky + (-uy * c2 + vy * s2) * legL * 0.5;
    limb(hx, hy, legR * 1.15, kx, ky, legR, fx, fy, legR * 0.9, true, legT, shinT, false);
    if (h >= 12) blob(fx + vx * s * legR * 0.4, fy + vy * s * legR * 0.4, Math.max(0.75, legR * 1.25), look.shoe);
    if (s < 0) {
      J.lfx = fx;
      J.lfy = fy;
    } else {
      J.rfx = fx;
      J.rfy = fy;
    }
  }

  // Skirt, then torso.
  if (look.skirt) limb(px + ux * h * 0.06, py + uy * h * 0.06, h * 0.085 * tw, px - ux * h * 0.13, py - uy * h * 0.13, h * 0.15 * tw, 0, 0, 0, false, look.shirt, look.shirt, false);
  const cx = nx - ux * h * 0.1;
  const cy = ny - uy * h * 0.1;
  limb(cx, cy, h * 0.12 * tw, px, py, h * 0.1 * tw, 0, 0, 0, false, look.shirt, look.shirt, inner && look.skirt, look.shirt2, Math.max(3, Math.round(h * 0.16)));

  // Long hair and big hair sit behind the head and shoulders.
  const tx = Math.sin(p.rot + p.tilt);
  const ty = -Math.cos(p.rot + p.tilt);
  const hx = nx + tx * R * 0.82;
  const hy = ny + ty * R * 0.82;
  const sx = -ty;
  const sy = tx;
  const windy = !Number.isNaN(p.wind);
  const dx = windy ? Math.cos(p.wind) : -tx;
  const dy = windy ? Math.sin(p.wind) : -ty;
  const st = look.style;
  const hairy = look.hat !== HAT.beanie;
  if (st === STYLE.long) {
    const len = R * (windy ? 2.1 : 1.5);
    for (let s = -1; s <= 1; s += 2) {
      const ox = hx + sx * s * R * 0.7 + tx * R * 0.1;
      const oy = hy + sy * s * R * 0.7 + ty * R * 0.1;
      limb(ox, oy, R * 0.5, ox + dx * len, oy + dy * len, R * 0.3, 0, 0, 0, false, look.hair, look.hair, false);
    }
  } else if (st === STYLE.afro && hairy) blob(hx + tx * R * 0.2, hy + ty * R * 0.2, R * 1.36, look.hair);
  else if (st === STYLE.bun && hairy && look.hat === HAT.none) blob(hx + tx * R * 1.12, hy + ty * R * 1.12, Math.max(0.9, R * 0.46), look.hair);
  else if (st === STYLE.pony) {
    const ox = hx - sx * look.side * R * 0.7 + tx * R * 0.35;
    const oy = hy - sy * look.side * R * 0.7 + ty * R * 0.35;
    const ex = windy ? dx : -sx * look.side * 0.8 - tx * 0.6;
    const ey = windy ? dy : -sy * look.side * 0.8 - ty * 0.6;
    limb(ox, oy, R * 0.42, ox + ex * R * 1.5, oy + ey * R * 1.5, R * 0.22, 0, 0, 0, false, look.hair, look.hair, false);
  } else if (st === STYLE.mohawk && look.hat === HAT.none) limb(hx + tx * R * 0.5, hy + ty * R * 0.5, R * 0.36, hx + tx * R * 1.5, hy + ty * R * 1.5, R * 0.3, 0, 0, 0, false, look.hair, look.hair, false);

  // Arms.
  const upT = look.sleeves >= 1 ? look.shirt : look.skin;
  const foreT = look.sleeves >= 2 ? look.shirt : look.skin;
  for (let s = -1; s <= 1; s += 2) {
    const a = s < 0 ? p.aL : p.aR;
    const e = s < 0 ? p.eL : p.eR;
    const shx = nx - ux * h * 0.065 + vx * s * h * 0.1 * tw;
    const shy = ny - uy * h * 0.065 + vy * s * h * 0.1 * tw;
    const c1 = Math.cos(a);
    const s1 = Math.sin(a) * s;
    const ex = shx + (-ux * c1 + vx * s1) * armL * 0.5;
    const ey = shy + (-uy * c1 + vy * s1) * armL * 0.5;
    const c2 = Math.cos(a + e);
    const s2 = Math.sin(a + e) * s;
    const wx = ex + (-ux * c2 + vx * s2) * armL * 0.5;
    const wy = ey + (-uy * c2 + vy * s2) * armL * 0.5;
    limb(shx, shy, armR * 1.15, ex, ey, armR, wx, wy, armR * 0.9, true, upT, foreT, inner);
    if (h >= 14) blob(wx, wy, Math.max(0.75, armR * 1.3), look.skin);
    if (s < 0) {
      J.lhx = wx;
      J.lhy = wy;
    } else {
      J.rhx = wx;
      J.rhy = wy;
    }
  }

  head(hx, hy, R, tx, ty, look, p, inner);
  J.hx = hx;
  J.hy = hy;
  J.R = R;
  J.ux = tx;
  J.uy = ty;
  J.nx = nx;
  J.ny = ny;
}

function hairline(st: number, a: number, b: number, side: number): boolean {
  switch (st) {
    case STYLE.bald:
      return false;
    case STYLE.part:
      return b > 0.12 + 0.45 * a * side;
    case STYLE.long:
      return b > 0.25 || Math.abs(a) > 0.8;
    case STYLE.afro:
      return b > 0.42;
    case STYLE.mohawk:
      return Math.abs(a) < 0.34 && b > 0.15;
    case STYLE.bowl:
      return b > 0.02;
    default:
      return b > 0.28;
  }
}

function head(cx: number, cy: number, R: number, ux: number, uy: number, look: Look, p: Pose, inner: boolean): void {
  const vx = -uy;
  const vy = ux;
  const Rr = R + 0.15;
  const pad = Rr + (inner ? 1.6 : 0.6);
  const xa = Math.max(0, Math.floor(cx - pad));
  const xb = Math.min(SCR - 1, Math.ceil(cx + pad));
  const ya = Math.max(0, Math.floor(cy - pad));
  const yb = Math.min(SCR - 1, Math.ceil(cy + pad));
  if (xb < xa || yb < ya) return;
  grow(xa, ya, xb, yb);
  const capped = look.hat === HAT.cap || look.hat === HAT.beanie;
  const st = look.style;
  for (let y = ya; y <= yb; y++)
    for (let x = xa; x <= xb; x++) {
      const ox = x + 0.5 - cx;
      const oy = y + 0.5 - cy;
      const d2 = ox * ox + oy * oy;
      const i = y * SCR + x;
      if (d2 > Rr * Rr) {
        if (inner && d2 <= (Rr + 1) * (Rr + 1) && sd[i] !== 0 && oy * uy + ox * ux < 0) sd[i] = look.skin.ink;
        continue;
      }
      const a = (ox * vx + oy * vy) / R;
      const b = (ox * ux + oy * uy) / R;
      let t = look.skin;
      if (capped && b > (look.hat === HAT.beanie ? 0.12 : 0.3)) t = look.hatC;
      else if (p.back ? st !== STYLE.bald && b > -0.6 : hairline(st, a, b, look.side)) t = look.hair;
      sd[i] = shadeOf(t, ox, oy, Rr);
    }

  const at = (a: number, b: number): [number, number] => [cx + (vx * a + ux * b) * R, cy + (vy * a + uy * b) * R];

  if (!p.back) {
    // Eyes.
    if (R >= 2.1) {
      for (let s = -1; s <= 1; s += 2) {
        const [ex, ey] = at(s * 0.43 + p.gaze * 0.14, -0.06);
        if (p.eyes === 2) {
          if (R >= 4.2) {
            const [e1x, e1y] = at(s * 0.43 - 0.2, -0.06);
            const [e2x, e2y] = at(s * 0.43 + 0.2, -0.06);
            pset(e1x, e1y, P.eye);
            pset(e2x, e2y, P.eye);
          }
          pset(ex, ey, P.eye);
        } else if (R < 4.1) pset(ex, ey, P.eye);
        else {
          const wr = R * (p.eyes === 1 ? 0.33 : 0.26);
          spot(ex, ey, Math.max(1.05, wr), P.eyeWhite);
          const [qx, qy] = at(s * 0.43 + p.gaze * 0.26, -0.06 - (p.eyes === 1 ? 0 : 0.03));
          spot(qx, qy, R >= 7.5 ? R * 0.13 : 0.5, P.eye);
          if (R >= 6 && p.eyes === 1) {
            // Worried brows, slanting up toward the middle.
            const [b1x, b1y] = at(s * 0.7, 0.34);
            const [b2x, b2y] = at(s * 0.22, 0.52);
            line(b1x, b1y, b2x, b2y, look.hair === look.skin ? P.eye : look.hair.ink);
          }
        }
      }
      if (look.patch && R >= 2.4) {
        const [ex, ey] = at(look.side * 0.43, -0.06);
        spot(ex, ey, Math.max(0.6, R * 0.3), P.black);
        if (R >= 4) {
          const [s1x, s1y] = at(-0.95, 0.35);
          const [s2x, s2y] = at(0.95, 0.2);
          line(s1x, s1y, s2x, s2y, P.black);
        }
      }
    }
    // Rosy cheeks, the naive painter's habit.
    if (R >= 4.6) {
      for (let s = -1; s <= 1; s += 2) {
        const [bx, by] = at(s * 0.72, -0.36);
        pset(bx, by, mix(look.skin.mid, P.blush, 0.55));
      }
    }
    // Mouth.
    const [mx, my] = at(0, -0.56);
    if (p.mouth === 2) {
      if (R < 1.9) {
        if (R >= 1.55) pset(mx, my, P.mouth);
      } else if (R < 3.4) {
        pset(mx, my, P.mouth);
        const [m2x, m2y] = at(0, -0.56 - 1 / R);
        if (R >= 2.6) pset(m2x, m2y, P.mouth);
      } else {
        const [ox, oy] = at(0, -0.5);
        spot(ox, oy, R * 0.34, P.mouth);
        if (R >= 5) {
          const [tx, ty] = at(0, -0.68);
          spot(tx, ty, R * 0.16, P.tongue);
        }
      }
    } else if (p.mouth === 1) {
      if (R >= 2.6) spot(mx, my, Math.max(0.5, R * 0.2), P.mouth);
    } else if (R >= 3.2) {
      pset(mx, my, look.skin.ink);
      if (R >= 5) {
        const [m1x, m1y] = at(-0.26, -0.52);
        const [m2x, m2y] = at(0.26, -0.52);
        pset(m1x, m1y, look.skin.ink);
        pset(m2x, m2y, look.skin.ink);
      }
    }
  }

  // Hats.
  const c = look.hatC;
  switch (look.hat) {
    case HAT.cap: {
      const [b1x, b1y] = at(look.side * 0.55, 0.32);
      const [b2x, b2y] = at(look.side * 1.5, 0.22);
      limb(b1x, b1y, Math.max(0.62, R * 0.2), b2x, b2y, Math.max(0.62, R * 0.16), 0, 0, 0, false, c, c, false);
      break;
    }
    case HAT.beanie: {
      const [qx, qy] = at(0, 1.12);
      blob(qx, qy, Math.max(0.8, R * 0.3), look.shirt);
      break;
    }
    case HAT.top: {
      const [c1x, c1y] = at(0, 0.95);
      const [c2x, c2y] = at(0, 1.85);
      limb(c1x, c1y, R * 0.66, c2x, c2y, R * 0.66, 0, 0, 0, false, c, c, false);
      const [b1x, b1y] = at(-1.2, 0.72);
      const [b2x, b2y] = at(1.2, 0.72);
      limb(b1x, b1y, Math.max(0.62, R * 0.2), b2x, b2y, Math.max(0.62, R * 0.2), 0, 0, 0, false, c, c, false);
      break;
    }
    case HAT.tricorn: {
      const [qx, qy] = at(0, 0.98);
      blob(qx, qy, R * 0.72, c);
      const [b1x, b1y] = at(-1.4, 0.72);
      const [b2x, b2y] = at(1.4, 0.72);
      limb(b1x, b1y, Math.max(0.7, R * 0.3), b2x, b2y, Math.max(0.7, R * 0.3), 0, 0, 0, false, c, c, false);
      if (R >= 2.4) pset(qx, qy, P.chalk);
      break;
    }
    case HAT.straw: {
      const [qx, qy] = at(0, 0.82);
      blob(qx, qy, R * 0.66, c);
      const [b1x, b1y] = at(-1.5, 0.55);
      const [b2x, b2y] = at(1.5, 0.55);
      limb(b1x, b1y, Math.max(0.62, R * 0.2), b2x, b2y, Math.max(0.62, R * 0.2), 0, 0, 0, false, c, c, false);
      break;
    }
  }
}

/** Bresenham line in the scratch buffer. */
export function line(x0: number, y0: number, x1: number, y1: number, c: Color): void {
  let xa = Math.floor(x0);
  let ya = Math.floor(y0);
  const xb = Math.floor(x1);
  const yb = Math.floor(y1);
  const dx = Math.abs(xb - xa);
  const dy = -Math.abs(yb - ya);
  const sx = xa < xb ? 1 : -1;
  const sy = ya < yb ? 1 : -1;
  let err = dx + dy;
  for (let guard = 0; guard < 512; guard++) {
    pset(xa + 0.5, ya + 0.5, c);
    if (xa === xb && ya === yb) break;
    const e2 = 2 * err;
    if (e2 >= dy) {
      err += dy;
      xa += sx;
    }
    if (e2 <= dx) {
      err += dx;
      ya += sy;
    }
  }
}

// ── Ink, stamp, bake ───────────────────────────────────────────────────────

/** Ink the silhouette of whatever is in the scratch: `k` is how black the line is. */
function inkEdges(ink: Color, k: number): void {
  if (bx1 < bx0) return;
  bx0 = Math.max(0, bx0 - 1);
  by0 = Math.max(0, by0 - 1);
  bx1 = Math.min(SCR - 1, bx1 + 1);
  by1 = Math.min(SCR - 1, by1 + 1);
  let n = 0;
  for (let y = by0; y <= by1; y++)
    for (let x = bx0; x <= bx1; x++) {
      const i = y * SCR + x;
      if (sd[i] !== 0) continue;
      const nb = (x > 0 && sd[i - 1]) || (x < SCR - 1 && sd[i + 1]) || (y > 0 && sd[i - SCR]) || (y < SCR - 1 && sd[i + SCR]) || 0;
      if (nb) {
        marks[n++] = i;
        marks[n++] = k >= 1 ? ink : mix(nb, ink, k);
      }
    }
  for (let j = 0; j < n; j += 2) sd[marks[j]] = marks[j + 1];
}

/**
 * Ink the scratch and composite it so scratch point (C0, C0) lands on (x, y).
 * `fade` sinks the figure toward `into` (the void swallowing a faller).
 */
export function stamp(out: PixelBuffer, x: number, y: number, inkK = 1, fade = 0, into: Color = P.void, ink: Color = P.ink): void {
  inkEdges(ink, inkK);
  if (bx1 < bx0) return;
  const dx = Math.round(x) - C0;
  const dy = Math.round(y) - C0;
  const od = out.data;
  for (let sy = by0; sy <= by1; sy++) {
    const oy = sy + dy;
    if (oy < 0 || oy >= out.h) continue;
    for (let sx = bx0; sx <= bx1; sx++) {
      const c = sd[sy * SCR + sx];
      if (c === 0) continue;
      const ox = sx + dx;
      if (ox < 0 || ox >= out.w) continue;
      od[oy * out.w + ox] = fade > 0 ? mix(c, into, fade) : c;
    }
  }
}

export interface Baked {
  w: number;
  h: number;
  /** Anchor (the point between the feet), in sprite pixels. */
  ax: number;
  ay: number;
  data: Uint32Array;
}

/**
 * Ink the scratch and lift it out as a compact sprite. The anchor is the
 * scratch point (C0 + ax, C0 + ay). `tint`/`tintK` wash the whole sprite
 * (distance haze, a building's shadow).
 */
export function bake(ax: number, ay: number, inkK = 1, tint: Color = 0, tintK = 0): Baked {
  inkEdges(P.ink, inkK);
  if (bx1 < bx0) return { w: 0, h: 0, ax: 0, ay: 0, data: new Uint32Array(0) };
  // Tighten to the opaque pixels.
  let xa = bx1;
  let xb = bx0;
  let ya = by1;
  let yb = by0;
  for (let y = by0; y <= by1; y++)
    for (let x = bx0; x <= bx1; x++)
      if (sd[y * SCR + x] !== 0) {
        if (x < xa) xa = x;
        if (x > xb) xb = x;
        if (y < ya) ya = y;
        if (y > yb) yb = y;
      }
  const w = xb - xa + 1;
  const h = yb - ya + 1;
  const data = new Uint32Array(w * h);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const c = sd[(y + ya) * SCR + x + xa];
      data[y * w + x] = c !== 0 && tintK > 0 ? mix(c, tint, tintK) : c;
    }
  return { w, h, ax: Math.round(C0 + ax) - xa, ay: Math.round(C0 + ay) - ya, data };
}

/** Composite a baked sprite with its anchor at (x, y), keeping only rows above `maxY`. */
export function blitBaked(out: PixelBuffer, s: Baked, x: number, y: number, maxY = 1e9): void {
  const dx = Math.round(x) - s.ax;
  const dy = Math.round(y) - s.ay;
  const od = out.data;
  const { w, h, data } = s;
  for (let sy = 0; sy < h; sy++) {
    const oy = sy + dy;
    if (oy < 0 || oy >= out.h || oy > maxY) continue;
    const row = oy * out.w + dx;
    const srow = sy * w;
    for (let sx = 0; sx < w; sx++) {
      const c = data[srow + sx];
      if (c === 0) continue;
      const ox = sx + dx;
      if (ox < 0 || ox >= out.w) continue;
      od[row + sx] = c;
    }
  }
}
