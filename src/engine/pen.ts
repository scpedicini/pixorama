import { PixelBuffer } from './buffer';
import type { Color } from './color';
import { INK, Mask, outline, type PaintOpts, paint, type Pt, rim, type StrokePt, type Style } from './mask';

/**
 * A pen draws shapes into a buffer in local coordinates: translated to an
 * origin and optionally mirrored, so a character can be authored once facing
 * right and drawn facing either way.
 */
export class Pen {
  constructor(
    public buf: PixelBuffer,
    public ox = 0,
    public oy = 0,
    public flip = false,
    public defaults: PaintOpts = {},
  ) {}

  X(x: number): number {
    return this.flip ? this.ox - x : this.ox + x;
  }
  Y(y: number): number {
    return this.oy + y;
  }

  private opts(o?: PaintOpts): PaintOpts {
    return o ? { ...this.defaults, ...o } : this.defaults;
  }

  mask(m: Mask, style: Style, o?: PaintOpts): void {
    paint(this.buf, m, style, this.opts(o));
  }

  ellipse(cx: number, cy: number, rx: number, ry: number, style: Style, o?: PaintOpts, rot = 0): void {
    this.mask(Mask.ellipse(this.X(cx), this.Y(cy), rx, ry, this.flip ? -rot : rot), style, o);
  }

  poly(pts: readonly Pt[], style: Style, o?: PaintOpts): void {
    this.mask(Mask.poly(pts.map(([x, y]) => [this.X(x), this.Y(y)] as const)), style, o);
  }

  limb(x0: number, y0: number, x1: number, y1: number, r0: number, r1: number, style: Style, o?: PaintOpts): void {
    this.mask(Mask.capsule(this.X(x0), this.Y(y0), this.X(x1), this.Y(y1), r0, r1), style, o);
  }

  stroke(pts: readonly StrokePt[], style: Style, o?: PaintOpts): void {
    this.mask(Mask.stroke(pts.map(([x, y, r]) => [this.X(x), this.Y(y), r] as const)), style, o);
  }

  /** Mask helpers in local coords, for composing shapes before painting. */
  m = {
    ellipse: (cx: number, cy: number, rx: number, ry: number, rot = 0) =>
      Mask.ellipse(this.X(cx), this.Y(cy), rx, ry, this.flip ? -rot : rot),
    poly: (pts: readonly Pt[]) => Mask.poly(pts.map(([x, y]) => [this.X(x), this.Y(y)] as const)),
    limb: (x0: number, y0: number, x1: number, y1: number, r0: number, r1: number) =>
      Mask.capsule(this.X(x0), this.Y(y0), this.X(x1), this.Y(y1), r0, r1),
    stroke: (pts: readonly StrokePt[]) => Mask.stroke(pts.map(([x, y, r]) => [this.X(x), this.Y(y), r] as const)),
  };

  px(x: number, y: number, c: Color): void {
    // Mirroring a pixel about ox: pixel x occupies [x, x+1), so its mirror is ox - x - 1.
    this.buf.set(this.flip ? this.ox - x - 1 : this.ox + x, this.oy + y, c);
  }

  line(x0: number, y0: number, x1: number, y1: number, c: Color): void {
    this.buf.line(this.X(x0), this.Y(y0), this.X(x1), this.Y(y1), c);
  }
}

/**
 * Offscreen scratch buffer for one character. Draw parts with `pen`, call
 * `finish()` to ink the silhouette, then `drawTo()` the scene with the anchor
 * (usually between the feet) at the given position.
 */
export class Sprite {
  readonly buf: PixelBuffer;
  readonly pen: Pen;
  constructor(
    w: number,
    h: number,
    readonly ax: number,
    readonly ay: number,
  ) {
    this.buf = new PixelBuffer(w, h);
    this.pen = new Pen(this.buf, ax, ay);
  }

  begin(flip = false): Pen {
    this.buf.clear();
    this.pen.flip = flip;
    return this.pen;
  }

  finish(opts: { ink?: Color; rimColor?: Color; rimDir?: Pt; rimK?: number } = {}): void {
    outline(this.buf, opts.ink ?? INK);
    if (opts.rimColor !== undefined && opts.rimDir) rim(this.buf, opts.rimColor, opts.rimDir, opts.rimK ?? 0.5);
  }

  /**
   * Composite into the scene with the anchor at (x, y). An optional `clip`
   * keeps only the screen pixels it accepts, and `tint` recolours each pixel
   * (used to fade a character into a lit doorway).
   */
  drawTo(
    target: PixelBuffer,
    x: number,
    y: number,
    clip?: (sx: number, sy: number) => boolean,
    tint?: (c: Color, sx: number, sy: number) => Color,
  ): void {
    const dx = Math.round(x) - this.ax;
    const dy = Math.round(y) - this.ay;
    if (!clip && !tint) {
      target.blit(this.buf, dx, dy);
      return;
    }
    const { w, h, data } = this.buf;
    for (let j = 0; j < h; j++)
      for (let i = 0; i < w; i++) {
        const c = data[j * w + i];
        if (!c) continue;
        const sx = i + dx;
        const sy = j + dy;
        if (clip && !clip(sx, sy)) continue;
        target.set(sx, sy, tint ? tint(c, sx, sy) : c);
      }
  }
}
