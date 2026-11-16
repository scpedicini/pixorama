import { PixelBuffer } from '../../engine/buffer';
import { type Color, mix } from '../../engine/color';
import { clamp, smoothstep, TAU } from '../../engine/math';
import { fbm2, noise1, rand } from '../../engine/rng';
import { dot, hmix } from './halftone';
import { backY, CLIFF, frontY, H, HORIZON, L, R, UNDER, W } from './layout';
import { P } from './palette';
import { cyc, LOOP } from './timing';

export const SUN = { x: 556, y: 54, r: 25 };

/** Sun-cast offset of the slab's shadow on the plain (the sun is high and to the right). */
const SHADOW_OFF = { x: -20, y: 12 };

/**
 * Everything behind the slab: a flat turquoise sky that dissolves into
 * cream through a halftone screen, the sun, a bank of cumulus, far mesas
 * and the pale plain the diorama sits on.
 */
export class Backdrop {
  readonly far = new PixelBuffer(W, H);
  /** 1 where the pixel is open sky (the sun's halo only prints there). */
  private sky = new Uint8Array(W * H);

  constructor() {
    this.paintSky();
    this.paintCloudBank();
    this.paintMesas();
    this.paintPlain();
    this.halo = this.buildHalo();
  }

  private paintSky(): void {
    const b = this.far;
    for (let y = 0; y < HORIZON; y++)
      for (let x = 0; x < W; x++) {
        let c = hmix(P.skyTop, P.skyMid, smoothstep(58, 128, y), x, y);
        c = hmix(c, P.haze, smoothstep(118, HORIZON - 4, y), x, y);
        b.data[y * W + x] = c;
        this.sky[y * W + x] = 1;
      }
    // The sun: a flat disc with a darker rim, like a printed sticker.
    const { x: sx, y: sy, r } = SUN;
    for (let y = sy - r - 1; y <= sy + r + 1; y++)
      for (let x = sx - r - 1; x <= sx + r + 1; x++) {
        const d = Math.hypot(x + 0.5 - sx, y + 0.5 - sy);
        if (d > r) continue;
        const i = y * W + x;
        // Lit from within: a warmer crescent on the lower left.
        const crescent = Math.hypot(x + 0.5 - (sx + 6), y + 0.5 - (sy - 6)) / r;
        b.data[i] = d > r - 1.6 ? P.sun : hmix(P.sunCore, P.sun, smoothstep(0.85, 1.25, crescent), x, y);
        this.sky[i] = 0;
      }
  }

  private paintCloudBank(): void {
    // Two heaps of cumulus behind the slab, as unions of discs on a flat base.
    const puffs: Array<[number, number, number]> = [
      [20, 160, 22], [52, 140, 24], [92, 124, 28], [134, 116, 26], [170, 130, 24], [206, 140, 20], [238, 156, 18],
      [110, 154, 26], [60, 166, 20], [160, 160, 22],
      [372, 150, 18], [404, 132, 22], [442, 118, 26], [484, 126, 24], [520, 140, 22], [560, 132, 24], [600, 148, 22], [636, 160, 22],
      [470, 152, 24], [540, 162, 22], [420, 164, 18],
    ];
    const inside = (x: number, y: number) => {
      if (y > HORIZON + 2) return false;
      for (const [cx, cy, r] of puffs) if ((x - cx) ** 2 + (y - cy) ** 2 <= r * r) return true;
      return false;
    };
    const b = this.far;
    for (let y = 80; y <= HORIZON + 2; y++)
      for (let x = 0; x < W; x++) {
        if (!inside(x + 0.5, y + 0.5)) continue;
        // Shade by how deep the pixel sits away from the sunward (upper-right) edge.
        let deep = 0;
        for (let s = 1; s <= 8; s++) if (inside(x + 0.5 + s * 1.6, y + 0.5 - s * 1.6)) deep++;
        const k = deep / 8;
        const low = smoothstep(HORIZON - 26, HORIZON, y);
        let c = hmix(P.cloud, P.cloudShade, smoothstep(0.5, 0.95, k) + low * 0.2, x, y);
        c = hmix(c, P.cloudDeep, smoothstep(0.95, 1.0, k) * 0.45 + low * 0.2, x, y);
        // Fade the very base into the haze.
        c = hmix(c, P.haze, smoothstep(HORIZON - 8, HORIZON + 2, y), x, y);
        b.data[y * W + x] = c;
        this.sky[y * W + x] = 0;
      }
  }

