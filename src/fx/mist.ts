import type { PixelBuffer } from '../engine/buffer';
import type { Color } from '../engine/color';
import { dmix } from '../engine/dither';
import type { Loop } from '../engine/loop';
import { fbm2 } from '../engine/rng';

export interface MistOptions {
  loop: Loop;
  /** Texture width; should match the framebuffer width so the drift tiles seamlessly. */
  width: number;
  y0: number;
  y1: number;
  color: Color;
  strength: number;
  /** Whole texture-widths travelled per loop; the sign gives direction. */
  cycles: number;
  seed: number;
  scaleX?: number;
  scaleY?: number;
}

/**
 * A horizontal band of drifting mist. The density texture tiles across the
 * width and slides exactly `cycles` widths per loop, so it never seams.
 */
export class MistBand {
  private tex: Float32Array;
  private h: number;
  private readonly o: MistOptions;

  constructor(o: MistOptions) {
    this.o = o;
    const { y0, y1, width: W, seed } = o;
    const scaleX = o.scaleX ?? 60;
    const scaleY = o.scaleY ?? 14;
    this.h = y1 - y0;
    this.tex = new Float32Array(W * this.h);
    const mid = (y0 + y1) / 2;
    const half = (y1 - y0) / 2;
    for (let y = 0; y < this.h; y++) {
      // Fade the band in and out at its edges.
      const e = 1 - Math.abs(y0 + y - mid) / half;
      const profile = Math.min(1, e * 2.2);
      for (let x = 0; x < W; x++) {
        const n = fbm2(x / scaleX, y / scaleY, seed, W / scaleX, 4);
        const wisp = Math.max(0, (n - 0.32) / 0.68);
        this.tex[y * W + x] = wisp * profile;
      }
    }
  }

  draw(buf: PixelBuffer, t: number): void {
    const { width: w, cycles, strength, color, loop, y0 } = this.o;
    let off = Math.floor(loop.cyc(t, Math.abs(cycles)) * w) * Math.sign(cycles);
    if (off < 0) off += w;
    const d = buf.data;
    const tex = this.tex;
    const bw = buf.w;
    const xMax = Math.min(w, bw);
    for (let y = 0; y < this.h; y++) {
      const sy = y0 + y;
      if (sy < 0 || sy >= buf.h) continue;
      const row = y * w;
      const orow = sy * bw;
      for (let x = 0; x < xMax; x++) {
        let sx = x - off;
        if (sx < 0) sx += w;
        const k = tex[row + sx] * strength;
        if (k < 0.04) continue;
        d[orow + x] = dmix(d[orow + x], color, k, x, sy, 8);
      }
    }
  }
}
