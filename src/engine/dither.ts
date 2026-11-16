import { type Color, mix } from './color';

// 4×4 ordered (Bayer) matrix. Ordered dithering is the pixel-art stand-in for
// the broken colour of impressionist brushwork: two flat tones, interleaved.
const BAYER4 = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];

/** Threshold in (0,1) for screen pixel (x, y). */
export function bayer(x: number, y: number): number {
  return (BAYER4[((y & 3) << 2) | (x & 3)] + 0.5) / 16;
}

/**
 * Dithered, quantised blend. `k` is snapped to `levels` flat tones and the
 * remainder is resolved by the Bayer threshold, so gradients read as bands of
 * crisp texture instead of smooth airbrush.
 */
export function dmix(a: Color, b: Color, k: number, x: number, y: number, levels = 4): Color {
  if (k <= 0) return a;
  if (k >= 1) return b;
  const l = k * levels;
  let q = Math.floor(l);
  if (l - q > bayer(x, y)) q++;
  return q === 0 ? a : mix(a, b, q / levels);
}

/** True with probability `k`, decided by the dither pattern (spatially even, temporally stable). */
export function dpass(k: number, x: number, y: number): boolean {
  return k > bayer(x, y);
}
