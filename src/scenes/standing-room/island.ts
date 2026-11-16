/*
 * The land: Nicholson's cut-out circle, laid flat. A disc of turf seen in
 * perspective, a rim wall of sod, soil and strata facing the lens, and a
 * shallow belly of rock hanging beneath. Painted once and frozen.
 */
import { type FrozenLayer, PixelBuffer } from '../../engine/buffer';
import { mix } from '../../engine/color';
import { outline } from '../../engine/mask';
import { clamp } from '../../engine/math';
import { fbm2, noise1, rand } from '../../engine/rng';
import { tone } from '../../engine/shade';
import { CX, FOCAL, ground, H, polar, project, shadowAt, TANGENT, W, Z0 } from './layout';
import { P } from './palette';
import { cyc } from './timing';

/** Compass bearing (disc angle) the sun strikes the rim wall from. */
const SUN_A = 3.55;

export class Island {
  readonly buf = new PixelBuffer(W, H);
  layer!: FrozenLayer;
  /** 1 where a pixel is turf (the top of the disc). */
  readonly turf = new Uint8Array(W * H);
  /** Per column: top of the near rim, and the bottom of the belly. NaN outside the silhouette. */
  readonly rimY = new Float32Array(W).fill(NaN);
  readonly bellyY = new Float32Array(W).fill(NaN);
  private rimA = new Float32Array(W);
  private rimS = new Float32Array(W);

  constructor() {
    this.paintTurf();
    this.paintWall();
  }

  private paintTurf(): void {
    const b = this.buf;
    const ramp = [P.grassDeep, P.grassLo, P.grass, P.grassHi];
    const dirt = [P.soilLo, P.soil, P.soilHi];
    const yFar = Math.floor(project(0, 0, Z0 + 1).y) - 1;
    const yNear = Math.ceil(project(0, 0, Z0 - 1).y) + 1;
    for (let y = yFar; y <= yNear; y++)
      for (let x = 0; x < W; x++) {
        const g = ground(x + 0.5, y + 0.5);
        if (!g) continue;
        const dz = g.Z - Z0;
        const r = Math.hypot(g.X, dz);
        if (r > 1) continue;
        const n = fbm2(g.X * 7 + 40, g.Z * 7, 11, 256, 3);
        const sh = shadowAt(g.X, g.Z);
        const v = 0.6 - g.X * 0.2 + (n - 0.5) * 0.9 - sh * 0.4;
        // The middle has been stood on for so long it is worn to earth.
        const worn = fbm2(g.X * 4 + 9, g.Z * 4, 23, 256, 2) - r * 0.35;
        let c = worn > 0.36 ? tone(dirt, v - 0.1, x, y, 3) : tone(ramp, v, x, y, 3);
        if (r > 0.965) c = tone(ramp, v + 0.25, x, y, 3);
        // Daisies and buttercups nobody has room to pick.
        if (!sh && worn <= 0.36) {
          const f = rand(x, y, 5);
          if (f < 0.012) c = f < 0.005 ? P.chalk : f < 0.009 ? P.starGold : P.red;
        }
        b.set(x, y, c);
        this.turf[y * W + x] = 1;
      }
  }

