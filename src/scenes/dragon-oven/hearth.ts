import type { PixelBuffer } from '../../engine/buffer';
import { bayer } from '../../engine/dither';
import { clamp, smoothstep, TAU } from '../../engine/math';
import { noise2, rand, Rng } from '../../engine/rng';
import { bellyR, bellyWobble } from './dragon';
import { BELLY } from './layout';
import { HEAT } from './palette';
import { breath, cyc, flare, step } from './timing';

/** The rising flame texture: noise periodic in y over FLAME_ROWS pixels (12 cells of 5 px). */
const FLAME_PERIOD = 12;
const FLAME_ROWS = FLAME_PERIOD * 5;
const FLAME_COLS = BELLY.rx * 2 + 4;

interface Px {
  i: number;
  x: number;
  y: number;
  /** Normalised radius and angle in the opening. */
  r: number;
  th: number;
  /** Coal cell id (or -1 for open fire), and how far inside that coal (0 at a crack). */
  coal: number;
  inner: number;
  /** Shadow under the lip at the top of the opening. */
  shade: number;
}

/**
 * The dragon's belly: a cave of banked coals with a white-hot vortex at the
 * back, turning slowly the way a Cyclophorus shell coils. Everything in here
 * is computed per pixel per frame, but the geometry is precomputed.
 */
export class Hearth {
  private px: Px[] = [];
  private coalPhase: Float32Array;
  private coalRate: Int32Array;
  private flame = new Float32Array(FLAME_ROWS * FLAME_COLS);
  private x0 = Math.floor(BELLY.x - BELLY.rx - 1);

  constructor(w: number) {
    const { x: cx, y: cy, rx, ry } = BELLY;
    for (let j = 0; j < FLAME_ROWS; j++)
      for (let i = 0; i < FLAME_COLS; i++) {
        // Rows run downward, so scrolling the lookup up makes the flames rise.
        this.flame[j * FLAME_COLS + i] = (noise2(j / 5, (i + this.x0 - cx) / 4, 9, FLAME_PERIOD) - 0.5) * 0.35;
      }
    // Coals: round lumps packed into the lower bowl, nearer ones bigger.
    const rng = new Rng(404);
    const seeds: Array<[number, number, number]> = [];
    for (let tries = 0; tries < 900 && seeds.length < 60; tries++) {
      const sx = cx + rng.range(-1, 1) * rx;
      const sy = cy + rng.range(0.05, 1) * ry;
      const u = (sx - cx) / rx;
      const bed = 0.16 + 0.14 * Math.cos(u * 2.2) - 0.05 * Math.cos(u * 9);
      if ((sy - cy) / ry < bed) continue;
      const r = 2.6 + ((sy - cy) / ry) * 4 + rng.range(-0.6, 1);
      // Allow a little overlap so the pile reads as heaped, not tiled.
      if (seeds.some(([qx, qy, qr]) => Math.hypot(qx - sx, (qy - sy) * 1.2) < (qr + r) * 0.82)) continue;
      seeds.push([sx, sy, r]);
    }
    // Draw nearer (lower) coals over farther ones.
    seeds.sort((a, b) => a[1] - b[1]);
    this.coalPhase = new Float32Array(seeds.length);
    this.coalRate = new Int32Array(seeds.length);
    for (let i = 0; i < seeds.length; i++) {
      this.coalPhase[i] = rand(i, 77);
      this.coalRate[i] = 2 + Math.floor(rand(i, 78) * 4);
    }
    for (let y = Math.floor(cy - ry - 1); y <= cy + ry + 1; y++)
      for (let x = Math.floor(cx - rx - 1); x <= cx + rx + 1; x++) {
        const r = bellyR(x, y);
        if (r > 1) continue;
        const u = (x + 0.5 - cx) / rx;
        const v = (y + 0.5 - cy) / ry;
        let coal = -1;
        let inner = 0;
        for (let k = seeds.length - 1; k >= 0; k--) {
          const [qx, qy, qr] = seeds[k];
          const dx = (x + 0.5 - qx) / qr;
          const dy = ((y + 0.5 - qy) / qr) * 1.25;
          const q = dx * dx + dy * dy;
          if (q <= 1) {
            coal = k;
            // Sphere shading: lit from up and to the middle, where the vortex is.
            const nz = Math.sqrt(1 - q);
            const lx = (cx - qx) / rx;
            inner = clamp(0.25 + nz * 0.45 - dy * 0.35 + dx * lx * 0.3);
            break;
          }
        }
        this.px.push({
          i: y * w + x,
          x,
          y,
          r,
          th: Math.atan2(v, u),
          coal,
          inner,
          shade: smoothstep(-0.35, -1, v) * smoothstep(0.55, 1, r),
        });
      }
  }

