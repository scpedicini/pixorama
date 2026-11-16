import type { PixelBuffer } from './buffer';
import { type Color, mix, type Ramp, TRANSPARENT } from './color';

export type Pt = readonly [number, number];
/** A point on a tapered stroke: x, y, radius. */
export type StrokePt = readonly [number, number, number];

/**
 * A 1-bit raster of a shape, sampled at pixel centres. Shapes are rasterised
 * to masks first so they can be shaded from their own silhouette (pixels near
 * the edge facing the light get the highlight tone, and so on).
 */
export class Mask {
  constructor(
    readonly x0: number,
    readonly y0: number,
    readonly w: number,
    readonly h: number,
    readonly bits: Uint8Array = new Uint8Array(Math.max(0, w * h)),
  ) {}

  has(x: number, y: number): boolean {
    x -= this.x0;
    y -= this.y0;
    if (x < 0 || y < 0 || x >= this.w || y >= this.h) return false;
    return this.bits[y * this.w + x] === 1;
  }

  get empty(): boolean {
    return !this.bits.includes(1);
  }

  forEach(fn: (x: number, y: number) => void): void {
    for (let j = 0; j < this.h; j++)
      for (let i = 0; i < this.w; i++) if (this.bits[j * this.w + i]) fn(i + this.x0, j + this.y0);
  }

  /** Inside the mask with at least one 4-neighbour outside. */
  isEdge(x: number, y: number): boolean {
    return this.has(x, y) && (!this.has(x - 1, y) || !this.has(x + 1, y) || !this.has(x, y - 1) || !this.has(x, y + 1));
  }

  union(o: Mask): Mask {
    if (o.w <= 0 || o.h <= 0) return this;
    if (this.w <= 0 || this.h <= 0) return o;
    const x0 = Math.min(this.x0, o.x0);
    const y0 = Math.min(this.y0, o.y0);
    const x1 = Math.max(this.x0 + this.w, o.x0 + o.w);
    const y1 = Math.max(this.y0 + this.h, o.y0 + o.h);
    const m = new Mask(x0, y0, x1 - x0, y1 - y0);
    for (const src of [this, o])
      src.forEach((x, y) => {
        m.bits[(y - y0) * m.w + (x - x0)] = 1;
      });
    return m;
  }

  /** Remove the pixels of `o` from this mask. */
  subtract(o: Mask): Mask {
    const m = new Mask(this.x0, this.y0, this.w, this.h, this.bits.slice());
    o.forEach((x, y) => {
      const i = x - m.x0;
      const j = y - m.y0;
      if (i >= 0 && j >= 0 && i < m.w && j < m.h) m.bits[j * m.w + i] = 0;
    });
    return m;
  }

  /** Keep only pixels of this mask that are also in `o`. */
  intersect(o: Mask): Mask {
    const m = new Mask(this.x0, this.y0, this.w, this.h);
    this.forEach((x, y) => {
      if (o.has(x, y)) m.bits[(y - m.y0) * m.w + (x - m.x0)] = 1;
    });
    return m;
  }

  /** Rasterise a predicate evaluated at pixel centres over an inclusive integer box. */
  static fromFn(minX: number, minY: number, maxX: number, maxY: number, fn: (cx: number, cy: number) => boolean): Mask {
    minX = Math.floor(minX);
    minY = Math.floor(minY);
    maxX = Math.ceil(maxX);
    maxY = Math.ceil(maxY);
    const m = new Mask(minX, minY, maxX - minX + 1, maxY - minY + 1);
    for (let y = minY; y <= maxY; y++)
      for (let x = minX; x <= maxX; x++) if (fn(x + 0.5, y + 0.5)) m.bits[(y - minY) * m.w + (x - minX)] = 1;
    return m;
  }

