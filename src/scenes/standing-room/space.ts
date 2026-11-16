/*
 * The void. Inky black with a little nebula; a chalk-white moon with a small
 * ochre moon of its own; a flat ochre sun, carved like one of Ben Nicholson's
 * reliefs; whirlpools of stars that spiral inward for ever; and, under the
 * island, the great flattened whirlpool everything is falling toward.
 */
import { PixelBuffer } from '../../engine/buffer';
import { type Color, mix } from '../../engine/color';
import { dmix } from '../../engine/dither';
import { bump, clamp, smoothstep, TAU } from '../../engine/math';
import { fbm2, rand } from '../../engine/rng';
import { tone } from '../../engine/shade';
import { H, W } from './layout';
import { P } from './palette';
import { cyc, since } from './timing';

export const MOON = { x: 568, y: 62, r: 38 };
export const SUN_AT = { x: 62, y: 44, r: 12 };

interface Swirl {
  x: number;
  y: number;
  rOut: number;
  rIn: number;
  /** Vertical squash: 1 for a whirl seen face-on, less for one lying flat. */
  flat: number;
  /** Spiral lanes, and sparks per lane. Each spark moves up one place per loop, so a trip to the eye takes `per` loops. */
  lanes: number;
  per: number;
  /** Turns a lane winds on its way in. */
  turns: number;
  dir: number;
  colors: Color[];
  bright: number;
  seed: number;
}

const SWIRLS: Swirl[] = [
  // The drain beneath the island.
  { x: 320, y: 322, rOut: 300, rIn: 12, flat: 0.3, lanes: 110, per: 4, turns: 5, dir: 1, colors: [P.starBlue, P.rim, P.chalk, P.violet, P.starMid], bright: 0.95, seed: 1 },
  { x: 196, y: 46, rOut: 66, rIn: 3, flat: 1, lanes: 110, per: 1, turns: 2.5, dir: -1, colors: [P.chalk, P.starGold, P.starBlue], bright: 1, seed: 2 },
  { x: 600, y: 214, rOut: 64, rIn: 3, flat: 0.9, lanes: 100, per: 1, turns: 2.4, dir: 1, colors: [P.chalk, P.starBlue, P.starRose], bright: 1, seed: 3 },
  { x: 44, y: 212, rOut: 60, rIn: 3, flat: 0.95, lanes: 96, per: 1, turns: 2.4, dir: -1, colors: [P.starGold, P.chalk, P.starBlue], bright: 1, seed: 4 },
  { x: 452, y: 20, rOut: 34, rIn: 2, flat: 1, lanes: 40, per: 1, turns: 2.2, dir: 1, colors: [P.starRose, P.chalk], bright: 0.9, seed: 5 },
];

const SHOOTERS = [
  { at: 3.2, x: 250, y: 4, dx: -150, dy: 62 },
  { at: 11.7, x: 640, y: 120, dx: -120, dy: 70 },
  { at: 18.4, x: 30, y: 96, dx: 96, dy: 84 },
];

export class Space {
  readonly far = new PixelBuffer(W, H);
  private twinkles: Array<{ x: number; y: number; n: number; off: number; c: Color; big: boolean }> = [];

  constructor() {
    this.paintVoid();
    this.paintStars();
    this.paintSwirlBeds();
    this.paintSun();
    this.paintMoon();
  }

  private paintVoid(): void {
    const d = this.far.data;
    for (let y = 0; y < H; y++)
      for (let x = 0; x < W; x++) {
        const n = fbm2(x / 120, y / 90, 7, 64, 3);
        const m = fbm2(x / 70 + 30, y / 70, 19, 64, 2);
        let c = dmix(P.void, P.deep, clamp(0.2 + (n - 0.5) * 1.6), x, y, 4);
        const v = smoothstep(0.54, 0.8, n);
        if (v > 0) {
          const hue = m > 0.58 ? P.magenta : m > 0.47 ? P.violet : m > 0.38 ? P.indigo : P.teal;
          c = dmix(c, hue, v * 0.62, x, y, 4);
        }
        d[y * W + x] = c;
      }
  }

