import type { PixelBuffer } from '../engine/buffer';
import type { Color } from '../engine/color';
import { dmix } from '../engine/dither';
import type { Loop } from '../engine/loop';

export interface SmokeOpts {
  puffs: number;
  /** Cycles per loop of each puff (lifetime = loop.seconds / cycles). */
  cycles: number;
  rise: number;
  drift: number;
  r0: number;
  r1: number;
  color: Color;
  alpha: number;
  seed?: number;
}

/** A column of rising, swelling, fading puffs. Each puff is periodic, so the plume loops. */
export function drawSmoke(buf: PixelBuffer, loop: Loop, t: number, x: number, y: number, o: SmokeOpts): void {
  const seed = o.seed ?? 0;
  for (let j = 0; j < o.puffs; j++) {
    const p = loop.cyc(t, o.cycles, j / o.puffs + seed * 0.137);
    const life = loop.seconds / o.cycles;
    const curl = Math.sin(p * 5 + j * 1.7 + seed) * 2.5 * p;
    const px = x + o.drift * p * p + curl;
    const py = y - o.rise * p;
    const r = o.r0 + (o.r1 - o.r0) * Math.sqrt(p);
    const a = o.alpha * Math.min(1, p * (life * 2)) * Math.pow(1 - p, 1.3);
    if (a <= 0.02) continue;
    const rr = Math.ceil(r);
    for (let yy = -rr; yy <= rr; yy++)
      for (let xx = -rr; xx <= rr; xx++) {
        const dd = (xx * xx + yy * yy) / (r * r);
        if (dd > 1) continue;
        const sx = Math.round(px + xx);
        const sy = Math.round(py + yy);
        if (sx < 0 || sy < 0 || sx >= buf.w || sy >= buf.h) continue;
        const i = sy * buf.w + sx;
        if (buf.data[i] === 0) continue;
        buf.data[i] = dmix(buf.data[i], o.color, a * (1 - dd * 0.6), sx, sy, 3);
      }
  }
}
