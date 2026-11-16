/**
 * Water: the stream out of the bitten cloud, the drops (glass beads, after
 * Man Ray's "Larmes"), the spill off the giraffe's chin, and the puddle that
 * forms on the cracked clay and then steams away.
 */
import type { PixelBuffer } from '../../engine/buffer';
import { type Color, mix } from '../../engine/color';
import { dmix, dpass } from '../../engine/dither';
import { clamp, fract, smoothstep, TAU } from '../../engine/math';
import { noise1, noise2, rand } from '../../engine/rng';
import { drawSmoke } from '../../fx/smoke';
import type { Mouth } from './giraffe';
import { H, PUDDLE, W } from './layout';
import { P, WATER } from './palette';
import { cloudAt, spoutAt, streamWidth } from './story';
import { clock, cyc, EV, LOOP, osc } from './timing';

/** Puddle size 0..1 over the loop. */
export function puddleSize(t: number): number {
  return smoothstep(EV.pour + 0.6, EV.drink + 6, t) * (1 - smoothstep(EV.last + 0.6, LOOP - 0.8, t));
}

/** Damp ground lingers a little after the water has gone. */
function wetSize(t: number): number {
  return smoothstep(EV.pour + 0.3, EV.drink + 5, t) * (1 - smoothstep(EV.last + 2.5, LOOP - 0.1, t));
}

/** Noise cells a thin stream's beads travel per loop, and the bead noise's period. */
const BEAD_CELLS = 1944;

/** The puddle's area of the screen. */
const PB = {
  x0: Math.floor(PUDDLE.x - PUDDLE.rx * 2),
  y0: Math.floor(PUDDLE.y - PUDDLE.ry * 2.4),
  w: Math.ceil(PUDDLE.rx * 4) + 1,
  h: Math.ceil(PUDDLE.ry * 5) + 1,
} as const;

/**
 * Each pixel's distance from the puddle centre, in units of the full-size
 * puddle's wobbly rim (so "inside at size k" is just q < k^0.6).
 */
const SHAPE = (() => {
  const a = new Float32Array(PB.w * PB.h);
  for (let j = 0; j < PB.h; j++)
    for (let i = 0; i < PB.w; i++) {
      const dx = (PB.x0 + i + 0.5 - PUDDLE.x) / PUDDLE.rx;
      const dy = (PB.y0 + j + 0.5 - PUDDLE.y) / PUDDLE.ry;
      const ang = Math.atan2(dy, dx);
      const wob = 1 + 0.22 * (noise1(((ang + Math.PI) / TAU) * 7, 81, 7) - 0.5) * 2;
      a[j * PB.w + i] = Math.sqrt(dx * dx + dy * dy) / wob;
    }
  return a;
})();
const GLINT = (() => {
  const a = new Float32Array(PB.w * PB.h);
  for (let j = 0; j < PB.h; j++) for (let i = 0; i < PB.w; i++) a[j * PB.w + i] = noise2((PB.x0 + i) / 3, PB.y0 + j, 83);
  return a;
})();

/** Depth 0..1 inside the puddle at size k (scaled by `grow`), or −1 outside. */
function inPuddle(x: number, y: number, k: number, grow = 1): number {
  if (k <= 0.01) return -1;
  const i = x - PB.x0;
  const j = y - PB.y0;
  if (i < 0 || j < 0 || i >= PB.w || j >= PB.h) return -1;
  const q = SHAPE[j * PB.w + i] / (k ** 0.6 * grow);
  return q < 1 ? 1 - q : -1;
}

export class Water {
  /** Damp clay and the puddle, under the giraffe's shadow. */
  drawGround(out: PixelBuffer, t: number): void {
    const k = puddleSize(t);
    const wk = wetSize(t);
    if (wk <= 0.01) return;
    for (let y = Math.max(0, PB.y0); y < Math.min(H, PB.y0 + PB.h); y++)
      for (let x = Math.max(0, PB.x0); x < Math.min(W, PB.x0 + PB.w); x++) {
        const i = y * W + x;
        const damp = inPuddle(x, y, wk, 1.5);
        if (damp < 0) continue;
        const d = inPuddle(x, y, k);
        if (d < 0) {
          // Darkened, wet clay with a dithered edge.
          const e = clamp(damp * 4);
          if (dpass(e, x, y)) out.data[i] = mix(out.data[i], P.wet, 0.5);
          continue;
        }
        // Mirror of the sky: pale toward the far edge, deeper near us.
        const v = (y - (PUDDLE.y - PUDDLE.ry)) / (PUDDLE.ry * 2);
        let c = dmix(WATER[3], WATER[1], clamp(v * 1.1), x, y, 4);
        if (d < 0.08) c = mix(P.wetLo, WATER[1], 0.3);
        else if (d < 0.16) c = mix(c, WATER[0], 0.35);
        // Glints of the sun that wink on and off.
        const g = GLINT[(y - PB.y0) * PB.w + (x - PB.x0)] + 0.25 * osc(t, 24, rand(x, y));
        if (d > 0.2 && g > 0.86) c = WATER[4];
        out.data[i] = c;
      }
    this.drawRipples(out, t, k);
  }