  static ellipse(cx: number, cy: number, rx: number, ry: number, rot = 0): Mask {
    const c = Math.cos(rot);
    const s = Math.sin(rot);
    const r = Math.max(rx, ry) + 1;
    const m = Mask.fromFn(cx - r, cy - r, cx + r, cy + r, (px, py) => {
      const dx = px - cx;
      const dy = py - cy;
      const u = (dx * c + dy * s) / rx;
      const v = (-dx * s + dy * c) / ry;
      return u * u + v * v <= 1.02;
    });
    return m.empty ? Mask.dot(cx, cy) : m;
  }

  static dot(x: number, y: number): Mask {
    const m = new Mask(Math.floor(x), Math.floor(y), 1, 1);
    m.bits[0] = 1;
    return m;
  }

  static rect(x: number, y: number, w: number, h: number): Mask {
    const m = new Mask(Math.round(x), Math.round(y), Math.round(w), Math.round(h));
    m.bits.fill(1);
    return m;
  }

  /** Even-odd scanline fill of a polygon. */
  static poly(pts: readonly Pt[]): Mask {
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const [x, y] of pts) {
      minX = Math.min(minX, x);
      minY = Math.min(minY, y);
      maxX = Math.max(maxX, x);
      maxY = Math.max(maxY, y);
    }
    const m = Mask.fromFn(minX, minY, maxX, maxY, (px, py) => {
      let inside = false;
      for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
        const [xi, yi] = pts[i];
        const [xj, yj] = pts[j];
        if (yi > py !== yj > py && px < ((xj - xi) * (py - yi)) / (yj - yi) + xi) inside = !inside;
      }
      return inside;
    });
    return m;
  }

  /** Tapered capsule from (x0,y0,r0) to (x1,y1,r1). */
  static capsule(x0: number, y0: number, x1: number, y1: number, r0: number, r1: number): Mask {
    const r = Math.max(r0, r1) + 1;
    const dx = x1 - x0;
    const dy = y1 - y0;
    const len2 = dx * dx + dy * dy || 1e-6;
    return Mask.fromFn(Math.min(x0, x1) - r, Math.min(y0, y1) - r, Math.max(x0, x1) + r, Math.max(y0, y1) + r, (px, py) => {
      const k = Math.max(0, Math.min(1, ((px - x0) * dx + (py - y0) * dy) / len2));
      const qx = x0 + dx * k - px;
      const qy = y0 + dy * k - py;
      const rr = r0 + (r1 - r0) * k + 0.2;
      return qx * qx + qy * qy <= rr * rr;
    });
  }

  /** Union of tapered capsules through a polyline of [x, y, r] points. */
  static stroke(pts: readonly StrokePt[]): Mask {
    let m = new Mask(0, 0, 0, 0);
    if (pts.length === 1) return Mask.ellipse(pts[0][0], pts[0][1], pts[0][2], pts[0][2]);
    for (let i = 1; i < pts.length; i++) {
      const a = pts[i - 1];
      const b = pts[i];
      m = m.union(Mask.capsule(a[0], a[1], b[0], b[1], a[2], b[2]));
    }
    return m;
  }
}

/** Sample a quadratic bezier as a tapered stroke. */
export function curve(
  x0: number,
  y0: number,
  cx: number,
  cy: number,
  x1: number,
  y1: number,
  r0: number,
  r1: number,
  steps = 8,
): StrokePt[] {
  const out: StrokePt[] = [];
  for (let i = 0; i <= steps; i++) {
    const k = i / steps;
    const a = (1 - k) * (1 - k);
    const b = 2 * (1 - k) * k;
    const c = k * k;
    out.push([a * x0 + b * cx + c * x1, a * y0 + b * cy + c * y1, r0 + (r1 - r0) * k]);
  }
  return out;
}

export type Style = Color | Ramp;

export interface PaintOpts {
  /** Direction toward the light, in whole pixels. Default up-left. */
  light?: Pt;
  /** How far in from the shadow-side edge the shadow tone reaches. */
  shadow?: number;
  /** Draw a darker inner line where this shape overlaps something already painted. */
  ink?: Color | false;
}

