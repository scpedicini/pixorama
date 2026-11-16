/**
 * Tapered tubes: necks, legs, tails. A tube is a dense polyline of
 * [x, y, r] samples; each pixel inside takes the sample it is most deeply
 * inside, which gives it a position along the tube (u, in px of arc) and
 * across it (s, −1 on the left of travel … +1 on the right). That is enough
 * for a round normal and for wrapping a texture around the tube.
 */
export interface TubeSample {
  x: number;
  y: number;
  r: number;
  /** Arc length from the start, px. */
  u: number;
  /** Unit tangent. */
  tx: number;
  ty: number;
}

export interface TubePixel {
  x: number;
  y: number;
  /** Across the tube, −1..1 (+1 is to the right of the direction of travel). */
  s: number;
  /** Along the tube, px of arc. */
  u: number;
  /** The sample this pixel belongs to. */
  i: number;
}

/** Sample a cubic Bézier at ~1 px spacing, with radius r(k) for k in 0..1 along it. */
export function cubic(
  p0: readonly [number, number],
  p1: readonly [number, number],
  p2: readonly [number, number],
  p3: readonly [number, number],
  r: (k: number) => number,
  /** Samples per px of length; thin tubes need more. */
  density = 0.8,
): TubeSample[] {
  const at = (k: number): [number, number] => {
    const a = (1 - k) ** 3;
    const b = 3 * (1 - k) ** 2 * k;
    const c = 3 * (1 - k) * k * k;
    const d = k ** 3;
    return [a * p0[0] + b * p1[0] + c * p2[0] + d * p3[0], a * p0[1] + b * p1[1] + c * p2[1] + d * p3[1]];
  };
  // Rough length, for the sample count.
  let len = 0;
  let prev = at(0);
  for (let i = 1; i <= 16; i++) {
    const q = at(i / 16);
    len += Math.hypot(q[0] - prev[0], q[1] - prev[1]);
    prev = q;
  }
  const n = Math.max(2, Math.ceil(len * density));
  return polyline(Array.from({ length: n + 1 }, (_, i) => at(i / n)), r);
}

/** Tube samples along the given points (already dense), radius r(k). */
export function polyline(pts: ReadonlyArray<readonly [number, number]>, r: (k: number) => number): TubeSample[] {
  const out: TubeSample[] = [];
  let u = 0;
  for (let i = 0; i < pts.length; i++) {
    const [x, y] = pts[i];
    if (i > 0) u += Math.hypot(x - pts[i - 1][0], y - pts[i - 1][1]);
    const a = pts[Math.max(0, i - 1)];
    const b = pts[Math.min(pts.length - 1, i + 1)];
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    out.push({ x, y, r: 0, u, tx: (b[0] - a[0]) / l, ty: (b[1] - a[1]) / l });
  }
  for (let i = 0; i < out.length; i++) out[i].r = r(i / Math.max(1, out.length - 1));
  return out;
}

/** Straight segments through joints, sampled at ~1 px. */
export function joints(pts: ReadonlyArray<readonly [number, number]>, r: (k: number) => number): TubeSample[] {
  const dense: Array<[number, number]> = [];
  for (let j = 1; j < pts.length; j++) {
    const [x0, y0] = pts[j - 1];
    const [x1, y1] = pts[j];
    const n = Math.max(1, Math.ceil(Math.hypot(x1 - x0, y1 - y0) * 1.4));
    for (let i = j === 1 ? 0 : 1; i <= n; i++) dense.push([x0 + ((x1 - x0) * i) / n, y0 + ((y1 - y0) * i) / n]);
  }
  return polyline(dense, r);
}

/** Rasterises tubes into a fixed box, reusing its scratch memory. */
export class TubeRaster {
  private depth: Float32Array;
  private idx: Int32Array;
  private sv: Float32Array;
  private touched: number[] = [];

  constructor(
    readonly ox: number,
    readonly oy: number,
    readonly w: number,
    readonly h: number,
  ) {
    this.depth = new Float32Array(w * h).fill(-1);
    this.idx = new Int32Array(w * h);
    this.sv = new Float32Array(w * h);
  }

  /** Visit every pixel of the tube once (screen coords). */
  draw(samples: readonly TubeSample[], fn: (p: TubePixel) => void): void {
    const { w, h, ox, oy, depth, idx, sv, touched } = this;
    for (let i = 0; i < samples.length; i++) {
      const s = samples[i];
      const r = s.r + 0.25;
      const x0 = Math.max(ox, Math.floor(s.x - r));
      const x1 = Math.min(ox + w - 1, Math.ceil(s.x + r));
      const y0 = Math.max(oy, Math.floor(s.y - r));
      const y1 = Math.min(oy + h - 1, Math.ceil(s.y + r));
      // Right-hand normal of travel.
      const nx = -s.ty;
      const ny = s.tx;
      const r2 = r * r;
      for (let y = y0; y <= y1; y++) {
        const dy = y + 0.5 - s.y;
        const dy2 = dy * dy;
        if (dy2 > r2) continue;
        for (let x = x0; x <= x1; x++) {
          const dx = x + 0.5 - s.x;
          const q = dx * dx + dy2;
          if (q > r2) continue;
          const d = Math.sqrt(q);
          const inside = r - d;
          if (inside < 0) continue;
          const j = (y - oy) * w + (x - ox);
          if (depth[j] < 0) touched.push(j);
          else if (inside <= depth[j]) continue;
          depth[j] = inside;
          idx[j] = i;
          // Signed offset across the tube, normalised.
          sv[j] = Math.max(-1, Math.min(1, (dx * nx + dy * ny) / Math.max(0.5, s.r)));
        }
      }
    }
    const p: TubePixel = { x: 0, y: 0, s: 0, u: 0, i: 0 };
    for (const j of touched) {
      p.x = (j % w) + ox;
      p.y = Math.floor(j / w) + oy;
      p.i = idx[j];
      p.s = sv[j];
      p.u = samples[p.i].u;
      fn(p);
      depth[j] = -1;
    }
    touched.length = 0;
  }
}
