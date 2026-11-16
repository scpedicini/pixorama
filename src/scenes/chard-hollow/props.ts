import type { PixelBuffer } from '../../engine/buffer';
import { type Color, hex, mix, scale } from '../../engine/color';
import { dmix } from '../../engine/dither';
import { Mask, paint } from '../../engine/mask';
import { TAU } from '../../engine/math';
import { clock, cyc, osc } from './timing';
import { Rng, rand } from '../../engine/rng';
import { drip } from '../../fx/drip';
import type { Light } from '../../fx/light';
import { branchAtX, DOOR } from './layout';
import type { Sprig } from './oak';
import { CHARD_STEMS, P, RAMPS } from './palette';

/* ───────────────────────────── Lantern ───────────────────────────── */

export class Lantern {
  readonly ax = 432;
  readonly ay: number;
  readonly chain = 38;
  /** Position of the lantern's centre this frame. */
  x = 0;
  y = 0;
  flicker = 1;

  constructor() {
    const b = branchAtX(this.ax);
    this.ay = Math.round(b.y + b.r * 0.7);
  }

  update(t: number): void {
    const swing = 0.055 * osc(t, 8) + 0.02 * osc(t, 13, 0.3);
    this.x = this.ax + Math.sin(swing) * this.chain;
    this.y = this.ay + Math.cos(swing) * this.chain + 7;
    // Candle flicker: a few incommensurate (but loop-whole) wobbles plus a stepped gutter.
    this.flicker = 0.88 + 0.06 * osc(t, 97) + 0.04 * osc(t, 151, 0.2) + 0.05 * (rand(Math.floor(cyc(t, 128, 0.37) * 128), 5) - 0.5);
  }

  light(): Light {
    return { x: this.x, y: this.y + 1, r: 96, color: P.warm, k: 0.62 * this.flicker };
  }

  draw(b: PixelBuffer, t: number): void {
    const { ax, ay } = this;
    const lx = Math.round(this.x);
    const ly = Math.round(this.y);
    // Chain: alternating link pixels.
    const n = Math.round(Math.hypot(lx - ax, ly - 8 - ay));
    for (let i = 0; i <= n; i++) {
      const k = i / n;
      const x = Math.round(ax + (lx - ax) * k);
      const y = Math.round(ay + (ly - 8 - ay) * k);
      b.set(x, y, i % 2 ? P.lampIron : mix(P.lampIron, P.warm, 0.25));
    }
    const iron = P.lampIron;
    const ironLit = mix(P.lampIron, P.warm, 0.35);
    // Ring + cap.
    b.set(lx, ly - 9, iron);
    b.fillRect(lx - 2, ly - 8, 5, 1, iron);
    b.fillRect(lx - 3, ly - 7, 7, 1, iron);
    b.fillRect(lx - 4, ly - 6, 9, 1, ironLit);
    // Glass body with a candle.
    for (let y = -5; y <= 4; y++)
      for (let x = -3; x <= 3; x++) {
        const d = Math.hypot(x * 1.2, (y + 0.5) * 0.8) / 4.5;
        b.set(lx + x, ly + y, dmix(P.flame, P.warmDeep, Math.min(1, d * 1.1 / this.flicker), lx + x, ly + y, 3));
      }
    // Frame bars.
    for (let y = -5; y <= 4; y++) {
      b.set(lx - 4, ly + y, iron);
      b.set(lx + 4, ly + y, iron);
      b.set(lx, ly + y, y < -1 || y > 2 ? ironLit : mix(P.flame, P.warm, 0.3));
    }
    // Candle flame: a 2px flicker.
    const fh = this.flicker > 0.9 ? 2 : 1;
    for (let i = 0; i < fh; i++) b.set(lx, ly - 1 - i, P.flame);
    b.set(lx, ly + 1, hex('#f4ead2'));
    b.set(lx, ly + 2, hex('#f4ead2'));
    // Base and finial.
    b.fillRect(lx - 4, ly + 5, 9, 1, iron);
    b.fillRect(lx - 2, ly + 6, 5, 1, iron);
    b.set(lx, ly + 7, iron);
    // Drip gathering under the finial and falling.
    drip(b, clock, t, lx, ly + 8, 150, 6, 5, mix(P.rainWarm, P.flame, 0.4));
  }
}

/* ─────────────────────────── Hashimoto kites ─────────────────────────── */