  private paintWall(): void {
    const b = this.buf;
    // Sweep the arc of rim that faces the lens and note where each column meets it.
    const a0 = Math.PI - Math.asin(TANGENT);
    const a1 = Math.PI * 2 + Math.asin(TANGENT);
    for (let i = 0; i <= 9000; i++) {
      const a = a0 + ((a1 - a0) * i) / 9000;
      const g = polar(1, a);
      const p = project(g.X, 0, g.Z);
      const x = Math.round(p.x - 0.5);
      if (x < 0 || x >= W) continue;
      this.rimY[x] = p.y;
      this.rimA[x] = a;
      this.rimS[x] = p.s;
    }
    const sod = [P.grassDeep, P.grassLo, P.grass, P.grassHi];
    const soil = [P.rockDeep, P.soilLo, P.soil, P.soilHi];
    const rock = [P.rockDeep, P.rockLo, P.rock, P.rockHi];
    const under = [mix(P.rockDeep, P.void, 0.45), P.rockDeep, P.rockLo];
    const half = FOCAL * 0.5;
    for (let x = 0; x < W; x++) {
      const yt = this.rimY[x];
      if (Number.isNaN(yt)) continue;
      const a = this.rimA[x];
      const s = this.rimS[x];
      const wall = (0.052 + 0.02 * noise1(a * 7, 3)) * s;
      const u = clamp((x - CX) / (half * 0.99), -1, 1);
      const dome = 21 * Math.pow(1 - u * u, 0.55) * (0.7 + 0.6 * noise1(x / 26, 5));
      const teeth = 9 * Math.max(0, noise1(x / 6.5, 8) - 0.5) + 3 * noise1(x / 2.3, 9);
      const yb = yt + wall;
      const ye = yb + dome + teeth;
      this.bellyY[x] = ye;
      // How squarely this bit of wall faces the sun: full at the left, none at the right.
      const lit = clamp(0.5 + 0.62 * Math.cos(a - SUN_A));
      const lip = 2.5 + 3 * noise1(x / 3.3, 4) + (rand(x, 77) < 0.12 ? 3 : 0);
      for (let y = Math.floor(yt); y <= ye; y++) {
        const d = y - yt;
        const k = d / wall;
        let c;
        if (d < lip) c = tone(sod, lit * 0.8 + 0.28 - (d / lip) * 0.45, x, y, 3);
        else if (k < 0.52) {
          const n = fbm2(a * 30, k * 5, 31, 1 << 16, 2);
          c = tone(soil, lit * 0.75 + n * 0.4 - 0.05 - (d < lip + 1.5 ? 0.3 : 0), x, y, 3);
          if (rand(x, y, 41) < 0.035) c = lit > 0.5 ? P.soilHi : P.rock; // pebbles
        } else if (y <= yb) {
          // Strata: bands that follow the curve of the rim.
          const band = Math.floor(k * 7 + noise1(a * 9, 12) * 1.6);
          c = tone(rock, lit * 0.78 + (band & 1 ? 0.2 : 0) + noise1(a * 40 + band * 9, 13) * 0.15 - 0.08, x, y, 3);
          if ((k * 7 + noise1(a * 9, 12) * 1.6) % 1 < 0.16) c = tone(rock, lit * 0.5 - 0.15, x, y, 3);
        } else {
          // The belly hangs in its own shadow, with facets catching a little of the sun on the left.
          const q = (y - yb) / Math.max(1, ye - yb);
          const n = fbm2(x / 13, y / 9, 51, 1 << 16, 3);
          c = tone(under, lit * 0.75 + n * 0.7 - q * 0.55 - 0.1, x, y, 3);
          if (y > ye - 1.6) c = mix(P.rockLo, P.rim, 0.32 + 0.3 * clamp(u)); // glow of the whirlpool below
        }
        b.set(x, y, c);
      }
    }
    // Roots dangling from the belly.
    for (let i = 0; i < 16; i++) {
      const x = Math.round(CX + (rand(i, 61) - 0.5) * half * 1.7);
      const y0 = this.bellyY[x];
      if (Number.isNaN(y0)) continue;
      const len = 4 + rand(i, 62) * 11;
      for (let d = -1; d < len; d++) b.set(x + Math.round(Math.sin(d * 0.7 + i) * 1.2), y0 + d, d > len - 3 ? P.soilLo : P.root);
    }
    outline(b, P.ink, 0.9);
    this.layer = b.freeze();
  }

  /** Press a soft contact shadow into the turf under a pair of feet (recolours opaque turf only, so the frozen spans stay valid). */
  shade(x: number, y: number, w: number): void {
    const b = this.buf;
    for (let dy = -1; dy <= 1; dy++)
      for (let dx = -w; dx <= w + 2; dx++) {
        const px = Math.round(x + dx);
        const py = Math.round(y + dy);
        if (px < 0 || py < 0 || px >= W || py >= H || !this.turf[py * W + px]) continue;
        if (dy !== 0 && (dx === -w || dx === w + 2)) continue;
        const i = py * W + px;
        b.data[i] = mix(b.data[i], P.grassDeep, 0.5);
      }
  }

  /** Crumbs of sod and soil working loose from the rim and dropping away. */
  drawCrumbs(out: PixelBuffer, t: number): void {
    for (let i = 0; i < 46; i++) {
      const x = Math.round(CX + (rand(i, 71) - 0.5) * FOCAL * 0.96);
      const y0 = this.rimY[x];
      if (Number.isNaN(y0)) continue;
      const n = 6 + Math.floor(rand(i, 72) * 5);
      const p = cyc(t, n, rand(i, 73));
      const life = 0.55 + rand(i, 74) * 0.3;
      if (p > life) continue;
      const q = p / life;
      const y = y0 + 2 + q * q * (70 + rand(i, 75) * 50);
      const dx = (rand(i, 76) - 0.5) * 14 * q;
      const c = rand(i, 77) < 0.4 ? P.grass : rand(i, 78) < 0.5 ? P.soil : P.soilHi;
      const cc = mix(c, P.void, q * q * 0.85);
      out.set(x + dx, y, cc);
      if (rand(i, 79) < 0.45 && q < 0.7) out.set(x + dx + 1, y, cc);
    }
  }
}
