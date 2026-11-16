import type { PixelBuffer } from '../../engine/buffer';
import { hex, mix, scale } from '../../engine/color';
import { cyc, osc } from './timing';
import { curve, Mask, paint } from '../../engine/mask';
import { Rng } from '../../engine/rng';
import { H } from './layout';
import { P } from './palette';

interface Blade {
  x: number;
  h: number;
  lean: number;
  r: number;
  n: number;
  ph: number;
  col: number;
  drop: boolean;
}

interface Fern {
  x: number;
  y: number;
  len: number;
  a: number;
  n: number;
  ph: number;
}

/**
 * Big wet grass blades and fern fronds right in front of the lens, framing the
 * corners like the foreground plants of the reference board. Beads of rain
 * slide down the blades and drop off the tips.
 */
export class Foreground {
  private blades: Blade[] = [];
  private ferns: Fern[] = [];

  constructor() {
    const rng = new Rng(1234);
    const cols = [P.grassDeep, hex('#3c4d2f'), hex('#4a5d36'), P.leafDark];
    const add = (x0: number, x1: number, count: number, hMin: number, hMax: number, leanDir: number) => {
      for (let i = 0; i < count; i++) {
        this.blades.push({
          x: rng.range(x0, x1),
          h: rng.range(hMin, hMax),
          lean: rng.range(-0.4, 0.9) * leanDir,
          r: rng.range(2, 3.6),
          n: rng.int(4, 8),
          ph: rng.next(),
          col: rng.pick(cols),
          drop: rng.next() < 0.6,
        });
      }
    };
    add(-6, 96, 18, 28, 78, 1);
    add(460, 512, 9, 18, 44, -1);
    add(250, 300, 5, 12, 24, 1);
    this.blades.sort((a, b) => a.r - b.r);
    this.ferns = [
      { x: 168, y: 318, len: 30, a: -0.9, n: 6, ph: 0.1 },
      { x: 172, y: 320, len: 26, a: -0.25, n: 7, ph: 0.4 },
      { x: 178, y: 321, len: 28, a: 0.5, n: 5, ph: 0.7 },
      { x: 496, y: 352, len: 26, a: -0.7, n: 6, ph: 0.3 },
      { x: 502, y: 354, len: 24, a: 0.2, n: 7, ph: 0.6 },
    ];
  }

  drawFerns(b: PixelBuffer, t: number): void {
    for (const f of this.ferns) {
      const sway = osc(t, f.n, f.ph) * 0.06;
      const a = f.a + sway;
      // Rachis curves outward and droops.
      const pts: Array<[number, number]> = [];
      for (let i = 0; i <= 14; i++) {
        const k = i / 14;
        const ang = a + k * k * 1.2 * Math.sign(a || 0.3);
        const prev = pts[i - 1] ?? [f.x, f.y];
        pts.push(i === 0 ? [f.x, f.y] : [prev[0] + Math.sin(ang) * (f.len / 14), prev[1] - Math.cos(ang) * (f.len / 14)]);
      }
      for (let i = 1; i < pts.length; i++) {
        const [x, y] = pts[i];
        const [px, py] = pts[i - 1];
        b.line(px, py, x, y, P.leafDark);
        const k = 1 - i / pts.length;
        const len = 2 + k * 5;
        const nx = -(y - py);
        const ny = x - px;
        const nl = Math.hypot(nx, ny) || 1;
        for (const s of [-1, 1]) {
          const ex = x + (nx / nl) * len * s;
          const ey = y + (ny / nl) * len * s + 1.5;
          b.line(x, y, ex, ey, i % 2 ? P.leaf : P.leafLight);
          b.set(ex, ey, P.leafPale);
        }
      }
    }
  }

  drawBlades(b: PixelBuffer, t: number): void {
    for (const bl of this.blades) {
      const sway = osc(t, bl.n, bl.ph) * 3 + osc(t, 13, bl.ph * 3) * 1.2;
      const x0 = bl.x;
      const y0 = H + 2;
      const tx = x0 + bl.lean * bl.h * 0.6 + sway;
      const ty = y0 - bl.h;
      const cx = x0 + bl.lean * bl.h * 0.1 + sway * 0.2;
      const cy = y0 - bl.h * 0.7;
      const pts = curve(x0, y0, cx, cy, tx, ty, bl.r, 0.4, 12);
      const m = Mask.stroke(pts);
      paint(b, m, { lo: scale(bl.col, 0.75), mid: bl.col, hi: mix(bl.col, P.leafPale, 0.45) }, { ink: P.inkCool, light: [-1, 0], shadow: 1 });
      // Midrib.
      for (let i = 2; i < pts.length - 1; i++) b.set(pts[i][0], pts[i][1], mix(bl.col, P.leafPale, 0.25));
      // A rain-bead swells near the tip, then runs down the blade and soaks away.
      if (bl.drop) {
        const p = cyc(t, 3, bl.ph);
        const last = pts.length - 2;
        const slide = Math.max(0, (p - 0.45) / 0.55);
        const idx = Math.round(last - slide * last * 0.65);
        const [dx, dy] = pts[idx];
        const k = p < 0.45 ? p / 0.45 : 1 - slide * 0.7;
        b.blend(dx, dy - 1, mix(P.rain, hex('#ffffff'), 0.4), 0.95 * k);
        if (p > 0.3) b.blend(dx + 1, dy - 1, P.rain, 0.5 * k);
      }
    }
  }
}
