import { type Color } from './color';
import { bayer } from './dither';
import type { Mask } from './mask';
import { clamp } from './math';

/**
 * Volume shading for big organic forms. A chamfer distance field inside the
 * mask stands in for height: the rim falls away, the middle faces us. Its
 * gradient gives a surface normal per pixel, which is lit and then snapped
 * to a hand-picked tone ramp through the ordered dither.
 */
export interface Normal {
  x: number;
  y: number;
  /** Surface normal, unit length, z toward the viewer. */
  nx: number;
  ny: number;
  nz: number;
  /** Distance in from the silhouette, in pixels. */
  d: number;
}

/** Chamfer distance (1, √2) from each mask pixel to the nearest outside pixel. */
export function distanceField(m: Mask): Float32Array {
  const { w, h, bits } = m;
  const INF = 1e6;
  const d = new Float32Array(w * h);
  for (let i = 0; i < w * h; i++) d[i] = bits[i] ? INF : 0;
  const at = (x: number, y: number) => (x < 0 || y < 0 || x >= w || y >= h ? 0 : d[y * w + x]);
  const D = Math.SQRT2;
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      if (!bits[i]) continue;
      d[i] = Math.min(d[i], at(x - 1, y) + 1, at(x, y - 1) + 1, at(x - 1, y - 1) + D, at(x + 1, y - 1) + D);
    }
  for (let y = h - 1; y >= 0; y--)
    for (let x = w - 1; x >= 0; x--) {
      const i = y * w + x;
      if (!bits[i]) continue;
      d[i] = Math.min(d[i], at(x + 1, y) + 1, at(x, y + 1) + 1, at(x + 1, y + 1) + D, at(x - 1, y + 1) + D);
    }
  return d;
}

/**
 * Visit every pixel of `m` with a normal derived from its distance field.
 * `depth` is how far in (px) the surface takes to turn to face the viewer;
 * bigger is flatter and rounder.
 */
export function forNormals(m: Mask, depth: number, fn: (n: Normal) => void): void {
  const d = distanceField(m);
  const { w, h, x0, y0 } = m;
  // Height profile: a quarter circle from the rim to `depth`.
  const ht = (v: number) => {
    const k = clamp(v / depth);
    return Math.sqrt(1 - (1 - k) * (1 - k)) * depth;
  };
  const H = (x: number, y: number) => (x < 0 || y < 0 || x >= w || y >= h ? 0 : ht(d[y * w + x]));
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      if (!m.bits[i]) continue;
      const gx = (H(x + 1, y) - H(x - 1, y)) * 0.5;
      const gy = (H(x, y + 1) - H(x, y - 1)) * 0.5;
      // Normal of the height field z = H(x, y).
      let nx = -gx;
      let ny = -gy;
      let nz = 1;
      const l = Math.hypot(nx, ny, nz);
      nx /= l;
      ny /= l;
      nz /= l;
      fn({ x: x + x0, y: y + y0, nx, ny, nz, d: d[i] });
    }
}

/**
 * Snap a 0..1 value onto a tone ramp. Only a narrow band around each step is
 * dithered (`crisp` > 1 narrows it), so tones form clean clusters instead of
 * an all-over screen.
 */
export function tone(ramp: readonly Color[], v: number, x: number, y: number, crisp = 4): Color {
  const f = clamp(v) * (ramp.length - 1);
  let i = Math.floor(f);
  const fr = clamp((f - i - 0.5) * crisp + 0.5);
  if (fr > bayer(x, y)) i++;
  return ramp[Math.min(ramp.length - 1, i)];
}

export type Vec3 = readonly [number, number, number];

export function norm3(v: Vec3): Vec3 {
  const l = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / l, v[1] / l, v[2] / l];
}

export function lambert(n: Normal, l: Vec3): number {
  return Math.max(0, n.nx * l[0] + n.ny * l[1] + n.nz * l[2]);
}