  private paintMesas(): void {
    const b = this.far;
    // Flat-topped buttes on the horizon, pale with distance.
    const mesas: Array<[number, number, number, number]> = [
      // x0, x1, top, skirt
      [-10, 46, 156, 10],
      [586, 650, 160, 12],
      [250, 300, 170, 6],
    ];
    for (const [x0, x1, top, skirt] of mesas)
      for (let x = Math.max(0, x0 - skirt); x < Math.min(W, x1 + skirt); x++) {
        const edge = x < x0 ? (x0 - x) / skirt : x > x1 ? (x - x1) / skirt : 0;
        const yTop = Math.round(top + edge * (HORIZON - top) + (noise1(x / 3, 41) - 0.5) * (edge > 0 ? 2 : 1));
        for (let y = yTop; y < HORIZON + 1; y++) {
          const lit = x > (x0 + x1) / 2 + 6;
          let c: Color = lit ? P.mesaFar : P.mesaFarLo;
          c = hmix(c, P.haze, smoothstep(HORIZON - 12, HORIZON + 1, y) * 0.8, x, y);
          b.set(x, y, c);
          this.sky[y * W + x] = 0;
        }
      }
  }

  private paintPlain(): void {
    const b = this.far;
    const ox = SHADOW_OFF.x;
    const oy = SHADOW_OFF.y;
    const base = CLIFF + UNDER + oy;
    for (let y = HORIZON; y < H; y++)
      for (let x = 0; x < W; x++) {
        const depth = (y - HORIZON) / (H - HORIZON);
        let c = hmix(P.haze, P.cream, smoothstep(0, 0.25, depth), x, y);
        // Long, low dune swells.
        const n = fbm2(x / 90, y / 7, 77, W / 90, 3);
        c = hmix(c, P.creamShade, clamp((n - 0.56) * 3) * (0.4 + depth * 0.6), x, y);
        // The slab's cast shadow (its footprint, shifted away from the sun),
        // printed as dots that thin out toward the far edge.
        const sx = x - ox;
        if (sx >= L.x && sx <= R.x) {
          const y0 = backY(sx) + base;
          const y1 = frontY(sx) + base;
          if (y >= y0 && y <= y1) {
            const k = 0.9 - smoothstep(y1 - 10, y1 + 1, y) * 0.6 - smoothstep(R.x - 30, R.x, sx) * 0.4;
            if (k > dot(x, y)) c = mix(c, P.groundShadow, 0.85);
          }
        }
        b.data[y * W + x] = c;
      }
  }

  /** Sky pixels in the sun's halo: index, distance past the rim, base falloff and halftone threshold. */
  private halo: ReturnType<Backdrop['buildHalo']>;

  private buildHalo() {
    const { x: sx, y: sy, r } = SUN;
    const R0 = r + 1;
    const R1 = r + 40;
    const idx: number[] = [];
    const dist: number[] = [];
    const base: number[] = [];
    const thr: number[] = [];
    for (let y = Math.max(0, sy - R1); y <= Math.min(H - 1, sy + R1); y++)
      for (let x = Math.max(0, sx - R1); x <= Math.min(W - 1, sx + R1); x++) {
        const i = y * W + x;
        if (!this.sky[i]) continue;
        const d = Math.hypot(x + 0.5 - sx, y + 0.5 - sy);
        if (d < R0 || d > R1) continue;
        idx.push(i);
        dist.push((d - R0) / 11);
        base.push((1 - (d - R0) / (R1 - R0)) ** 1.6 * 0.95);
        thr.push(dot(x, y));
      }
    return { idx: Uint32Array.from(idx), dist: Float32Array.from(dist), base: Float32Array.from(base), thr: Float32Array.from(thr) };
  }

  /** The sun's halo: rings of halftone dots that ripple outward once a bar. */
  drawHalo(out: PixelBuffer, t: number): void {
    const { idx, dist, base, thr } = this.halo;
    const ph = cyc(t, 16);
    const d = out.data;
    for (let n = 0; n < idx.length; n++) {
      const k = base[n] * (0.45 + 0.55 * (0.5 + 0.5 * Math.cos(TAU * (dist[n] - ph))));
      if (k > thr[n]) d[idx[n]] = mix(d[idx[n]], P.sunHalo, 0.85);
    }
  }

