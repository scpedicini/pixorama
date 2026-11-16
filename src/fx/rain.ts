import type { PixelBuffer } from '../engine/buffer';
import { type Color, mix } from '../engine/color';
import type { Loop } from '../engine/loop';
import { fract } from '../engine/math';
import { rand } from '../engine/rng';
import { type Light, lightAt } from './light';

export interface RainLayer {
  count: number;
  /** Fall cycles per loop range (integers) — sets speed. */
  nMin: number;
  nMax: number;
  len: number;
  alpha: number;
  /** Landing band (y range); null = falls through the frame. */
  land: [number, number] | null;
  seed: number;
  /** Probability a drop inside the shelter region is suppressed. */
  shelter: number;
  /** Draw a bright head pixel (good for the nearest, largest layer). */
  head?: boolean;
}

export interface RainOptions {
  loop: Loop;
  width: number;
  height: number;
  colors: { rain: Color; warm: Color; ripple: Color };
  /** dx per dy of fall. Default: a light westerly. */
  slant?: number;
  /** Region where rain is thinner (under a canopy, an awning…). */
  sheltered?: (x: number, y: number) => boolean;
  /** Sheets of heavier rain sweeping across. */
  gusts?: { cycles: number; amount: number; scale: number };
}

type IsWater = (x: number, y: number) => boolean;

/**
 * Rain, stateless: drop i of a layer falls `n` times per loop (n an integer),
 * so its position is a pure function of loop time. Each fall lands at a new
 * hashed spot and leaves a little crown of spray where it hits the ground.
 */
export class Rain {
  private readonly slant: number;
  private readonly gusts: { cycles: number; amount: number; scale: number };
  constructor(private readonly o: RainOptions) {
    this.slant = o.slant ?? 0.16;
    this.gusts = o.gusts ?? { cycles: 2, amount: 0.38, scale: 1.3 };
  }

  draw(buf: PixelBuffer, t: number, layer: RainLayer, lights: readonly Light[], isWater: IsWater): void {
    const { loop, width: W, height: H, colors, sheltered } = this.o;
    const LOOP = loop.seconds;
    const SLANT = this.slant;
    const g = this.gusts;
    for (let i = 0; i < layer.count; i++) {
      const n = layer.nMin + Math.floor(rand(i, layer.seed, 7) * (layer.nMax - layer.nMin + 1));
      const off = rand(i, layer.seed, 11);
      const u = (t * n) / LOOP + off;
      const cycle = Math.floor(u) % n;
      const p = fract(u);

      const spot = (c: number) => {
        const x = rand(i, c, layer.seed) * (W + 60) - 20;
        const gy = layer.land ? layer.land[0] + rand(i, c, layer.seed, 3) * (layer.land[1] - layer.land[0]) : H + layer.len;
        return { x, gy };
      };

      const { x: xl, gy } = spot(cycle);
      // Gusts: a drop decides once per fall whether it belongs to the current sheet.
      const gust = 1 - g.amount + g.amount * Math.sin(Math.PI * 2 * ((xl / W) * g.scale - loop.cyc(t - p * (LOOP / n), g.cycles)));
      if (rand(i, cycle, layer.seed, 9) > gust) continue;
      const top = -layer.len - 10;
      const y = top + p * (gy - top);
      const x = xl - (gy - y) * SLANT;
      if (layer.shelter > 0 && sheltered && sheltered(x, y) && rand(i, cycle, 99) < layer.shelter) continue;

      const warm = lightAt(lights, x, y);
      const col: Color = mix(colors.rain, colors.warm, warm);
      const a = Math.min(1, layer.alpha + warm * 0.5);
      buf.lineBlend(x, y, x - layer.len * SLANT, y - layer.len, col, a);
      if (layer.head) buf.blend(x, y, colors.rain, Math.min(1, a + 0.2));

      // Splash from the previous fall's landing.
      if (layer.land) {
        const prev = spot((cycle + n - 1) % n);
        const age = p * (LOOP / n); // seconds since it landed
        if (age < 0.16 && !isWater(Math.round(prev.x), Math.round(prev.gy))) {
          const sx = Math.round(prev.x);
          const sy = Math.round(prev.gy);
          const k = 1 - age / 0.16;
          const spread = 1 + Math.round(age * 14);
          const hgt = Math.round(Math.sin((age / 0.16) * Math.PI) * 2);
          const sc = mix(colors.rain, colors.warm, lightAt(lights, sx, sy));
          buf.blend(sx - spread, sy - hgt, sc, 0.7 * k);
          buf.blend(sx + spread, sy - hgt, sc, 0.7 * k);
          if (age < 0.06) buf.blend(sx, sy - 1, sc, 0.8);
        }
      }
    }
  }

  /**
   * Rings on open water. Each slot fires 20–31 times per loop at hashed spots
   * inside `region`; points that miss the water are skipped.
   */
  ripples(
    buf: PixelBuffer,
    t: number,
    slots: number,
    isWater: IsWater,
    region: { x0: number; y0: number; x1: number; y1: number },
    lights: readonly Light[],
    seed = 0,
  ): void {
    const LOOP = this.o.loop.seconds;
    const { ripple, warm } = this.o.colors;
    for (let i = 0; i < slots; i++) {
      const n = 20 + Math.floor(rand(i, seed, 1) * 12);
      const u = (t * n) / LOOP + rand(i, seed, 2);
      const c = Math.floor(u) % n;
      const age = fract(u) * (LOOP / n);
      const life = 0.9;
      if (age > life) continue;
      const cx = region.x0 + rand(i, c, seed, 3) * (region.x1 - region.x0);
      const cy = region.y0 + rand(i, c, seed, 4) * (region.y1 - region.y0);
      if (!isWater(Math.round(cx), Math.round(cy))) continue;
      const k = age / life;
      const r = 0.8 + k * 5.5;
      const a = (1 - k) * 0.75;
      const col = mix(ripple, warm, lightAt(lights, cx, cy));
      // Ellipse ring, flattened by perspective; only the pixels that land on water.
      const steps = Math.max(8, Math.round(r * 6));
      let lx = -999;
      let ly = -999;
      for (let s = 0; s < steps; s++) {
        const ang = (s / steps) * Math.PI * 2;
        const px = Math.round(cx + Math.cos(ang) * r);
        const py = Math.round(cy + Math.sin(ang) * r * 0.36);
        if (px === lx && py === ly) continue;
        lx = px;
        ly = py;
        if (isWater(px, py)) buf.blend(px, py, col, a);
      }
      if (age < 0.08) buf.blend(cx, cy - 1, ripple, 0.9);
    }
  }
}
