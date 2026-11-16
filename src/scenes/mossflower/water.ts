import type { PixelBuffer } from '../../engine/buffer';
import { add, type Color, mix, scale } from '../../engine/color';
import { bayer, dmix } from '../../engine/dither';
import { TAU } from '../../engine/math';
import { cyc } from './timing';
import { noise2 } from '../../engine/rng';
import type { Light } from '../../fx/light';
import type { Ground } from './ground';
import { W } from './layout';
import { P } from './palette';

/**
 * Hassam's wet avenues: every water pixel shows the scene above it, mirrored
 * about its far shore, slightly compressed and shivered sideways by ripples,
 * then tinted toward the water's grey-green. Bright lamps add long vertical
 * streaks of broken colour, the most "impressionist" thing in the picture.
 */
export function drawWater(buf: PixelBuffer, t: number, ground: Ground, lights: readonly Light[]): void {
  const d = buf.data;
  // Only repaint water nobody is standing in front of: anything drawn over the
  // pond since the ground layer (a hedgehog on a puddle) keeps its pixels.
  const base = ground.buf.data;
  const covered = ground.covered;
  const ph = cyc(t, 16);
  const ph2 = cyc(t, 5);
  const idx = ground.waterIdx;
  for (let n = 0; n < idx.length; n++) {
    {
      const i = idx[n];
      if (d[i] !== base[i]) {
        covered[i] = 1;
        continue;
      }
      covered[i] = 0;
      const x = i % W;
      const y = (i / W) | 0;
      const s = ground.shore[i];
      const dy = y - s;
      const wob = Math.sin(y * 1.3 + TAU * ph + x * 0.05) * (0.6 + dy * 0.05) + Math.sin(y * 0.4 - TAU * ph2) * 0.8;
      const sx = Math.max(0, Math.min(W - 1, Math.round(x + wob)));
      const sy = Math.max(0, Math.round(s - 1 - dy * 1.7));
      let src = d[sy * W + sx];
      if (src === 0 || ground.water[sy * W + sx]) src = P.skyLow;
      // Reflections are darker and greener than what they reflect; deeper = darker.
      let c: Color = mix(src, P.water, 0.38);
      c = scale(c, 0.9 - Math.min(0.12, dy * 0.004));
      // Near shore: a sliver of bright sky sheen.
      if (dy === 0) c = mix(c, P.waterHi, 0.35);
      // Drifting glints (wind-ruffled patches).
      // Noise tiles every 72 units in x and slides one tile per loop: seamless.
      const g = noise2(x / 9 + cyc(t, 1) * 72, y / 1.6, 5, 72);
      if (g > 0.72) c = dmix(c, P.waterHi, (g - 0.72) * 2.2, x, y, 2);
      d[i] = c;
    }
  }
  // Lamp streaks.
  for (const L of lights) {
    if (!L.k || L.r < 20) continue;
    streak(buf, t, ground, L, covered);
  }
}

function streak(buf: PixelBuffer, t: number, ground: Ground, L: Light, covered: Uint8Array): void {
  const d = buf.data;
  const xs = Math.round(L.x);
  for (let x = xs - 8; x <= xs + 8; x++) {
    if (x < 0 || x >= W) continue;
    for (let y = 0; y < buf.h; y++) {
      const i = y * W + x;
      if (!ground.water[i] || covered[i]) continue;
      const dy = y - ground.shore[i];
      // Broken dashes: each row of the streak shimmers independently.
      const wob = Math.sin(y * 2.1 + TAU * cyc(t, 24, x * 0.03)) * 1.6 + Math.sin(y * 0.7 - TAU * cyc(t, 7)) * 1.2;
      const half = 1.6 + dy * 0.09;
      const off = Math.abs(x - (L.x + wob)) / half;
      if (off > 1) continue;
      const dash = noise2(y * 0.9 - cyc(t, 12) * 32, x * 0.5, 77, 32);
      const k = (1 - off) * (0.75 + dash * 0.7) * L.k * 1.25 * Math.max(0.3, 1 - dy / 70);
      if (k < bayer(x, y) * 0.9) continue;
      d[i] = add(d[i], L.color, Math.min(0.85, k));
    }
  }
}