  /**
   * Small flat clouds that condense out of the blue, drift a little and
   * dissolve back through the halftone screen. Each slot lives a whole
   * number of times per loop, at a new hashed spot each time.
   */
  drawWisps(out: PixelBuffer, t: number): void {
    for (let i = 0; i < 6; i++) {
      const n = 2 + (i % 2);
      const u = (t * n) / LOOP + rand(i, 61);
      const life = Math.floor(u) % n;
      const p = u - Math.floor(u);
      const a = Math.sin(Math.PI * p) ** 0.7;
      const cx = 20 + rand(i, life, 62) * 480 + p * 34;
      const cy = 16 + rand(i, life, 63) * 62;
      const len = 14 + rand(i, life, 64) * 22;
      for (let y = Math.floor(cy - 7); y <= cy + 2; y++)
        for (let x = Math.floor(cx - len / 2 - 6); x <= cx + len / 2 + 6; x++) {
          if (x < 0 || y < 0 || x >= W) continue;
          const i2 = y * W + x;
          if (!this.sky[i2]) continue;
          // A flat-bottomed lozenge with one or two bumps on top.
          const dx = Math.max(0, Math.abs(x + 0.5 - cx) - len / 2);
          const bumps = Math.max(
            5.5 - Math.hypot(x + 0.5 - (cx - len * 0.15), (y + 0.5 - cy) * 1.1),
            4.2 - Math.hypot(x + 0.5 - (cx + len * 0.22), (y + 0.5 - (cy + 0.5)) * 1.1),
          );
          const body = 3.2 - Math.hypot(dx, Math.max(0, y + 0.5 - cy) * 2.4 + Math.max(0, cy - 3 - y) * 1.4);
          const v = Math.max(bumps, body);
          if (v <= 0 || y + 0.5 > cy + 1.6) continue;
          if (a * Math.min(1, v) * 1.15 <= dot(x, y)) continue;
          const shade = y + 0.5 > cy - 0.5 ? P.cloudShade : P.cloud;
          out.data[i2] = shade;
        }
    }
  }

  /** A hawk riding a thermal: two lazy circles per loop, flapping now and then. */
  drawHawk(out: PixelBuffer, t: number): void {
    const a = cyc(t, 2) * TAU;
    const x = Math.round(118 + Math.cos(a) * 40);
    const y = Math.round(58 + Math.sin(a) * 10);
    const flap = cyc(t, 16) < 0.18 ? Math.round(Math.sin(cyc(t, 64) * TAU) * 1.5) : 0;
    const c = P.bird;
    // Body and tail.
    out.set(x, y, c);
    out.set(x, y + 1, c);
    // Wings: a shallow "m", tips raised or lowered with the flap.
    const tip = -1 - flap;
    for (const s of [-1, 1]) {
      out.set(x + s, y, c);
      out.set(x + s * 2, y - 1, c);
      out.set(x + s * 3, y - 1, c);
      out.set(x + s * 4, y + tip + 1, c);
      out.set(x + s * 5, y + tip, c);
    }
  }

  /**
   * A camel caravan crossing the far plain behind the slab, after Weeks. It
   * walks out from behind the mesa top and off the right edge, and the
   * track wraps while it's out of sight.
   */
  drawCaravan(out: PixelBuffer, t: number): void {
    const x0 = 410;
    const span = 260;
    const base = cyc(t, 1) * span;
    for (let i = 0; i < 4; i++) {
      const x = Math.round(x0 + ((base - i * 17 + span * 2) % span));
      const y = HORIZON + 2 - (i % 2);
      const legs = Math.floor(cyc(t, 40, i * 0.31) * 2);
      const rows = CAMEL[legs];
      for (let j = 0; j < rows.length; j++)
        for (let k = 0; k < rows[j].length; k++) {
          const ch = rows[j][k];
          if (ch === '.') continue;
          const c = ch === 'r' ? (i === 0 ? P.terra : P.lees) : P.caravan;
          if (ch === 'r' && i > 1) continue; // only the leaders are ridden
          out.set(x + k, y - rows.length + j, mix(c, P.haze, 0.2));
        }
    }
  }
}

/** Two walk frames for a far camel with a rider, facing right. */
const CAMEL = [
  [
    '...r.........',
    '..rr.........',
    '..####....#..',
    '.######..##..',
    '#########.#..',
    '.########....',
    '..#.#..#.#...',
    '..#..#.#..#..',
    '.#...#.#...#.',
  ],
  [
    '...r.........',
    '..rr.........',
    '..####....#..',
    '.######..##..',
    '#########.#..',
    '.########....',
    '..#.#..#.#...',
    '..#.#..#.#...',
    '..#.#..#.#...',
  ],
] as const;
