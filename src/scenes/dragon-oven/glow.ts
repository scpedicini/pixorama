import type { PixelBuffer } from '../../engine/buffer';
import { add, B, type Color, G, mix, R, rgb } from '../../engine/color';
import { bayer } from '../../engine/dither';

/** Light levels per unit strength, and the most a pixel can take (strength × map can exceed 1). */
const LEVELS = 6;
const MAX = 8;

/**
 * Re-applies the hearth's light each frame. Built from a per-pixel map of
 * how much light lands where (worked out once from surface normals or
 * distance) and the static colour underneath. Light is snapped to a few
 * levels through the dither, so it reads as pixel-art light, not airbrush,
 * and every level's colour is worked out up front: a frame is a table lookup.
 */
export class Glow {
  private idx: Int32Array;
  private k: Float32Array;
  private thr: Float32Array;
  private table: Uint32Array;

  /**
   * `map` and `base` cover an `mw`-wide box at (ox, oy) of a frame `w` pixels
   * wide. `mode` 'add' brightens (dark scales), 'tint' shifts pale surfaces
   * (snow) toward their fire-lit colour without blowing them out.
   */
  constructor(
    map: Float32Array,
    base: Uint32Array,
    color: Color,
    mode: 'add' | 'tint',
    w: number,
    mw = w,
    ox = 0,
    oy = 0,
    min = 0.01,
  ) {
    const idx: number[] = [];
    const k: number[] = [];
    const thr: number[] = [];
    const table: number[] = [];
    for (let i = 0; i < map.length; i++) {
      if (map[i] <= min || base[i] === 0) continue;
      const x = ox + (i % mw);
      const y = oy + Math.floor(i / mw);
      if (x < 0 || x >= w || y < 0) continue;
      idx.push(y * w + x);
      k.push(map[i] * LEVELS);
      thr.push(bayer(x, y));
      const c = base[i];
      for (let q = 0; q <= MAX; q++) {
        const f = q / LEVELS;
        table.push(mode === 'add' ? add(c, color, f) : mix(c, firelit(c), Math.min(1, f)));
      }
    }
    this.idx = Int32Array.from(idx);
    this.k = Float32Array.from(k);
    this.thr = Float32Array.from(thr);
    this.table = Uint32Array.from(table);
  }

  apply(out: PixelBuffer, strength: number): void {
    const d = out.data;
    const n = this.idx.length;
    const S = MAX + 1;
    for (let j = 0; j < n; j++) {
      let q = Math.floor(this.k[j] * strength + this.thr[j]);
      if (q <= 0) continue;
      if (q > MAX) q = MAX;
      d[this.idx[j]] = this.table[j * S + q];
    }
  }
}

/** A colour as the coals would light it: reds up, greens held, blues drained. */
export function firelit(c: Color): Color {
  return rgb(R(c) * 1.02 + 72, G(c) * 0.82 + 14, B(c) * 0.5);
}
