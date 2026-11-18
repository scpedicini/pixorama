import { PixelBuffer } from '../../engine/buffer';
import { B, type Color, G, mix, R, rgb, TRANSPARENT } from '../../engine/color';
import { bayer } from '../../engine/dither';
import type { Mask } from '../../engine/mask';
import { norm3, tone, type Vec3 } from '../../engine/shade';
import { each, type Form, type Sample, scale, scaleAt } from './forms';
import { HOLE } from './layout';
import { night, P } from './palette';

export { tone };

/** The key light: a full moon, up and to the left and a little behind our shoulder. */
export const SUN: Vec3 = norm3([-0.52, -0.6, 0.6]);

/** The key light on a surface, 0..1: the moon, plus sky on whatever looks up. Painted as daylight, then put through `night`. */
export function daylight(s: Sample): number {
  const key = Math.max(0, s.nx * SUN[0] + s.ny * SUN[1] + s.nz * SUN[2]);
  const sky = 0.5 - 0.5 * s.ny;
  return 0.15 + 0.67 * key + 0.18 * sky;
}

/** The opening isn't a porthole: its edge wanders like a cave mouth. */
export function holeWobble(th: number): number {
  return 1 + 0.06 * Math.sin(3 * th + 1.2) + 0.04 * Math.sin(5 * th + 0.4) + 0.03 * Math.sin(9 * th + 2) + 0.02 * Math.sin(14 * th);
}

/** Normalised radius of (x, y) in the hole: < 1 is inside. */
export function holeR(x: number, y: number): number {
  const u = (x + 0.5 - HOLE.x) / HOLE.rx;
  const v = (y + 0.5 - HOLE.y) / HOLE.ry;
  return Math.sqrt(u * u + v * v) / holeWobble(Math.atan2(v, u));
}

/** How much of the oven's light lands on the dragon's own hide at (x, y) with this normal. */
export function hearthOn(s: Sample): number {
  const edge = Math.max(0, holeR(s.x, s.y) - 1) * 66;
  const lx = HOLE.x - s.x;
  const ly = HOLE.y + 8 - s.y;
  const d = Math.hypot(lx, ly, 46) || 1;
  const lam = Math.max(0, (s.nx * lx + s.ny * ly + s.nz * 46) / d);
  return ((0.35 + 0.65 * lam) * 1.5) / (1 + (edge / 80) ** 2);
}

/** A daylit colour as the coals light it instead: its own hue, with the blue burnt out of it. */
export function firelit(c: Color): Color {
  return rgb(R(c) * 1.05 + 20, G(c) * 0.78 + 6, B(c) * 0.46);
}

/** Pull a colour into cast shadow: darker and toward the lavender of the sky. */
export function shaded(c: Color, k: number): Color {
  return mix(c, mix(rgb(R(c) * 0.55, G(c) * 0.55, B(c) * 0.68), P.shade, 0.3), k);
}

export type Material = (s: Sample) => Color;

/** A plain shaded surface in one ramp. `crisp` < 4 lets the tones mingle like wet paint. */
export function matte(ramp: readonly Color[], crisp = 3, gain = 1, lift = 0): Material {
  return (s) => tone(ramp, daylight(s) * gain + lift, s.x, s.y, crisp);
}

export interface ScaleOpts {
  /** Scale width and row height, px. */
  sw: number;
  sh: number;
  /** Which ramp a given scale is painted in. */
  pick: (id: number, s: Sample) => readonly Color[];
  crisp?: number;
  lift?: number;
  /** Turn the lattice so the scale tips point this far round from straight down (radians). */
  rot?: number;
}

/**
 * Hide covered in overlapping scales. Each scale is a little dome of its own:
 * lit on its upper-left shoulder, dark where it tucks under the next, and
 * every one a slightly different value so no two read the same.
 */