interface KiteString {
  ax: number;
  ay: number;
  discs: Array<{ d: number; r: number; front: Color; back: Color }>;
  swayN: number;
  swayA: number;
  spinN: number;
  phase: number;
  depth: number;
}

/**
 * Rain-charms strung from the great branch: strings of small painted discs
 * that turn on their threads, catching the lamplight — a nod to Jacob
 * Hashimoto's kite clouds, coloured like a bunch of rainbow chard.
 */
export class Kites {
  private strings: KiteString[] = [];

  constructor() {
    const rng = new Rng(808);
    const xs = [206, 218, 231, 244, 256, 270, 283, 297, 309, 322, 336, 350, 362];
    for (const [i, x0] of xs.entries()) {
      const x = x0 + rng.range(-2, 2);
      const b = branchAtX(x);
      const ay = Math.round(b.y + b.r * 0.75);
      // Longer strings in the middle make a hanging cloud shape.
      const mid = 1 - Math.abs(i - (xs.length - 1) / 2) / ((xs.length - 1) / 2);
      const count = Math.round(4 + mid * 6 + rng.range(-1, 1));
      const hue = rng.int(0, CHARD_STEMS.length - 1);
      const discs = [];
      let d = rng.range(7, 16);
      for (let j = 0; j < count; j++) {
        const front = CHARD_STEMS[(hue + Math.floor(j / 2)) % CHARD_STEMS.length];
        discs.push({ d, r: rng.range(2.3, 3.6), front, back: mix(P.chardIvory, front, 0.25) });
        d += rng.range(7, 10);
      }
      this.strings.push({
        ax: x,
        ay,
        discs,
        swayN: rng.int(5, 8),
        swayA: rng.range(0.03, 0.06),
        spinN: rng.int(2, 5) * (rng.next() < 0.5 ? -1 : 1),
        phase: rng.next(),
        depth: i % 3 === 1 ? 0 : 1,
      });
    }
  }

  draw(b: PixelBuffer, t: number, lights: readonly Light[], layer: 0 | 1): void {
    for (const s of this.strings) {
      if (s.depth !== layer) continue;
      const fog = layer === 0 ? 0.35 : 0;
      const sway = s.swayA * Math.sin(TAU * cyc(t, s.swayN, s.phase)) + 0.015 * Math.sin(TAU * cyc(t, 11, s.phase * 2));
      const pos = (d: number) => {
        const bend = Math.sin(TAU * cyc(t, 9, s.phase) + d * 0.04) * d * 0.015;
        return { x: s.ax + Math.sin(sway) * d + bend, y: s.ay + Math.cos(sway) * d };
      };
      const last = s.discs[s.discs.length - 1];
      const end = pos(last.d);
      // Thread.
      const steps = Math.round(last.d);
      for (let i = 0; i <= steps; i++) {
        const p = pos(i);
        b.blend(p.x, p.y, mix(P.inkCool, P.fog, fog), 0.45);
      }
      for (const [j, disc] of s.discs.entries()) {
        const p = pos(disc.d);
        const spin = TAU * cyc(t, Math.abs(s.spinN), s.phase + j * 0.09) * Math.sign(s.spinN);
        const c = Math.cos(spin);
        const face = c >= 0 ? disc.front : disc.back;
        const lit = Math.min(0.6, lightOn(lights, p.x, p.y));
        const col = mix(mix(face, P.warm, lit * 0.6), P.fog, fog);
        const rx = Math.max(0.35, Math.abs(c) * disc.r);
        const m = Mask.ellipse(p.x, p.y, rx, disc.r);
        // Shade the disc like a slightly cupped paper circle.
        m.forEach((x, y) => {
          let k = col;
          if (!m.has(x + (c >= 0 ? 1 : -1), y)) k = scale(col, 0.75);
          if (!m.has(x, y - 1) && m.has(x, y + 1)) k = mix(col, P.chardIvory, 0.35);
          b.set(x, y, k);
        });
        // Tiny wet glint.
        if (Math.abs(c) > 0.5) b.set(Math.round(p.x - rx * 0.4), Math.round(p.y - disc.r * 0.5), mix(col, hex('#ffffff'), 0.6));
      }
      // Each string sheds a drop now and then.
      drip(b, clock, t, Math.round(end.x), Math.round(end.y + last.r + 1), 120, 3 + (Math.abs(s.spinN) % 3), s.ax, P.rain);
    }
  }
}

