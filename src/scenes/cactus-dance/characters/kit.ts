import type { PixelBuffer } from '../../../engine/buffer';
import { type Color, mix, type Ramp } from '../../../engine/color';
import { clamp, TAU } from '../../../engine/math';
import type { Pen } from '../../../engine/pen';
import { rand } from '../../../engine/rng';
import { dot } from '../halftone';
import { onTop, W } from '../layout';
import { P, ribOf } from '../palette';
import { LOOP } from '../timing';

/** The sun is high on the right: shapes light from the upper right. */
export const SUNWARD = { light: [1, -1] as const };

export interface ColumnOpts {
  /** Base (bottom centre) and top (where the dome begins) in the pen's local coords. */
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  r: number;
  ramp: Ramp;
  /** Width as seen (cos of the turn angle); ribs compress toward the sides. */
  sx?: number;
  /** Turn angle in radians: ribs slide round the column as it spins. */
  spin?: number;
  ribs?: number;
  /** Areoles (spine cushions) on the ribs: colour, or false for none. */
  areole?: Color | false;
  roundBottom?: boolean;
  /** Height of the dome cap as a fraction of r. */
  dome?: number;
}

/**
 * A ribbed cactus column, shaded as a cylinder lit from the right. Ribs are
 * placed by angle round the trunk, so a turning cactus shows them sliding
 * across its face and bunching at the silhouette. Mostly-upright columns
 * only (it scans by row); lean is fine, lying down isn't.
 */
export function column(pen: Pen, o: ColumnOpts): void {
  const buf = pen.buf;
  const bx = pen.X(o.x0);
  const by = pen.Y(o.y0);
  const tx = pen.X(o.x1);
  const ty = pen.Y(o.y1);
  const sx = Math.max(0.3, o.sx ?? 1);
  const rx = o.r * sx;
  const rv = o.r * (o.dome ?? 0.95);
  const ribs = o.ribs ?? 8;
  const spin = (pen.flip ? -1 : 1) * (o.spin ?? 0);
  const areole = o.areole === undefined ? P.areole : o.areole;
  const yBot = o.roundBottom ? by + rv : by;
  for (let py = Math.floor(ty - rv); py <= Math.ceil(yBot); py++) {
    const cy = py + 0.5;
    const k = clamp((by - cy) / (by - ty || 1));
    const cx = bx + (tx - bx) * k;
    let hw = rx;
    let capK = 0;
    if (cy < ty) {
      capK = (ty - cy) / rv;
      if (capK > 1) continue;
      hw = rx * Math.sqrt(1 - capK * capK);
    } else if (o.roundBottom && cy > by) {
      const kk = (cy - by) / rv;
      if (kk > 1) continue;
      hw = rx * Math.sqrt(1 - kk * kk);
    }
    if (hw < 0.35) continue;
    const xa = Math.ceil(cx - hw - 0.5);
    const xb = Math.floor(cx + hw - 0.5);
    for (let px = xa; px <= xb; px++) {
      const n = (px + 0.5 - cx) / rx;
      // Cylinder shading plus a lit crown on the dome.
      const lit = n + (capK > 0.45 ? 0.35 : 0);
      let c = lit > 0.4 ? o.ramp.hi : n < -0.42 ? o.ramp.lo : o.ramp.mid;
      // Ribs: any rib whose projection lands on this pixel and faces us.
      for (let i = 0; i < ribs; i++) {
        const a = spin + ((i + 0.5) / ribs) * TAU;
        const facing = Math.cos(a);
        if (facing < 0.12) continue;
        const ribX = cx + hw * Math.sin(a);
        if (Math.abs(px + 0.5 - ribX) < 0.5) {
          c = ribOf(c);
          if (areole && facing > 0.4 && capK < 0.6 && (py + i * 3) % 6 === 0) c = mix(c, areole, 0.55);
          break;
        }
      }
      buf.set(px, py, c);
    }
  }
}

/** A cactus arm or leg: a tapered tube, shaded with a single pale ridge. */
export function tube(pen: Pen, pts: ReadonlyArray<readonly [number, number, number]>, ramp: Ramp, ink?: Color | false): void {
  pen.stroke(pts, ramp, { ...SUNWARD, shadow: 2, ink });
}

export interface FaceOpts {
  /** 0..1 how wide the mouth is open. */
  mouth: number;
  blink?: boolean;
  /** Eyes squeezed into happy arcs. */
  happy?: boolean;
  blush?: boolean;
  /** Distance between the eyes. */
  span?: number;
}