  /** Overall heat this frame: breath, plus the whoosh after the marshmallow. */
  intensity(t: number): number {
    return 0.78 + 0.22 * breath(t) + 0.75 * flare(t);
  }

  draw(out: PixelBuffer, t: number): void {
    const I = this.intensity(t);
    const fl = flare(t);
    const spin = cyc(t, 2) * TAU;
    const rise = Math.floor(cyc(t, 8) * FLAME_ROWS);
    const d = out.data;
    const coalHeat = new Float32Array(this.coalPhase.length);
    for (let k = 0; k < coalHeat.length; k++)
      coalHeat[k] = 0.5 + 0.5 * Math.sin(TAU * (cyc(t, this.coalRate[k]) + this.coalPhase[k]));
    for (const p of this.px) {
      const { x, y, r, th } = p;
      // Deep in the middle burns hottest.
      let heat = 0.95 - r * 0.62;
      // The vortex: logarithmic spiral arms turning twice per loop.
      const arm = Math.cos(th * 3 - Math.log(r + 0.05) * 4.2 + spin);
      heat += arm * 0.16 * (1 - r) * (0.6 + 0.4 * I);
      // Licking flames rising off the coals: a noise tile scrolling up one pixel at a time.
      heat += this.flame[(((p.y + rise) % FLAME_ROWS) * FLAME_COLS) + p.x - this.x0];
      if (p.coal < 0 && r > 0.25 && th > 0.35 && th < 2.8) {
        // Between the lumps: the white-hot bed showing through.
        heat += 0.12;
      }
      if (p.coal >= 0) {
        // Coal lumps: crusted dark edges, glowing cracks between them.
        const ch = coalHeat[p.coal];
        // Each lump: a dark crust that glows where the vortex light reaches it.
        heat = 0.12 + p.inner * (0.38 + 0.2 * ch);
        // Coals nearer the vortex are hotter; those at the front rim, cooler.
        heat += 0.12 * (1 - r) - 0.1 * smoothstep(0.75, 1, r);
      }
      heat -= p.shade * 0.5;
      heat = heat * (0.62 + 0.38 * I) + fl * 0.35 * (1 - r * 0.5);
      // Snap to the heat ramp through the dither.
      const f = clamp(heat) * (HEAT.length - 1);
      let k = Math.floor(f);
      // Dither only near each step, so the flames read as shapes.
      if (clamp((f - k - 0.5) * 1.8 + 0.5) > bayer(x, y)) k++;
      d[p.i] = HEAT[Math.min(HEAT.length - 1, k)];
    }
  }

  /**
   * When the belly roars, fire licks out over the top of the lip: stepped
   * tongues of flame (12 fps) that leap up and fall back as the flare decays.
   */
  drawRoar(out: PixelBuffer, t: number): void {
    const fl = flare(t);
    if (fl < 0.04) return;
    const { x: cx, y: cy, rx, ry } = BELLY;
    const frame = step(t, 1, 384); // 384 frames per 32 s loop = 12 fps
    for (let x = Math.floor(cx - rx * 0.9); x <= cx + rx * 0.9; x++) {
      const u = (x + 0.5 - cx) / rx;
      // The lip's top edge at this column.
      const top = cy - ry * Math.sqrt(Math.max(0, 1 - u * u)) * bellyWobble(Math.atan2(-1, u)) + 2;
      const lick = 0.55 + 0.45 * Math.sin(x * 0.55 + frame * 1.7) * Math.sin(x * 0.23 - frame * 0.9);
      const h = fl * (1 - Math.abs(u) * 0.6) * lick * 34;
      for (let j = 0; j < h; j++) {
        const k = j / h;
        const c = k < 0.3 ? HEAT[7] : k < 0.55 ? HEAT[6] : k < 0.8 ? HEAT[5] : HEAT[4];
        const y = Math.round(top - j);
        if (k > 0.85 && bayer(x, y) < 0.5) continue;
        out.set(x, y, c);
      }
    }
  }
}
