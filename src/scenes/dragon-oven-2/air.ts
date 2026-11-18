import type { PixelBuffer } from '../../engine/buffer';
import { type Color, mix } from '../../engine/color';
import { dmix } from '../../engine/dither';
import { clamp, fract, TAU } from '../../engine/math';
import { rand } from '../../engine/rng';
import { drawSmoke } from '../../fx/smoke';
import { heaveAt } from './dragon';
import { HOLE, NOSTRIL, W } from './layout';
import { HEAT, night, P } from './palette';
import { BREATHS, clock, cyc, HICCUP, LOOP, since } from './timing';

/** Smoke by moonlight, and smoke lit from underneath by the oven. */
const SMOKE = night(P.smoke);
const SMOKE_LIT = mix(night(P.smoke), P.glow, 0.35);

/** A soft round puff, dithered into whatever is there. */
function puff(out: PixelBuffer, x: number, y: number, r: number, c: Color, a: number): void {
  const R = Math.ceil(r);
  for (let yy = -R; yy <= R; yy++)
    for (let xx = -R; xx <= R; xx++) {
      const q = (xx * xx + yy * yy) / (r * r);
      if (q > 1) continue;
      const sx = Math.round(x + xx);
      const sy = Math.round(y + yy);
      if (sx < 0 || sy < 0 || sx >= out.w || sy >= out.h) continue;
      const i = sy * out.w + sx;
      out.data[i] = dmix(out.data[i], c, a * (1 - q * 0.6), sx, sy, 4);
    }
}

/** Thin smoke off the top of the oven, leaning away downwind. */
export function drawOvenSmoke(out: PixelBuffer, t: number): void {
  drawSmoke(out, clock, t, HOLE.x - 14, HOLE.y - HOLE.ry - 4, { puffs: 6, cycles: 4, rise: 78, drift: 34, r0: 3, r1: 11, color: SMOKE_LIT, alpha: 0.34, seed: 2 });
  drawSmoke(out, clock, t, HOLE.x + 22, HOLE.y - HOLE.ry - 2, { puffs: 5, cycles: 4, rise: 64, drift: 28, r0: 2, r1: 9, color: SMOKE_LIT, alpha: 0.28, seed: 9 });
}

/**
 * The sleeper's breath: three small puffs from the nostril on every breath
 * out, and after the hiccup one perfect smoke ring. `b` is the heave of the
 * body, so the smoke leaves from wherever the nose has got to.
 */
export function drawBreath(out: PixelBuffer, t: number, b: number): void {
  const nx = NOSTRIL.x + 3;
  const ny = NOSTRIL.y - Math.round(heaveAt(NOSTRIL.x, NOSTRIL.y) * b);
  const ph = cyc(t, BREATHS);
  for (let j = 0; j < 3; j++) {
    const p = fract(ph - (0.5 + j * 0.1)) / 0.62;
    if (p >= 1) continue;
    const x = nx + p * (16 + j * 3) + Math.sin(p * 5 + j) * 1.5;
    const y = ny - p * p * (18 + j * 4);
    puff(out, x, y, 1.6 + Math.sqrt(p) * 5, SMOKE, 0.6 * Math.min(1, p * 8) * (1 - p) ** 1.2);
  }
  const d = since(t, HICCUP + 0.05);
  if (d < 3.2) {
    const p = d / 3.2;
    const cx = nx + 4 + d * 15 - p * p * 6;
    const cy = ny - d * 5;
    const r = 3 + Math.sqrt(p) * 9;
    const a = 0.8 * Math.min(1, d * 6) * (1 - p) ** 1.1;
    for (let i = 0; i < 44; i++) {
      const th = (i / 44) * TAU;
      // Seen a little from the side: an ellipse, thicker at the edges that face us.
      puff(out, cx + Math.cos(th) * r * 0.55, cy + Math.sin(th) * r, 1.1 + Math.abs(Math.sin(th)) * 0.5, SMOKE, a);
    }
  }
}

/**
 * Sparks. A few always drift up out of the coals; the belch throws a
 * fountain of them. Stateless: each spark's whole flight is a function of t.
 */