function lightOn(lights: readonly Light[], x: number, y: number): number {
  let s = 0;
  for (const L of lights) {
    const d = Math.hypot(x - L.x, y - L.y) / L.r;
    if (d < 1) s += (1 - d) * L.k;
  }
  return s;
}

/* ───────────────────────────── Leaf sprigs ───────────────────────────── */

export function drawSprigs(b: PixelBuffer, t: number, sprigs: readonly Sprig[]): void {
  for (const s of sprigs) {
    const sway = 0.12 * osc(t, 6, s.seed * 0.01) + 0.05 * osc(t, 17, s.seed * 0.03);
    let x = s.x;
    let y = s.y;
    for (let i = 0; i < s.len; i++) {
      const a = sway * (i / s.len) * 1.6;
      x += Math.sin(a) * 1;
      y += Math.cos(a) * 1;
      b.set(x, y, P.barkDark);
      if (i > 2 && i % 3 === 0) {
        const side = (i / 3) % 2 ? 1 : -1;
        const lx = x + side * 2;
        const ly = y + 1;
        const col = i % 2 ? P.leaf : P.leafLight;
        paint(b, Mask.ellipse(lx, ly, 2.2, 1.4, side * 0.6 + a), col, { ink: false });
        b.set(lx + side, ly + 1, scale(col, 0.7));
      }
    }
    paint(b, Mask.ellipse(x, y + 1, 2, 2.4, sway), P.leafLight, { ink: false });
    drip(b, clock, t, Math.round(x), Math.round(y + 4), 140, 4, s.seed, P.rain);
  }
}

/* ─────────────────────────────── The door ─────────────────────────────── */

/** Draw the oak door, `open` from 0 (shut) to 1 (wide). Returns the light spilling out. */
export function drawDoor(b: PixelBuffer, open: number): Light | null {
  const { x0, x1, top, bottom } = DOOR;
  const cx = (x0 + x1) / 2;
  const rr = (x1 - x0) / 2;
  const inArch = (x: number, y: number) => {
    if (y > bottom || x < x0 || x > x1) return false;
    if (y >= top + rr) return true;
    const dx = x + 0.5 - cx;
    const dy = y + 0.5 - (top + rr);
    return dx * dx + dy * dy <= rr * rr;
  };
  // Warm interior.
  if (open > 0) {
    for (let y = top; y <= bottom; y++)
      for (let x = x0; x <= x1; x++)
        if (inArch(x, y)) b.set(x, y, dmix(P.window, P.warmDeep, (y - top) / (bottom - top) + 0.1, x, y, 3));
  }
  // Panel swings in on its left hinge: its visible width shrinks.
  const w = (x1 - x0 + 1) * (1 - open * 0.82);
  const plank = RAMPS.wood;
  for (let y = top; y <= bottom; y++)
    for (let x = x0; x < x0 + w; x++) {
      if (!inArch(x, y)) continue;
      const u = (x - x0) / Math.max(1, w);
      let c = (Math.floor(u * 5) % 2 ? plank.mid : scale(plank.mid, 0.92)) as Color;
      if (Math.abs(u * 5 - Math.round(u * 5)) < 0.12) c = plank.lo;
      if (y === top + rr + 4 || y === bottom - 8) c = P.lampIron; // strap hinges
      b.set(x, y, mix(c, P.barkDeep, open * 0.35));
    }
  // Knob.
  if (open < 0.4) b.set(Math.round(x0 + w - 4), Math.round(top + rr + 10), P.chardSaffron);
  if (open <= 0) return null;
  return { x: cx, y: bottom + 4, r: 46, color: P.warm, k: 0.55 * open, squash: 0.4 };
}

/* ─────────────────────────── Small flickers ─────────────────────────── */

export function flicker(t: number, seed: number): number {
  return 0.85 + 0.08 * osc(t, 31 + (seed % 7), rand(seed)) + 0.07 * (rand(Math.floor(cyc(t, 64, rand(seed, 2)) * 64), seed) - 0.5);
}

export function drawPennant(b: PixelBuffer, t: number, x: number, y: number): void {
  for (let i = 0; i < 8; i++) {
    const wave = Math.sin(TAU * cyc(t, 20) - i * 0.7) * i * 0.18;
    const h = Math.max(1, Math.round(3 - i * 0.35));
    for (let j = 0; j < h; j++) b.set(x + i, Math.round(y + j + wave), mix(P.chardCrimson, P.fog, 0.3));
  }
}
