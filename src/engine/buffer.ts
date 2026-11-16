import { type Color, mix, TRANSPARENT } from './color';

export interface FrozenLayer {
  data: Uint32Array;
  /** Pairs of [start, end) indices of opaque runs. */
  spans: Int32Array;
}

/** A plain 32-bit framebuffer. All drawing in the diorama is done in software at native pixel size. */
export class PixelBuffer {
  readonly w: number;
  readonly h: number;
  readonly data: Uint32Array;

  constructor(w: number, h: number, data?: Uint32Array) {
    this.w = w;
    this.h = h;
    this.data = data ?? new Uint32Array(w * h);
  }

  get(x: number, y: number): Color {
    x |= 0;
    y |= 0;
    if (x < 0 || y < 0 || x >= this.w || y >= this.h) return TRANSPARENT;
    return this.data[y * this.w + x];
  }

  /** Write a pixel. Transparent colours are ignored; use `erase` to clear. */
  set(x: number, y: number, c: Color): void {
    x = Math.floor(x);
    y = Math.floor(y);
    if (c === TRANSPARENT || x < 0 || y < 0 || x >= this.w || y >= this.h) return;
    this.data[y * this.w + x] = c;
  }

  erase(x: number, y: number): void {
    x = Math.floor(x);
    y = Math.floor(y);
    if (x < 0 || y < 0 || x >= this.w || y >= this.h) return;
    this.data[y * this.w + x] = TRANSPARENT;
  }

  /** Mix a colour over the existing pixel by `k` (0..1). Does not paint onto transparency. */
  blend(x: number, y: number, c: Color, k: number): void {
    x = Math.floor(x);
    y = Math.floor(y);
    if (x < 0 || y < 0 || x >= this.w || y >= this.h) return;
    const i = y * this.w + x;
    const d = this.data[i];
    this.data[i] = d === TRANSPARENT ? (k >= 0.5 ? c : d) : mix(d, c, k);
  }

  clear(c: Color = TRANSPARENT): void {
    this.data.fill(c);
  }

  fillRect(x: number, y: number, w: number, h: number, c: Color): void {
    const x0 = Math.max(0, Math.floor(x));
    const y0 = Math.max(0, Math.floor(y));
    const x1 = Math.min(this.w, Math.floor(x + w));
    const y1 = Math.min(this.h, Math.floor(y + h));
    // Bail before fill(): a negative end index would count back from the end of the array.
    if (x1 <= x0 || y1 <= y0) return;
    for (let yy = y0; yy < y1; yy++) this.data.fill(c, yy * this.w + x0, yy * this.w + x1);
  }

  copyFrom(src: PixelBuffer): void {
    this.data.set(src.data);
  }

  /** Composite `src` at (dx, dy), skipping transparent pixels. */
  blit(src: PixelBuffer, dx: number, dy: number, flipX = false): void {
    dx = Math.round(dx);
    dy = Math.round(dy);
    const sw = src.w;
    for (let sy = 0; sy < src.h; sy++) {
      const y = sy + dy;
      if (y < 0 || y >= this.h) continue;
      const row = y * this.w;
      const srow = sy * sw;
      for (let sx = 0; sx < sw; sx++) {
        const c = src.data[srow + (flipX ? sw - 1 - sx : sx)];
        if (c === TRANSPARENT) continue;
        const x = sx + dx;
        if (x < 0 || x >= this.w) continue;
        this.data[row + x] = c;
      }
    }
  }

  /**
   * Precompute the opaque runs of this buffer so it can be composited with
   * bulk copies. Only valid for buffers that never change afterwards.
   */
  freeze(): FrozenLayer {
    const spans: number[] = [];
    const { w, h, data } = this;
    for (let y = 0; y < h; y++) {
      let x = 0;
      while (x < w) {
        while (x < w && data[y * w + x] === TRANSPARENT) x++;
        const a = x;
        while (x < w && data[y * w + x] !== TRANSPARENT) x++;
        if (x > a) spans.push(y * w + a, y * w + x);
      }
    }
    return { data, spans: Int32Array.from(spans) };
  }

  /** Composite a frozen layer of the same dimensions. */
  blitFrozen(layer: FrozenLayer): void {
    const { data, spans } = layer;
    for (let i = 0; i < spans.length; i += 2) this.data.set(data.subarray(spans[i], spans[i + 1]), spans[i]);
  }

  /** Bresenham line. */
  line(x0: number, y0: number, x1: number, y1: number, c: Color): void {
    x0 = Math.round(x0);
    y0 = Math.round(y0);
    x1 = Math.round(x1);
    y1 = Math.round(y1);
    const dx = Math.abs(x1 - x0);
    const dy = -Math.abs(y1 - y0);
    const sx = x0 < x1 ? 1 : -1;
    const sy = y0 < y1 ? 1 : -1;
    let err = dx + dy;
    for (let guard = 0; guard < 4096; guard++) {
      this.set(x0, y0, c);
      if (x0 === x1 && y0 === y1) break;
      const e2 = 2 * err;
      if (e2 >= dy) {
        err += dy;
        x0 += sx;
      }
      if (e2 <= dx) {
        err += dx;
        y0 += sy;
      }
    }
  }

  /** Line whose pixels are blended rather than overwritten. */
  lineBlend(x0: number, y0: number, x1: number, y1: number, c: Color, k: number): void {
    const n = Math.max(Math.abs(Math.round(x1) - Math.round(x0)), Math.abs(Math.round(y1) - Math.round(y0)));
    for (let i = 0; i <= n; i++) {
      const f = n === 0 ? 0 : i / n;
      this.blend(Math.round(x0 + (x1 - x0) * f), Math.round(y0 + (y1 - y0) * f), c, k);
    }
  }
}
