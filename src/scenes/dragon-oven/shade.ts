import type { PixelBuffer } from '../../engine/buffer';
import { type Color, mix } from '../../engine/color';
import { bayer } from '../../engine/dither';
import { clamp } from '../../engine/math';

// The generic volume-shading helpers now live in the engine (shared with other scenes).
export { distanceField, forNormals, lambert, type Normal, norm3, tone, type Vec3 } from '../../engine/shade';

/**
 * Overlapping, downward-pointing scales in rows. Returns −1 on the dark
 * lower edge of a scale, +1 on its sunlit crown, 0 in between. `sw`/`sh` are
 * the scale width and row height in pixels; `ox`/`oy` move the pattern with
 * the thing it is painted on.
 */
export function scaleAt(x: number, y: number, sw: number, sh: number, ox = 0, oy = 0): number {
  const px = x - ox + 0.5;
  const py = y - oy + 0.5;
  const row = Math.floor(py / sh);
  // Rows above are in front: test the one above first, then this one.
  for (const r of [row - 1, row]) {
    const shift = (r & 1) * sw * 0.5;
    const col = Math.floor((px - shift) / sw);
    for (const c of [col, col + 1, col - 1]) {
      const cx = (c + 0.5) * sw + shift;
      const cy = r * sh;
      const dx = (px - cx) / (sw * 0.56);
      const dy = (py - cy) / (sh * 1.35);
      if (dy < 0) continue;
      const q = dx * dx + dy * dy;
      if (q > 1) continue;
      if (q > 0.62) return -1;
      if (dy < 0.42 && Math.abs(dx) < 0.5) return 1;
      return 0;
    }
  }
  return 0;
}

/** Paint a lit colour over existing pixels with additive warmth, quantised. */
export function warm(c: Color, glow: Color, k: number, x: number, y: number, levels = 5): Color {
  if (k <= 0) return c;
  const q = Math.floor(clamp(k) * levels + bayer(x, y)) / levels;
  return q <= 0 ? c : mix(c, glow, q);
}

/** Write `c` at (x, y) in `buf` (bounds-checked). */
export function put(buf: PixelBuffer, x: number, y: number, c: Color): void {
  if (x < 0 || y < 0 || x >= buf.w || y >= buf.h) return;
  buf.data[y * buf.w + x] = c;
}