  /** Rings spreading from where the water lands. */
  private drawRipples(out: PixelBuffer, t: number, k: number): void {
    if (k < 0.08) return;
    const flowing = streamWidth(t) > 0.5 || (t > EV.leak && t < EV.last + 0.3);
    const lx = PUDDLE.x - 4;
    for (let r = 0; r < 4; r++) {
      const ph = cyc(t, 64, r / 4);
      const age = ph;
      // Rings only spawn while water is falling; they still finish spreading after.
      const born = t - ph * (LOOP / 64);
      if (!flowing && !(born > EV.leak && born < EV.last + 0.3)) continue;
      const rad = 2 + age * 22 * k;
      const a = 0.7 * (1 - age);
      for (let s = 0; s < 40; s++) {
        const ang = (s / 40) * TAU;
        const x = Math.round(lx + Math.cos(ang) * rad);
        const y = Math.round(PUDDLE.y + Math.sin(ang) * rad * 0.26);
        if (inPuddle(x, y, k) < 0.08) continue;
        out.blend(x, y, WATER[4], a);
      }
    }
  }

  /** Steam off the drying puddle. */
  drawSteam(out: PixelBuffer, t: number): void {
    const k = puddleSize(t);
    const a = 0.3 * smoothstep(EV.last + 0.5, EV.last + 2, t) * smoothstep(0, 0.3, k);
    if (a <= 0.02) return;
    for (let i = 0; i < 3; i++)
      drawSmoke(out, clock, t, PUDDLE.x - 24 + i * 22, PUDDLE.y - 2, {
        puffs: 5,
        cycles: 12 + i,
        rise: 26,
        drift: 8,
        r0: 1,
        r1: 5,
        color: WATER[4],
        alpha: a,
        seed: i + 3,
      });
  }

  /** The stream, drops and spray. Drawn over the giraffe's head. */
  draw(out: PixelBuffer, t: number, mouth: Mouth): void {
    const c = cloudAt(t);
    const sp = spoutAt(c);
    const ground = PUDDLE.y;
    const w = streamWidth(t);
    const caught = mouth.open && Math.abs(mouth.x - sp.x) < 4 && mouth.y > sp.y;
    if (w > 0) {
      const bottom = caught ? Math.round(mouth.y) : ground;
      this.column(out, t, sp.x, sp.y, bottom, w, 0);
      if (caught) {
        // Overflow spills off the chin and on down to the ground.
        this.column(out, t, Math.round(mouth.chinX), Math.round(mouth.chinY), ground, Math.max(1.2, w * 0.75), 1);
        this.spray(out, t, mouth.x, mouth.y, w);
        this.dribble(out, t, mouth.chinX, mouth.chinY, ground, w);
      }
      this.splash(out, t, caught ? mouth.chinX : sp.x, ground, caught ? w * 0.5 : w);
    }
    // Leaking before the stream opens, and drops after it closes.
    if ((t > EV.leak && t < EV.pour + 0.3) || (t > EV.drips - 0.2 && t < EV.last + 0.5)) this.drops(out, t, sp.x, sp.y, caught ? mouth.y : ground);
  }

  /** A falling column of water, `w` px wide. */
  private column(out: PixelBuffer, t: number, x: number, y0: number, y1: number, w: number, seed: number): void {
    const flow = cyc(t, 540) * 9;
    const wav = cyc(t, 40) * TAU;
    // Beads slide 1944 noise cells per loop (the old speed); with the noise period also 1944, the seam is invisible.
    const beads = cyc(t, 1) * BEAD_CELLS;
    for (let y = y0; y < y1; y++) {
      if (y < 0 || y >= H) continue;
      const fall = (y - y0) / 220;
      let hw = (w / 2) * (1 - fall * 0.3) * (1 + 0.16 * Math.sin(y * 0.37 + cyc(t, 56) * TAU));
      // Thin streams break into beads.
      if (w < 1.4 && noise1(y / 5 - beads, 90 + seed, BEAD_CELLS) < 0.45) continue;
      hw = Math.max(0.5, hw);
      const cx = x + 0.6 * Math.sin(y * 0.19 - wav) * Math.min(1, w / 2);
      const a = Math.floor(cx - hw + 0.5);
      const b = Math.floor(cx + hw - 0.5);
      for (let px = a; px <= b; px++) {
        const k = b === a ? 0 : ((px - a) / (b - a)) * 2 - 1;
        const streak = fract((y - flow) / 9 + rand(px - x + 7, seed, 91)) < 0.22;
        let col: Color;
        let al = 0.88;
        if (k > 0.55) col = WATER[4];
        else if (k < -0.55) col = WATER[1];
        else {
          col = streak ? WATER[4] : WATER[2];
          al = 0.78;
        }
        if (y - y0 < 2) al *= 0.6;
        out.blend(px, y, col, al);
      }
    }
  }