export function scaly(o: ScaleOpts): Material {
  const rc = Math.cos(o.rot ?? 0);
  const rs = Math.sin(o.rot ?? 0);
  return (s) => {
    scaleAt(s.u * rc + s.v * rs, -s.u * rs + s.v * rc, o.sw, o.sh);
    let v = daylight(s) + (o.lift ?? 0);
    if (scale.id < 0) return tone(o.pick(0, s), v - 0.3, s.x, s.y, 4);
    const h = 1 - Math.hypot(scale.dx + 0.28, (scale.dy - 0.48) * 1.5);
    v += 0.15 * h - 0.03 + ((scale.id % 7) - 3) * 0.012;
    // The row above throws a little shadow on the crown; the free rim turns away.
    if (scale.dy < 0.2) v -= 0.1;
    if (scale.q > 0.74) v -= 0.2 + 0.1 * Math.max(0, scale.dx);
    return tone(o.pick(scale.id, s), v, s.x, s.y, o.crisp ?? 4);
  };
}

const LEVELS = 10;
const MAX = 14;

/**
 * A full-frame painting with a memory of how much firelight each pixel can
 * take. It is painted once, in daylight colours, and then sealed: every
 * pixel falls to its moonlit colour, and the firelight that brings the warm
 * colour back is laid over a copy every frame, as strongly as the oven burns.
 */
export class Canvas {
  readonly buf: PixelBuffer;
  readonly glow: Float32Array;
  /** 1 where firelight is added (dark stone glowing), 0 where it tints (pale hide warming). */
  readonly hot: Uint8Array;
  /** 1 where the colour is already a night colour (the sky), and is left alone when the canvas is sealed. */
  readonly final: Uint8Array;

  constructor(
    readonly w: number,
    readonly h: number,
  ) {
    this.buf = new PixelBuffer(w, h);
    this.glow = new Float32Array(w * h);
    this.hot = new Uint8Array(w * h);
    this.final = new Uint8Array(w * h);
  }

  index(x: number, y: number): number {
    return x < 0 || y < 0 || x >= this.w || y >= this.h ? -1 : y * this.w + x;
  }

  has(x: number, y: number): boolean {
    const i = this.index(x, y);
    return i >= 0 && this.buf.data[i] !== TRANSPARENT;
  }

  put(x: number, y: number, c: Color, glow = 0, hot = 0): void {
    const i = this.index(x, y);
    if (i < 0) return;
    this.buf.data[i] = c;
    this.glow[i] = glow;
    this.hot[i] = hot;
    this.final[i] = 0;
  }

  /** Write a colour that is already as it should look at night. */
  putFinal(x: number, y: number, c: Color): void {
    const i = this.index(x, y);
    if (i < 0) return;
    this.buf.data[i] = c;
    this.glow[i] = 0;
    this.final[i] = 1;
  }

  /**
   * Night falls. Returns the firelight for this canvas (which remembers the
   * daytime colours), and leaves the painting itself moonlit.
   */
  seal(): Firelight {
    const light = new Firelight(this);
    const d = this.buf.data;
    for (let i = 0; i < d.length; i++) if (d[i] !== TRANSPARENT && !this.final[i]) d[i] = night(d[i]);
    return light;
  }

  /** Paint a form with a material. `warmth` scales the firelight it takes (0 for none). */
  shade(f: Form, mat: Material, warmth = 1): void {
    each(f, (s) => {
      const i = this.index(s.x, s.y);
      if (i < 0) return;
      this.buf.data[i] = mat(s);
      this.glow[i] = warmth > 0 ? hearthOn(s) * warmth : 0;
      this.hot[i] = 0;
      this.final[i] = 0;
    });
  }

  flat(m: Mask, c: Color | ((x: number, y: number) => Color), glow = 0): void {
    m.forEach((x, y) => this.put(x, y, typeof c === 'number' ? c : c(x, y), glow));
  }

  /** Darken the edge of `m` where it lies on paint: the line where one form meets another. */
  crease(m: Mask, k = 0.4, ink: Color = P.ink): void {
    const marks: number[] = [];
    const lies = (x: number, y: number) => !m.has(x, y) && this.has(x, y);
    m.forEach((x, y) => {
      if (!m.isEdge(x, y)) return;
      const i = this.index(x, y);
      if (i < 0 || this.buf.data[i] === TRANSPARENT) return;
      if (lies(x - 1, y) || lies(x + 1, y) || lies(x, y - 1) || lies(x, y + 1)) marks.push(i);
    });
    for (const i of marks) this.buf.data[i] = mix(this.buf.data[i], ink, k);
  }

