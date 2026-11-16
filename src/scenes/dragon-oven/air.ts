import type { PixelBuffer } from '../../engine/buffer';
import { type Color, mix } from '../../engine/color';
import { clamp, fract, TAU } from '../../engine/math';
import { rand } from '../../engine/rng';
import { BELLY, DRAGON_FLOOR, H, MELT, W } from './layout';
import { P } from './palette';
import { cyc, LOOP, OFFER, since } from './timing';

/** How hot the air is at (x, y): 1 at the hearth mouth, fading over ~90 px. */
export function heatAt(x: number, y: number): number {
  const dx = (x - BELLY.x) / 1.1;
  const dy = (y - BELLY.y) * (y < BELLY.y ? 0.7 : 1.2);
  return clamp(1.25 - Math.hypot(dx, dy) / 72);
}

export interface FlakeLayer {
  count: number;
  /** Falls per loop (integer range): sets speed. */
  nMin: number;
  nMax: number;
  size: 1 | 2;
  alpha: number;
  sway: number;
  seed: number;
}

export const SNOW_FAR: FlakeLayer = { count: 170, nMin: 3, nMax: 4, size: 1, alpha: 0.45, sway: 4, seed: 1 };
export const SNOW_MID: FlakeLayer = { count: 90, nMin: 4, nMax: 6, size: 1, alpha: 0.8, sway: 7, seed: 2 };
export const SNOW_NEAR: FlakeLayer = { count: 26, nMin: 6, nMax: 8, size: 2, alpha: 0.9, sway: 12, seed: 3 };

/**
 * Snow, stateless: flake i falls `n` whole times per loop, each fall from a
 * fresh hashed column, swaying as it goes. Near the hearth it never lands:
 * it flashes to steam and is gone.
 */
export function drawSnow(out: PixelBuffer, t: number, L: FlakeLayer, heat: number): void {
  for (let i = 0; i < L.count; i++) {
    const n = L.nMin + Math.floor(rand(i, L.seed, 1) * (L.nMax - L.nMin + 1));
    const u = (t * n) / LOOP + rand(i, L.seed, 2);
    const fall = Math.floor(u) % n;
    const p = fract(u);
    const x0 = rand(i, fall, L.seed, 3) * (W + 60) - 30;
    const y = -4 + p * (H + 8);
    const x = x0 + Math.sin(TAU * (p * 2 + rand(i, L.seed, 4))) * L.sway - p * 18;
    const h = heatAt(x, y) * heat;
    if (h > 0.85) continue;
    const xi = Math.round(x);
    const yi = Math.round(y);
    if (h > 0.6) {
      // Melting: a wisp of steam where the flake was.
      out.blend(xi, yi, P.steam, (0.85 - h) * 1.6);
      out.blend(xi, yi - 1, P.steam, (0.85 - h) * 0.8);
      continue;
    }
    const c: Color = mix(P.flake, P.snowWarm, clamp(h * 1.4));
    out.blend(xi, yi, c, L.alpha);
    if (L.size === 2) {
      out.blend(xi + 1, yi, c, L.alpha * 0.7);
      out.blend(xi, yi + 1, c, L.alpha * 0.7);
      out.blend(xi + 1, yi + 1, c, L.alpha * 0.4);
    }
  }
}

/**
 * Sparks leaving the belly, coiling upward in widening helices (a
 * Cyclophorus spire drawn in fire), then a fountain of them when it roars.
 */
export function drawEmbers(out: PixelBuffer, t: number, heat: number): void {
  const N = 34;
  for (let i = 0; i < N; i++) {
    const n = 3 + Math.floor(rand(i, 51) * 4);
    const u = (t * n) / LOOP + rand(i, 52);
    const c = Math.floor(u) % n;
    const p = fract(u);
    const life = 0.55 + rand(i, c, 53) * 0.45;
    if (p > life) continue;
    const k = p / life;
    const x0 = BELLY.x + (rand(i, c, 54) - 0.5) * BELLY.rx * 1.4;
    const y0 = BELLY.y - 4 + (rand(i, c, 55) - 0.5) * 30;
    const ph = rand(i, c, 56) * TAU;
    const coil = Math.sin(k * TAU * 1.7 + ph) * (2 + k * 14);
    const x = x0 + coil + k * 10;
    const y = y0 - k * (120 + rand(i, c, 57) * 70);
    drawSpark(out, x, y, k, Math.min(1, heat));
  }
  // The roar: a fountain of sparks thrown up and out of the belly.
  const d = since(t, OFFER.flare);
  if (d < 3.6) {
    for (let i = 0; i < 110; i++) {
      const a = -Math.PI / 2 + (rand(i, 61) - 0.5) * 2.6;
      const v = 90 + rand(i, 62) * 150;
      const delay = rand(i, 63) * 0.6;
      const s = d - delay;
      if (s < 0) continue;
      const life = 1.4 + rand(i, 64) * 1.6;
      if (s > life) continue;
      const x = BELLY.x + (rand(i, 65) - 0.5) * 50 + Math.cos(a) * v * s;
      const y = BELLY.y - 20 + Math.sin(a) * v * s + 55 * s * s;
      drawSpark(out, x, y, s / life, 1, i % 3 === 0);
    }
  }
}

function drawSpark(out: PixelBuffer, x: number, y: number, k: number, heat: number, big = false): void {
  const c = k < 0.25 ? P.fire7 : k < 0.5 ? P.fire6 : k < 0.75 ? P.fire5 : P.fire4;
  const a = Math.min(1, (1 - k * k) * (0.75 + 0.4 * heat));
  const xi = Math.round(x);
  const yi = Math.round(y);
  out.blend(xi, yi, c, a);
  out.blend(xi, yi + 1, P.fire4, a * 0.55);
  if (big || k < 0.4) {
    // A little cross of glow round the hottest sparks.
    out.blend(xi - 1, yi, P.fire4, a * 0.35);
    out.blend(xi + 1, yi, P.fire4, a * 0.35);
    out.blend(xi, yi - 1, P.fire5, a * 0.35);
  }
}

/** Steam off the line where the meltwater meets the snow: soft wisps that curl up and thin out. */
export function drawSteam(out: PixelBuffer, t: number, heat: number): void {
  const spots = [
    [MELT.x - MELT.rx + 16, DRAGON_FLOOR + 8],
    [MELT.x - 50, DRAGON_FLOOR + 17],
    [MELT.x + 52, DRAGON_FLOOR + 15],
    [MELT.x + MELT.rx - 20, DRAGON_FLOOR + 6],
  ] as const;
  spots.forEach(([sx, sy], j) => {
    for (let i = 0; i < 5; i++) {
      const p = cyc(t, 4, i / 5 + j * 0.13);
      const r = 1.5 + p * 5;
      const x = sx + Math.sin(p * 5 + j + i) * 3 + p * 10;
      const y = sy - p * 42;
      const a = (0.16 + 0.06 * heat) * Math.sin(p * Math.PI);
      const rr = Math.ceil(r);
      for (let dy = -rr; dy <= rr; dy++)
        for (let dx = -rr; dx <= rr; dx++) {
          const q = (dx * dx + dy * dy) / (r * r);
          if (q > 1) continue;
          out.blend(Math.round(x + dx), Math.round(y + dy), P.steam, a * (1 - q));
        }
    }
  });
}