/** A naive face: dot eyes and an open, singing mouth, after the reference. */
export function face(pen: Pen, x: number, y: number, o: FaceOpts): void {
  const span = o.span ?? 5;
  const ex = Math.round(x - span / 2);
  const ex2 = ex + span;
  const ey = Math.round(y);
  for (const e of [ex, ex2]) {
    if (o.blink) {
      pen.px(e, ey + 1, P.eye);
      pen.px(e + 1, ey + 1, P.eye);
    } else if (o.happy) {
      pen.px(e, ey + 1, P.eye);
      pen.px(e + 1, ey, P.eye);
      pen.px(e + 2, ey + 1, P.eye);
    } else {
      pen.px(e, ey, P.eye);
      pen.px(e + 1, ey, P.eye);
      pen.px(e, ey + 1, P.eye);
      pen.px(e + 1, ey + 1, P.eye);
      pen.px(e + 1, ey, P.glint);
    }
  }
  if (o.blush) {
    pen.px(ex - 1, ey + 3, P.blush);
    pen.px(ex2 + 2, ey + 3, P.blush);
  }
  // Mouth: a smile line that opens into a D with a tongue.
  const mx = Math.round(x + 0.5);
  const my = ey + 3;
  const open = Math.round(o.mouth * 3);
  if (open <= 0) {
    pen.px(mx - 1, my, P.mouth);
    pen.px(mx, my + 1, P.mouth);
    pen.px(mx + 1, my, P.mouth);
  } else {
    const hw = open >= 2 ? 2 : 1;
    for (let j = 0; j <= open; j++) {
      const w = j === open ? hw - 1 : hw;
      for (let i = -w; i <= w; i++) pen.px(mx + i, my + j, j === open || (j === open - 1 && open >= 2) ? P.tongue : P.mouth);
    }
  }
}

export interface HatOpts {
  ramp: Ramp;
  band: Color;
  /** Brim half-width. */
  w?: number;
  tilt?: number;
}

/** A sombrero: wide brim seen slightly from above, domed crown, red band. */
export function sombrero(pen: Pen, x: number, y: number, o: HatOpts): void {
  const w = o.w ?? 11;
  const tilt = o.tilt ?? 0;
  // Brim, rotated with the tilt and rolled up a touch at each end.
  pen.ellipse(x, y, w, 2.6, o.ramp, { ...SUNWARD, shadow: 1 }, tilt);
  pen.px(Math.round(x - w * Math.cos(tilt)), Math.round(y - w * Math.sin(tilt) - 2), o.ramp.mid);
  pen.px(Math.round(x + w * Math.cos(tilt) - 1), Math.round(y + w * Math.sin(tilt) - 2), o.ramp.hi);
  // Crown.
  const cx = x + Math.sin(tilt) * 3;
  const cy = y - 3.5;
  pen.ellipse(cx, cy, w * 0.45, 4, o.ramp, SUNWARD, tilt);
  // Band at the crown's base.
  const bw = Math.round(w * 0.45);
  for (let i = -bw + 1; i < bw; i++) pen.px(Math.round(cx + i), Math.round(cy + 1.5 + i * Math.tan(tilt)), o.band);
}

/** A soft dotted shadow on the sand, shrinking as its owner leaves the ground. */
export function shadow(out: PixelBuffer, cx: number, cy: number, rx: number, ry: number, k = 0.8): void {
  for (let y = Math.floor(cy - ry); y <= cy + ry; y++)
    for (let x = Math.floor(cx - rx); x <= cx + rx; x++) {
      const d = Math.hypot((x + 0.5 - cx) / rx, (y + 0.5 - cy) / ry);
      if (d > 1 || !onTop(x + 0.5, y + 0.5)) continue;
      const a = k * (1 - d * d * 0.7);
      if (a > dot(x, y)) {
        const i = y * W + x;
        out.data[i] = mix(out.data[i], P.sandShadow, 0.6);
      }
    }
}

/** Dust kicked up by a stamp `age` seconds ago: two puffs that roll outward and thin away. */
export function dust(out: PixelBuffer, x: number, y: number, age: number, k = 1): void {
  const life = 0.45;
  if (age < 0 || age > life) return;
  const p = age / life;
  for (const s of [-1, 1]) {
    const px = x + s * (3 + p * 9);
    const py = y - 1 - p * 3;
    const r = 1.2 + p * 2;
    for (let yy = Math.floor(py - r); yy <= py + r; yy++)
      for (let xx = Math.floor(px - r); xx <= px + r; xx++) {
        const d = Math.hypot(xx + 0.5 - px, yy + 0.5 - py) / r;
        if (d > 1) continue;
        if ((1 - p) * k * (1 - d * 0.5) > dot(xx, yy)) out.blend(xx, yy, P.dust, 0.85);
      }
  }
}

/**
 * Blinks at hashed moments: `n` slots per loop, each `dur` seconds long.
 * Deterministic and periodic.
 */
export function blinking(t: number, seed: number, n = 6, dur = 0.14): boolean {
  for (let i = 0; i < n; i++) {
    const at = ((i + 0.1 + rand(seed, i) * 0.8) / n) * LOOP;
    const d = t - at;
    if (d >= 0 && d < dur) return true;
  }
  return false;
}

/** Paint areole dots across a flat pad (prickly pear) in a staggered grid. */
export function areoles(pen: Pen, cx: number, cy: number, rx: number, ry: number, col: Color, skip = 0): void {
  for (let j = -ry + 2; j <= ry - 2; j += 3)
    for (let i = -rx + 2; i <= rx - 2; i += 3) {
      const x = i + ((j / 3) & 1 ? 1.5 : 0);
      if ((x / rx) ** 2 + (j / ry) ** 2 > 0.62) continue;
      if (skip && rand(Math.round(x * 7), j, skip) < 0.25) continue;
      pen.px(Math.round(cx + x), Math.round(cy + j), col);
    }
}