  /** Beads of water flicked off the muzzle. */
  private spray(out: PixelBuffer, t: number, x: number, y: number, w: number): void {
    const n = Math.round(6 + w * 3);
    for (let i = 0; i < n; i++) {
      const cycles = 52 + (i % 5) * 4;
      const off = rand(i, 95);
      const ph = cyc(t, cycles, off);
      const life = LOOP / cycles;
      const age = ph * life;
      // Which flight this is, counted on the same shifted clock as `ph` so it can't change mid-air.
      const flight = Math.floor(clock.wrap(t) / life + off) % cycles;
      const dir = rand(i, flight, 96) < 0.5 ? -1 : 1;
      const vx = dir * (10 + 16 * rand(i, 97));
      const vy = -10 - 18 * rand(i, 98);
      const bx = x + vx * age;
      const by = y + vy * age + 0.5 * 160 * age * age;
      bead(out, bx, by, 1 - ph);
    }
  }

  /** Beads shaken loose from the spill, falling alongside it. */
  private dribble(out: PixelBuffer, t: number, x: number, y: number, ground: number, w: number): void {
    const n = Math.round(5 + w * 2);
    for (let i = 0; i < n; i++) {
      const cycles = 20 + (i % 6) * 2;
      const age = clock.local(t, cycles, rand(i, 110));
      const vx = (rand(i, 111) - 0.5) * 12;
      const by = y + 20 * age + 0.5 * 420 * age * age;
      if (by > ground - 1) continue;
      bead(out, x + vx * age + (i % 2 ? 1.5 : -1.5), by, 0.9);
    }
  }

  /** Crown of droplets where water hits the ground. */
  private splash(out: PixelBuffer, t: number, x: number, y: number, w: number): void {
    const n = Math.round(3 + w * 2);
    for (let i = 0; i < n; i++) {
      const cycles = 64 + (i % 4) * 5;
      const ph = cyc(t, cycles, rand(i, 99));
      const age = ph * (LOOP / cycles);
      const a = Math.PI * (0.1 + 0.8 * rand(i, 100));
      const sp = 10 + 14 * rand(i, 101);
      const bx = x + Math.cos(a) * sp * age * (i % 2 ? 1 : -1);
      const by = y - Math.sin(a) * sp * age * 1.4 + 0.5 * 140 * age * age;
      if (by > y + 1) continue;
      bead(out, bx, by, 1 - ph);
    }
    out.blend(x - 1, y - 1, WATER[4], 0.7);
    out.blend(x + 1, y - 1, WATER[4], 0.7);
    out.blend(x, y - 2, WATER[3], 0.5 + 0.3 * osc(t, 64));
  }

  /** Single drops swelling and falling from the spout. */
  private drops(out: PixelBuffer, t: number, x: number, y0: number, y1: number): void {
    // A drop every ~0.42 s (two interleaved trains of 38 per loop); only those inside the drip windows are drawn.
    for (let k = 0; k < 2; k++) {
      const age = clock.local(t, 38, k * 0.5) - 0.15;
      if (age < 0) {
        // Swelling at the lip.
        out.blend(x, y0 + 1, WATER[3], 0.5 + age * -2);
        continue;
      }
      const y = y0 + 1 + 0.5 * 800 * age * age;
      if (y > y1) continue;
      bead(out, x, y, 1);
    }
  }
}

/** A glass bead of water: body, dark edge and a catchlight. */
function bead(out: PixelBuffer, x: number, y: number, k: number): void {
  if (k < 0.1) return;
  const ix = Math.round(x);
  const iy = Math.round(y);
  out.blend(ix, iy, WATER[2], 0.9 * k);
  out.blend(ix, iy + 1, WATER[1], 0.8 * k);
  out.blend(ix, iy - 1, WATER[4], 0.85 * k);
  if (k > 0.5) out.blend(ix + 1, iy, WATER[3], 0.5 * k);
}