  private paintStars(): void {
    const b = this.far;
    for (let i = 0; i < 620; i++) {
      const x = Math.floor(rand(i, 1) * W);
      const y = Math.floor(rand(i, 2) * H);
      const k = rand(i, 3);
      if (k < 0.66) b.set(x, y, P.starDim);
      else if (k < 0.9) b.set(x, y, P.starMid);
      else {
        b.set(x, y, P.chalk);
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) b.blend(x + dx, y + dy, P.starMid, 0.5);
      }
    }
    for (let i = 0; i < 84; i++) {
      const tint = rand(i, 13);
      this.twinkles.push({
        x: Math.floor(rand(i, 11) * W),
        y: Math.floor(rand(i, 12) * H),
        n: 4 + Math.floor(rand(i, 14) * 9),
        off: rand(i, 15),
        c: tint < 0.5 ? P.chalk : tint < 0.72 ? P.starBlue : tint < 0.9 ? P.starGold : P.starRose,
        big: rand(i, 16) < 0.3,
      });
    }
  }

  /** A dim bed of light under each whirl, so the moving sparks have something to turn in. */
  private paintSwirlBeds(): void {
    const b = this.far;
    for (const s of SWIRLS) {
      const ry = s.rOut * s.flat;
      for (let y = Math.max(0, Math.floor(s.y - ry)); y < Math.min(H, s.y + ry); y++)
        for (let x = Math.max(0, Math.floor(s.x - s.rOut)); x < Math.min(W, s.x + s.rOut); x++) {
          const dx = x + 0.5 - s.x;
          const dy = (y + 0.5 - s.y) / s.flat;
          const r = Math.hypot(dx, dy) / s.rOut;
          if (r >= 1) continue;
          // Two spiral arms, brightest at the eye.
          const th = Math.atan2(dy, dx);
          const arm = 0.5 + 0.5 * Math.cos(2 * (th * s.dir + Math.log(r + 0.03) * 2.6) + s.seed);
          const v = Math.pow(1 - r, 1.5) * (0.25 + 0.75 * arm);
          const i = y * W + x;
          b.data[i] = dmix(b.data[i], P.indigo, clamp(v * (s.flat < 0.5 ? 2.2 : 3.2)), x, y, 4);
          if (r < 0.5) b.data[i] = dmix(b.data[i], P.violet, clamp((0.5 - r) * 2.4 * (0.4 + 0.6 * arm)), x, y, 4);
          if (r < 0.16) b.data[i] = dmix(b.data[i], s.colors[0], clamp((0.16 - r) * 5), x, y, 4);
        }
    }
  }

  private paintSun(): void {
    const b = this.far;
    const { x: cx, y: cy, r } = SUN_AT;
    for (let y = cy - 44; y <= cy + 44; y++)
      for (let x = cx - 44; x <= cx + 44; x++) {
        if (x < 0 || y < 0 || x >= W || y >= H) continue;
        const dx = x + 0.5 - cx;
        const dy = y + 0.5 - cy;
        const d = Math.hypot(dx, dy);
        const i = y * W + x;
        if (d > r + 0.3) {
          b.data[i] = dmix(b.data[i], P.ochreLo, clamp(1 - (d - r) / 30) ** 2 * 0.6, x, y, 5);
          continue;
        }
        // A flat disc with a carved inner ring: a relief, not a ball.
        let c: Color = P.sun;
        if (d > r - 1.2) c = dx + dy < 0 ? P.sunHi : P.ochre;
        else if (d < r * 0.5) c = d > r * 0.5 - 1.1 ? (dx + dy < 0 ? P.ochre : P.sunHi) : mix(P.sun, P.sunHi, 0.45);
        b.data[i] = c;
      }
  }

  /** The moon: a chalk-white ball lit from the sun's side, with grey seas and a scatter of small craters. */
  private paintMoon(): void {
    const b = this.far;
    const { x: cx, y: cy, r } = MOON;
    const ramp = [P.slate, P.reliefDeep, P.reliefLo, P.relief, P.reliefHi];
    const craters: Array<[number, number, number]> = [];
    for (let i = 0; i < 9; i++) {
      const a = rand(i, 301) * TAU;
      const d = Math.sqrt(rand(i, 302)) * (r - 7);
      craters.push([Math.cos(a) * d, Math.sin(a) * d, 1.6 + rand(i, 303) * 2.4]);
    }
    for (let y = cy - r - 12; y <= cy + r + 12; y++)
      for (let x = cx - r - 12; x <= cx + r + 12; x++) {
        if (x < 0 || y < 0 || x >= W || y >= H) continue;
        const dx = x + 0.5 - cx;
        const dy = y + 0.5 - cy;
        const d = Math.hypot(dx, dy);
        const i = y * W + x;
        if (d > r + 0.3) {
          b.data[i] = dmix(b.data[i], P.slate, clamp(1 - (d - r) / 11) ** 2 * 0.5, x, y, 4);
          continue;
        }
        // A sphere: the normal leans toward the sun, up and to the left.
        const nz = Math.sqrt(Math.max(0, 1 - (d / r) ** 2));
        let v = 0.34 + 0.62 * clamp((-dx * 0.62 - dy * 0.5) / r + nz * 0.6);
        // Seas: broad, soft, a tone or two darker.
        const sea = fbm2(x / 17 + 3, y / 15, 77, 256, 3);
        if (sea > 0.56) v -= 0.2;
        else if (sea > 0.52) v -= 0.1;
        // Craters: a shaded sunward wall, a lit far wall.
        for (const [kx, ky, kr] of craters) {
          const cd = Math.hypot(dx - kx, dy - ky);
          if (cd > kr + 0.6) continue;
          const side = (dx - kx + (dy - ky)) / kr;
          v += cd > kr - 0.9 ? (side > 0 ? 0.2 : -0.24) : -0.1;
        }
        b.data[i] = tone(ramp, v, x, y, 3);
      }
  }

  draw(out: PixelBuffer, t: number): void {
    out.copyFrom(this.far);
    this.drawSwirls(out, t);
    this.drawTwinkles(out, t);
    this.drawSunRays(out, t);
    this.drawMoonlet(out, t);
    this.drawShooters(out, t);
  }

  /**
   * Sparks spiralling in to each eye, each trailing a short arc. Every spark
   * in a lane is identical and they sit one place apart, so when the loop
   * wraps each has simply become the one ahead of it.
   */
  private drawSwirls(out: PixelBuffer, t: number): void {
    const d = out.data;
    const turn = cyc(t, 1);
    for (const s of SWIRLS) {
      const ratio = s.rIn / s.rOut;
      for (let i = 0; i < s.lanes; i++) {
        const lane = 0.72 + rand(i, s.seed, 2) * 0.5;
        const th0 = rand(i, s.seed, 3) * TAU;
        const col = s.colors[Math.floor(rand(i, s.seed, 4) * s.colors.length)];
        const shine = s.bright * (0.4 + 0.6 * rand(i, s.seed, 5));
        const tail = 5 + Math.floor(rand(i, s.seed, 6) * 7);
        const first = rand(i, s.seed, 1);
        for (let m = 0; m < s.per; m++) {
          const p = (m + ((first + turn) % 1)) / s.per;
          const glow = bump(p) * shine;
          for (let j = 0; j < tail; j++) {
            const q = p - (j * 0.0028) / s.per;
            if (q < 0) break;
            const r = s.rOut * lane * Math.pow(ratio, q);
            const th = th0 + s.dir * TAU * s.turns * Math.pow(q, 1.8);
            const x = Math.floor(s.x + Math.cos(th) * r);
            const y = Math.floor(s.y + Math.sin(th) * r * s.flat);
            if (x < 0 || y < 0 || x >= W || y >= H) continue;
            const k = glow * (1 - j / tail);
            if (k < 0.06) continue;
            const idx = y * W + x;
            d[idx] = mix(d[idx], col, k);
          }
        }
      }
    }
  }

  private drawTwinkles(out: PixelBuffer, t: number): void {
    for (const s of this.twinkles) {
      const v = 0.5 + 0.5 * Math.sin(TAU * cyc(t, s.n, s.off));
      out.blend(s.x, s.y, s.c, 0.35 + 0.65 * v);
      if (v > 0.55) for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) out.blend(s.x + dx, s.y + dy, s.c, (v - 0.55) * 1.5);
      if (s.big && v > 0.82) for (const [dx, dy] of [[2, 0], [-2, 0], [0, 2], [0, -2]]) out.blend(s.x + dx, s.y + dy, s.c, (v - 0.82) * 3);
    }
  }

  /** Twelve naive rays, long and short by turns, wheeling slowly round the sun. */
  private drawSunRays(out: PixelBuffer, t: number): void {
    const { x: cx, y: cy, r } = SUN_AT;
    const turn = (TAU / 6) * cyc(t, 2);
    const pulse = 0.5 + 0.5 * Math.sin(TAU * cyc(t, 8));
    for (let i = 0; i < 12; i++) {
      const a = turn + (i * TAU) / 12;
      const len = (i & 1 ? 6 : 11) + pulse * (i & 1 ? 1.5 : 2.5);
      const ux = Math.cos(a);
      const uy = Math.sin(a);
      for (let k = 0; k < len; k++) {
        const w = 1.6 * (1 - k / len);
        for (let s = -w; s <= w; s += 0.5) {
          const x = cx + ux * (r + 3 + k) - uy * s;
          const y = cy + uy * (r + 3 + k) + ux * s;
          out.set(x, y, k < len * 0.5 ? P.sun : P.ochre);
        }
      }
    }
  }

  /** A small ochre moon of the moon, crossing in front and passing behind. */
  private drawMoonlet(out: PixelBuffer, t: number): void {
    const a = TAU * cyc(t, 1, 0.2);
    const x = MOON.x + Math.cos(a) * 60 + Math.sin(a) * 6;
    const y = MOON.y + Math.sin(a) * 15 - Math.cos(a) * 8;
    const behind = Math.sin(a) < 0;
    for (let dy = -4; dy <= 4; dy++)
      for (let dx = -4; dx <= 4; dx++) {
        const dd = Math.hypot(dx + 0.5, dy + 0.5);
        if (dd > 4.2) continue;
        const px = Math.floor(x + dx);
        const py = Math.floor(y + dy);
        if (behind && Math.hypot(px + 0.5 - MOON.x, py + 0.5 - MOON.y) < MOON.r + 0.5) continue;
        out.set(px, py, dd > 3 ? (dx + dy < 0 ? P.sunHi : P.ochreLo) : P.ochre);
      }
  }

  private drawShooters(out: PixelBuffer, t: number): void {
    for (const s of SHOOTERS) {
      const u = since(t, s.at) / 0.9;
      if (u >= 1) continue;
      const head = u * 1.25;
      for (let j = 0; j < 46; j++) {
        const q = head - j * 0.008;
        if (q < 0 || q > 1) continue;
        const k = (1 - j / 46) * bump(clamp(u * 0.9 + 0.05));
        out.blend(s.x + s.dx * q, s.y + s.dy * q, j < 3 ? P.chalk : P.starBlue, k);
        if (j < 8) out.blend(s.x + s.dx * q, s.y + s.dy * q + 1, P.starBlue, k * 0.5);
      }
    }
  }
}
