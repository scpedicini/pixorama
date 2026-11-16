import type { PixelBuffer } from '../engine/buffer';
import type { Color } from '../engine/color';
import type { Loop } from '../engine/loop';
import { rand } from '../engine/rng';

/**
 * A water drop that swells at (x, y), lets go and falls `fall` px. Happens
 * `n` times per loop at a phase hashed from `seed`.
 */
export function drip(b: PixelBuffer, loop: Loop, t: number, x: number, y: number, fall: number, n: number, seed: number, col: Color): void {
  const p = loop.cyc(t, n, rand(seed, 1));
  const period = loop.seconds / n;
  const age = p * period;
  const swell = period * 0.75;
  if (age < swell) {
    if (age > swell * 0.4) b.blend(x, y, col, 0.6 + 0.4 * (age / swell));
    return;
  }
  const ft = age - swell;
  const yy = y + 0.5 * 600 * ft * ft;
  if (yy - y > fall) return;
  b.blend(x, yy, col, 0.85);
  b.blend(x, yy - 1, col, 0.45);
}
