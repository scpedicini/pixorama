/**
 * Stateless, deterministic hashing. The scene never uses Math.random(): every
 * "random" choice is a hash of stable ids, so a given loop time always renders
 * the same pixels.
 */

/** 32-bit integer hash (lowbias32). */
export function hash32(x: number): number {
  x = x | 0;
  x ^= x >>> 16;
  x = Math.imul(x, 0x7feb352d);
  x ^= x >>> 15;
  x = Math.imul(x, 0x846ca68b);
  x ^= x >>> 16;
  return x >>> 0;
}

/** Hash any number of integers into a float in [0, 1). */
export function rand(...ns: number[]): number {
  let h = 0x9e3779b9;
  for (const n of ns) h = hash32(h ^ (Math.imul(n | 0, 0x85ebca6b) + 0x632be5ab));
  return h / 4294967296;
}

/** Seeded sequential generator for building static layouts at startup. */
export class Rng {
  private s: number;
  constructor(seed: number) {
    this.s = hash32(seed) || 1;
  }
  next(): number {
    // mulberry32
    let t = (this.s = (this.s + 0x6d2b79f5) | 0);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  range(a: number, b: number): number {
    return a + (b - a) * this.next();
  }
  int(a: number, b: number): number {
    return Math.floor(this.range(a, b + 1));
  }
  pick<T>(xs: readonly T[]): T {
    return xs[Math.floor(this.next() * xs.length)];
  }
}

/** Smooth value noise in 1D, periodic with `period` (integer). */
export function noise1(x: number, seed: number, period = 1 << 20): number {
  const i = Math.floor(x);
  const f = x - i;
  const a = rand(((i % period) + period) % period, seed);
  const b = rand((((i + 1) % period) + period) % period, seed);
  const s = f * f * (3 - 2 * f);
  return a + (b - a) * s;
}

/** Smooth 2D value noise, periodic in x with `periodX`. */
export function noise2(x: number, y: number, seed: number, periodX = 1 << 20): number {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const wx = (n: number) => ((n % periodX) + periodX) % periodX;
  const a = rand(wx(ix), iy, seed);
  const b = rand(wx(ix + 1), iy, seed);
  const c = rand(wx(ix), iy + 1, seed);
  const d = rand(wx(ix + 1), iy + 1, seed);
  const sx = fx * fx * (3 - 2 * fx);
  const sy = fy * fy * (3 - 2 * fy);
  return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy;
}

/** Fractal (fbm) noise, periodic in x with `periodX` at the base octave. */
export function fbm2(x: number, y: number, seed: number, periodX: number, octaves = 3): number {
  let sum = 0;
  let amp = 0.5;
  let norm = 0;
  let px = periodX;
  for (let o = 0; o < octaves; o++) {
    sum += amp * noise2(x, y, seed + o * 101, px);
    norm += amp;
    amp *= 0.5;
    x *= 2;
    y *= 2;
    px *= 2;
  }
  return sum / norm;
}