export const INK: Color = 0xff1e2224 >>> 0; // abgr: deep blue-black

/**
 * Fill a mask with a flat colour or a 3-tone ramp shaded from the mask's own silhouette.
 */
export function paint(buf: PixelBuffer, m: Mask, style: Style, opts: PaintOpts = {}): void {
  const [lx, ly] = opts.light ?? [-1, -1];
  const sd = opts.shadow ?? 2;
  const ink = opts.ink === undefined ? INK : opts.ink;
  const isRamp = typeof style !== 'number';
  const mid = isRamp ? style.mid : style;
  const inkC = ink === false ? 0 : mix(mid, ink, 0.62);
  // Inner ink must look at the buffer as it was *before* this shape, so gather first.
  const inner: Array<[number, number]> = [];
  if (ink !== false) {
    m.forEach((x, y) => {
      if (!m.isEdge(x, y)) return;
      const out =
        (!m.has(x - 1, y) && buf.get(x - 1, y) !== TRANSPARENT) ||
        (!m.has(x + 1, y) && buf.get(x + 1, y) !== TRANSPARENT) ||
        (!m.has(x, y - 1) && buf.get(x, y - 1) !== TRANSPARENT) ||
        (!m.has(x, y + 1) && buf.get(x, y + 1) !== TRANSPARENT);
      if (out) inner.push([x, y]);
    });
  }
  m.forEach((x, y) => {
    let c = mid;
    if (isRamp) {
      let shadowed = false;
      for (let d = 1; d <= sd; d++) {
        if (!m.has(x - lx * d, y - ly * d)) {
          shadowed = true;
          break;
        }
      }
      if (shadowed) c = style.lo;
      else if (!m.has(x + lx, y + ly)) c = style.hi;
    }
    buf.set(x, y, c);
  });
  for (const [x, y] of inner) buf.set(x, y, inkC);
}

/**
 * Silhouette outline for a sprite buffer: every transparent pixel touching an
 * opaque one becomes a darkened version of that neighbour (a soft "selout"
 * that reads like the ink line of the reference paintings).
 */
export function outline(buf: PixelBuffer, ink: Color = INK, k = 0.78): void {
  const marks: Array<[number, number, Color]> = [];
  const { w, h, data } = buf;
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      if (data[y * w + x] !== TRANSPARENT) continue;
      const n =
        (x > 0 && data[y * w + x - 1]) ||
        (x < w - 1 && data[y * w + x + 1]) ||
        (y > 0 && data[(y - 1) * w + x]) ||
        (y < h - 1 && data[(y + 1) * w + x]) ||
        0;
      if (n) marks.push([x, y, mix(n, ink, k)]);
    }
  for (const [x, y, c] of marks) data[y * w + x] = c;
}

/** Tint the edge pixels of a sprite that face a light source (warm rim light). */
export function rim(buf: PixelBuffer, light: Color, dir: Pt, k: number): void {
  if (k <= 0) return;
  const [dx, dy] = dir;
  const { w, h, data } = buf;
  const marks: number[] = [];
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const c = data[y * w + x];
      if (c === TRANSPARENT) continue;
      // Skip the outline itself: it's the outermost ring, so look one further in.
      const nx = x + dx;
      const ny = y + dy;
      const nx2 = x + dx * 2;
      const ny2 = y + dy * 2;
      const n1 = nx < 0 || ny < 0 || nx >= w || ny >= h ? 0 : data[ny * w + nx];
      const n2 = nx2 < 0 || ny2 < 0 || nx2 >= w || ny2 >= h ? 0 : data[ny2 * w + nx2];
      if (n1 !== TRANSPARENT && n2 === TRANSPARENT) marks.push(y * w + x);
    }
  for (const i of marks) data[i] = mix(data[i], light, k);
}