export function drawSparks(out: PixelBuffer, t: number, I: number): void {
  for (let i = 0; i < 46; i++) {
    const n = 3 + Math.floor(rand(i, 1) * 5);
    const p = fract((t * n) / LOOP + rand(i, 2));
    const life = Math.floor((t * n) / LOOP + rand(i, 2));
    const x0 = HOLE.x + (rand(i, life % n, 3) - 0.5) * 120;
    const y0 = HOLE.y + 10 + rand(i, life % n, 4) * 46;
    const x = x0 + Math.sin(TAU * (p * 1.5 + rand(i, 5))) * 7 + p * 16;
    const y = y0 - p * (70 + rand(i, 6) * 70);
    const a = (1 - p) * clamp(I);
    if (a < 0.15) continue;
    const c = p < 0.3 ? P.spark : p < 0.6 ? HEAT[7] : HEAT[5];
    out.blend(Math.round(x), Math.round(y), c, clamp(a * 1.4));
    if (p < 0.35) out.blend(Math.round(x), Math.round(y) + 1, HEAT[6], a * 0.6);
  }
  const d = since(t, HICCUP + 0.12);
  if (d < 2.6)
    for (let i = 0; i < 70; i++) {
      const ang = -Math.PI * (0.12 + 0.76 * rand(i, 11));
      const sp = 40 + rand(i, 12) * 120;
      const life = 0.9 + rand(i, 13) * 1.7;
      if (d > life) continue;
      const drag = 1 - Math.exp(-d * 1.8);
      const x = HOLE.x + (rand(i, 14) - 0.5) * 90 + Math.cos(ang) * sp * drag * 0.55 + d * 10;
      const y = HOLE.y - 20 + Math.sin(ang) * sp * drag * 0.55 + d * d * 9;
      const k = 1 - d / life;
      const c = k > 0.6 ? P.spark : k > 0.3 ? HEAT[7] : HEAT[5];
      out.blend(Math.round(x), Math.round(y), c, clamp(k * 1.6));
      if (k > 0.5) out.blend(Math.round(x) - 1, Math.round(y) + 1, HEAT[7], 0.5);
    }
}

interface Firefly {
  x: number;
  y: number;
  rx: number;
  ry: number;
  /** Whole circuits per loop each way, and whole blinks per loop. */
  nx: number;
  ny: number;
  blink: number;
  ph: number;
}

/** Fireflies: far more of them than the meadow needs, each wandering its own closed figure. */
const FIREFLIES: Firefly[] = Array.from({ length: 34 }, (_, i) => {
  // Thick over the flowers on the left, a scatter everywhere else, a few up by the sleeper's shoulder.
  const zone = i % 5;
  const x = zone < 2 ? 10 + rand(i, 21) * 240 : zone < 4 ? rand(i, 21) * W : 20 + rand(i, 21) * 130;
  const y = zone < 4 ? 272 + rand(i, 22) * 80 : 130 + rand(i, 22) * 120;
  return {
    x,
    y,
    rx: 10 + rand(i, 23) * 26,
    ry: 5 + rand(i, 24) * 12,
    nx: 1 + Math.floor(rand(i, 25) * 3),
    ny: 1 + Math.floor(rand(i, 26) * 4),
    blink: 5 + Math.floor(rand(i, 27) * 8),
    ph: rand(i, 28),
  };
});

/** Draw the fireflies: a point of cold green light that swells, throws a small halo, and goes out. */
export function drawFireflies(out: PixelBuffer, t: number): void {
  for (const f of FIREFLIES) {
    const glow = Math.max(0, Math.sin(TAU * (cyc(t, f.blink) + f.ph))) ** 1.5;
    if (glow < 0.08) continue;
    const x = Math.round(f.x + Math.sin(TAU * (cyc(t, f.nx) + f.ph)) * f.rx + Math.sin(TAU * cyc(t, 7, f.ph)) * 3);
    const y = Math.round(f.y + Math.sin(TAU * (cyc(t, f.ny) + f.ph * 2)) * f.ry + Math.sin(TAU * cyc(t, 11, f.ph)) * 2);
    if (x < 2 || x >= W - 2 || y < 2 || y >= out.h - 2) continue;
    out.blend(x, y, P.firefly, clamp(glow * 1.3));
    const halo = glow * 0.42;
    out.blend(x - 1, y, P.firefly, halo);
    out.blend(x + 1, y, P.firefly, halo);
    out.blend(x, y - 1, P.firefly, halo);
    out.blend(x, y + 1, P.firefly, halo);
    if (glow > 0.7) {
      const far = (glow - 0.7) * 0.5;
      out.blend(x - 2, y, P.firefly, far);
      out.blend(x + 2, y, P.firefly, far);
      out.blend(x, y - 2, P.firefly, far);
      out.blend(x, y + 2, P.firefly, far);
    }
  }
}