  /**
   * Throw the shadow of `m` onto whatever is already painted, displaced by
   * (dx, dy), with a dithered penumbra `soft` pixels wide. Call before
   * painting the thing that casts it.
   */
  shadow(m: Mask, dx: number, dy: number, k = 0.5, soft = 3): void {
    for (let y = m.y0 + dy - soft; y < m.y0 + m.h + dy + soft; y++)
      for (let x = m.x0 + dx - soft; x < m.x0 + m.w + dx + soft; x++) {
        const i = this.index(x, y);
        if (i < 0 || this.buf.data[i] === TRANSPARENT) continue;
        let depth = 0;
        if (m.has(x - dx, y - dy)) {
          depth = 1;
          for (let r = 1; r <= soft; r++) {
            if (!m.has(x - dx - r, y - dy) || !m.has(x - dx + r, y - dy) || !m.has(x - dx, y - dy - r) || !m.has(x - dx, y - dy + r)) {
              depth = (r - 0.5) / soft;
              break;
            }
          }
        }
        if (depth <= 0 || depth < bayer(x, y) * 0.999) continue;
        this.buf.data[i] = shaded(this.buf.data[i], k);
        this.glow[i] *= 0.85;
      }
  }

  /** Ink the outer silhouette: a ring of darkened local colour, as the reference is drawn. */
  outline(k = 0.6): void {
    const { w, h } = this;
    const d = this.buf.data;
    const marks: Array<[number, Color, number]> = [];
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        const i = y * w + x;
        if (d[i] !== TRANSPARENT) continue;
        const j = x > 0 && d[i - 1] ? i - 1 : x < w - 1 && d[i + 1] ? i + 1 : y > 0 && d[i - w] ? i - w : y < h - 1 && d[i + w] ? i + w : -1;
        if (j >= 0) marks.push([i, mix(d[j], P.ink, k), j]);
      }
    for (const [i, c, j] of marks) {
      d[i] = c;
      this.glow[i] = this.glow[j] * 0.6;
      this.hot[i] = this.hot[j];
    }
  }
}

/**
 * The firelight on a canvas, ready to be laid over a copy of it each frame.
 * Built from the canvas while it still holds its daylight colours.
 * Light is snapped to a few levels through the dither, and every level's
 * colour is worked out up front, so a frame is a table lookup per lit pixel.
 */
export class Firelight {
  private idx: Int32Array;
  private k: Float32Array;
  private thr: Float32Array;
  private table: Uint32Array;

  constructor(cv: Canvas, min = 0.02) {
    const idx: number[] = [];
    const k: number[] = [];
    const thr: number[] = [];
    const table: number[] = [];
    const d = cv.buf.data;
    for (let i = 0; i < d.length; i++) {
      if (cv.glow[i] <= min || d[i] === TRANSPARENT) continue;
      idx.push(i);
      k.push(cv.glow[i] * LEVELS);
      thr.push(bayer(i % cv.w, Math.floor(i / cv.w)));
      const c = d[i];
      const lit = cv.hot[i] ? rgb(R(c) * 0.6 + 255, G(c) * 0.6 + 122, B(c) * 0.4 + 30) : firelit(c);
      const dark = night(c);
      for (let q = 0; q <= MAX; q++) table.push(mix(dark, lit, Math.min(1, q / LEVELS)));
    }
    this.idx = Int32Array.from(idx);
    this.k = Float32Array.from(k);
    this.thr = Float32Array.from(thr);
    this.table = Uint32Array.from(table);
  }

  apply(d: Uint32Array, strength: number): void {
    const n = this.idx.length;
    const S = MAX + 1;
    for (let j = 0; j < n; j++) {
      let q = Math.floor(this.k[j] * strength + this.thr[j]);
      if (q <= 0) continue;
      if (q > MAX) q = MAX;
      d[this.idx[j]] = this.table[j * S + q];
    }
  }
}
