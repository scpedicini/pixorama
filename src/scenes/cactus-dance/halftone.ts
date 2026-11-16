import type { Color } from '../../engine/color';

// A clustered-dot threshold matrix: partial tones grow as round dots from each
// cell's centre, like the printed halftone in the reference, rather than the
// even crosshatch of Bayer dithering. Alternate rows of cells are offset by
// half a cell so the dots sit on a 45° screen.
const CLUSTER = [12, 5, 6, 13, 4, 0, 1, 7, 11, 3, 2, 8, 15, 10, 9, 14];

/** Halftone threshold in (0, 1) for pixel (x, y). */
export function dot(x: number, y: number): number {
  const ox = ((y >> 2) & 1) * 2;
  return (CLUSTER[((y & 3) << 2) | ((x + ox) & 3)] + 0.5) / 16;
}

/** `b` where the halftone screen lets `k` through, `a` elsewhere. */
export function hmix(a: Color, b: Color, k: number, x: number, y: number): Color {
  return k > dot(x, y) ? b : a;
}
