import type { PixelBuffer } from '../../engine/buffer';
import { type Color, mix } from '../../engine/color';
import { bayer, dmix } from '../../engine/dither';
import { Mask } from '../../engine/mask';
import { clamp, smoothstep, TAU } from '../../engine/math';
import { fbm2, noise2, Rng } from '../../engine/rng';
import { blob, each } from './forms';
import { Canvas, type Firelight, shaded, SUN, tone } from './light';
import { floorY, H, HOLE, HORIZON, KNIGHTS, MOON, W } from './layout';
import { marsh } from './marsh';
import { GRASS, GRASS_FAR, night, P } from './palette';
import { cyc, since } from './timing';

interface Star {
  i: number;
  /** Peak brightness, whole twinkles per loop, and where in the twinkle it starts. */
  k: number;
  n: number;
  ph: number;
  sky: Color;
  warm: boolean;
  /** Bright enough to throw a little cross of glare. */
  big: boolean;
}

/** When the shooting star falls, and how long it takes. */
const METEOR = { at: 9.4, for: 0.7 } as const;

/** How much of the oven's light pools on the grass at (x, y): strongest right under the opening. */
function poolAt(x: number, y: number): number {
  if (y < floorY(x) - 6) return 0;
  const u = (x - HOLE.x) / 250;
  const v = (y - (floorY(HOLE.x) + 4)) / 90;
  let k = clamp(1 - Math.sqrt(u * u + v * v)) ** 2 * 2.1;
  // The knights sit in the light and throw long shadows away from it.
  for (const [cx, cy, rx, ry] of [
    [KNIGHTS.left.x - 46, KNIGHTS.left.y + 3, 64, 11],
    [KNIGHTS.right.x + 46, KNIGHTS.right.y + 3, 64, 11],
    [KNIGHTS.back.x, KNIGHTS.back.y + 20, 40, 24],
  ] as const) {
    const q = ((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2;
    if (q < 1) k *= 0.25 + 0.75 * q;
  }
  return k;
}

/**
 * Everything behind the dragon: a Romantic night sky (a full moon behind
 * drifting wisps, a towering cumulus silvered along one edge, more stars
 * than the sky strictly needs, a ruined abbey on the far hill) and the
 * meadow, dark except where the oven lights it.
 */
export class Backdrop {
  readonly cv = new Canvas(W, H);
  private light: Firelight;
  private stars: Star[] = [];
  /** Sky pixels with cloud across them, however thin: no star shows there. */
  private cloudy = new Uint8Array(W * H);

  /** `hidden` says which frame pixels something nearer always covers, so nothing need twinkle there. */
  constructor(hidden: (i: number) => boolean) {
    this.paintSky();
    this.paintClouds();
    this.paintHills();
    this.buildStars(hidden);
    this.paintMeadow();
    this.paintPiles();
    this.light = this.cv.seal();
  }

  draw(out: PixelBuffer, t: number, I: number): void {
    out.data.set(this.cv.buf.data);
    this.light.apply(out.data, I);
    this.drawStars(out, t);
    this.drawMeteor(out, t);
  }

  /* ───────────────────────────── sky ───────────────────────────── */

  private paintSky(): void {
    const cv = this.cv;
    const stops = [P.sky0, P.sky1, P.sky2, P.sky3, P.sky4, P.sky5];
    for (let y = 0; y < H; y++)
      for (let x = 0; x < W; x++) {
        // Deepest overhead, paling to the horizon, and washed with light round the moon.
        const toMoon = clamp(1 - Math.hypot(x - MOON.x, (y - MOON.y) * 1.15) / 190);
        const f = clamp(y / HORIZON + toMoon * toMoon * 0.42 - 0.04) * (stops.length - 1);
        const i = Math.min(stops.length - 2, Math.floor(f));
        let c = dmix(stops[i], stops[i + 1], f - i, x, y, 6);
        c = dmix(c, P.moonGlow, toMoon ** 4 * 0.8, x, y, 7);
        cv.putFinal(x, y, c);
      }
    // Star dust: hundreds of faint fixed points, thickest in a band across the top of the sky.
    const rng = new Rng(1811);
    for (let n = 0; n < 900; n++) {
      const x = rng.int(0, W - 1);
      const band = 34 + (x - 320) * 0.07;
      const y = Math.round(rng.next() < 0.6 ? band + (rng.next() + rng.next() - 1) * 46 : rng.range(0, HORIZON - 14));
      if (y < 0 || y >= HORIZON - 12) continue;
      const nearMoon = Math.hypot(x - MOON.x, y - MOON.y) < MOON.r + 26;
      if (nearMoon) continue;
      cv.putFinal(x, y, mix(cv.buf.get(x, y), rng.next() < 0.2 ? P.starWarm : P.star, 0.16 + rng.next() ** 2 * 0.5));
    }
    // The moon: full, with its seas.
    for (let y = -MOON.r; y <= MOON.r; y++)
      for (let x = -MOON.r; x <= MOON.r; x++) {
        const q = Math.hypot(x + 0.5, y + 0.5) / MOON.r;
        if (q > 1) continue;
        const sea = fbm2((x + 40) / 7, (y + 40) / 6, 77, 1 << 20, 3);
        let c = sea > 0.56 ? P.moonShade : P.moon;
        if (sea > 0.66) c = mix(P.moonShade, P.moonGlow, 0.45);
        // A breath of limb darkening.
        if (q > 0.86) c = mix(c, P.moonGlow, (q - 0.86) * 3);
        cv.putFinal(MOON.x + x, MOON.y + y, c);
      }
  }

  private cloud(puffs: ReadonlyArray<readonly [number, number, number]>, seed: number, far = 0): void {
    const cv = this.cv;
    let m = new Mask(0, 0, 0, 0);
    for (const [x, y, r] of puffs) m = m.union(Mask.ellipse(x, y, r * 1.15, r));
    const ramp = [P.cloudDeep, P.cloudLo, P.cloudMid, P.cloudLit, P.cloudHi, P.cloudHi];
    each(blob(m, 13), (s) => {
      // Ragged, wispy edges.
      const fluff = fbm2(s.x / 14, s.y / 10, seed, 1 << 20, 3);
      if (s.k < 0.3 && s.k / 0.3 + (fluff - 0.5) * 1.3 < 0.35 + bayer(s.x, s.y) * 0.25) return;
      const key = Math.max(0, s.nx * SUN[0] + s.ny * SUN[1] + s.nz * SUN[2]);
      let v = 0.2 + 0.7 * key + (fluff - 0.5) * 0.42 - (1 - s.k) * 0.06;
      // Flat, shadowed bases.
      v -= 0.3 * Math.max(0, s.ny) + far * 0.1;
      // Painted in its daylight colours; night falls on it with everything else. Thin and far cloud lets the sky through.
      const c = tone(ramp, v, s.x, s.y, 2.2);
      this.cloudy[s.y * W + s.x] = 1;
      if (far > 0) cv.putFinal(s.x, s.y, mix(night(c), cv.buf.get(s.x, s.y), far));
      else cv.put(s.x, s.y, c);
    });
  }

  private paintClouds(): void {
    // A far bank low on the left, half lost in the haze.
    this.cloud([[8, 124, 15], [28, 130, 11], [-6, 136, 14], [44, 137, 7]], 3, 0.4);
    // Thin wisps drawn across the lower limb of the moon.
    this.cloud([[236, 41, 4], [250, 39, 5], [266, 40, 5], [284, 41, 5], [300, 43, 4]], 5, 0.5);
    // The great cumulus that towers over the dragon's flank, silvered on its moonward side.
    this.cloud(
      [
        [352, 72, 12], [372, 62, 17], [398, 46, 22], [424, 30, 20], [452, 22, 24], [482, 30, 21],
        [506, 44, 17], [440, 54, 26], [408, 70, 20], [476, 62, 22], [522, 62, 13], [380, 82, 14], [450, 80, 22], [498, 80, 16],
      ],
      7,
    );
    // And its neighbour, sliding out of frame.
    this.cloud([[590, 24, 18], [616, 14, 20], [640, 26, 22], [604, 42, 16], [634, 48, 18], [566, 36, 10]], 9, 0.12);
  }

  /** The stars that twinkle: only where there is open sky, and nothing nearer in the way. */
  private buildStars(hidden: (i: number) => boolean): void {
    const cv = this.cv;
    const rng = new Rng(404);
    for (let n = 0; n < 520 && this.stars.length < 170; n++) {
      const x = rng.int(1, W - 2);
      const y = rng.int(1, HORIZON - 16);
      const i = y * W + x;
      if (!cv.final[i] || this.cloudy[i] || hidden(i)) continue;
      // Not on the moon, and each with clear sky round it for its glare.
      if (Math.hypot(x - MOON.x, y - MOON.y) < MOON.r + 6) continue;
      if (!cv.final[i - 1] || !cv.final[i + 1] || !cv.final[i - W] || !cv.final[i + W] || this.cloudy[i - 1] || this.cloudy[i + 1]) continue;
      const k = 0.45 + rng.next() ** 2 * 0.55;
      this.stars.push({ i, k, n: rng.int(2, 9), ph: rng.next(), sky: cv.buf.data[i], warm: rng.next() < 0.22, big: k > 0.82 });
    }
  }

  private drawStars(out: PixelBuffer, t: number): void {
    const d = out.data;
    for (const s of this.stars) {
      const a = s.k * (0.62 + 0.38 * Math.sin(TAU * (cyc(t, s.n) + s.ph)));
      const c = s.warm ? P.starWarm : P.star;
      d[s.i] = mix(s.sky, c, a);
      if (s.big && a > 0.74) {
        const g = (a - 0.74) * 1.6;
        d[s.i - 1] = mix(d[s.i - 1], c, g);
        d[s.i + 1] = mix(d[s.i + 1], c, g);
        d[s.i - W] = mix(d[s.i - W], c, g);
        d[s.i + W] = mix(d[s.i + W], c, g);
      }
    }
  }

  /** One shooting star a loop, down the left of the sky. Wish made, presumably, for more marshmallows. */
  private drawMeteor(out: PixelBuffer, t: number): void {
    const d = since(t, METEOR.at);
    if (d > METEOR.for) return;
    const p = d / METEOR.for;
    const hx = 214 - p * 78;
    const hy = 4 + p * 40;
    const fade = Math.sin(Math.PI * Math.min(1, p * 1.15));
    for (let j = 0; j < 22; j++) {
      const x = Math.round(hx + j * 1.5);
      const y = Math.round(hy - j * 0.78);
      const i = y * W + x;
      if (x < 0 || y < 0 || x >= W || !this.cv.final[i] || this.cloudy[i]) continue;
      out.data[i] = mix(out.data[i], j < 2 ? P.star : P.moonGlow, fade * (1 - j / 22) ** 1.4);
    }
  }

  /* ───────────────────────────── land ───────────────────────────── */

  private paintHills(): void {
    const cv = this.cv;
    const ridge = (x: number, base: number, amp: number, seed: number) => base - amp * fbm2(x / 90, seed, seed, 1 << 20, 3);
    for (let x = 0; x < W; x++) {
      const far = ridge(x, 178, 26, 3);
      const mid = ridge(x + 300, 190, 22, 8) + Math.max(0, 40 - x) * -0.5;
      for (let y = Math.floor(far); y < HORIZON + 2; y++) {
        let c: Color = dmix(P.hillFar, P.haze, clamp((y - far) / 26) * 0.6, x, y, 4);
        if (y >= mid) c = dmix(P.hillMid, P.hillNear, clamp((y - mid) / 18), x, y, 4);
        cv.put(x, y, c);
      }
    }
    this.paintRuin(11, Math.round(ridge(11 + 300, 190, 22, 8) + Math.max(0, 40 - 11) * -0.5) + 3);
    // Mist pooled in the valley, bright under the moon.
    for (let y = HORIZON - 16; y < HORIZON + 4; y++)
      for (let x = 0; x < W; x++) {
        const k = (1 - Math.abs(y - (HORIZON - 5)) / 11) * (0.35 + 0.5 * fbm2(x / 50, y / 9, 17, 1 << 20, 3));
        if (k > 0) cv.put(x, y, dmix(cv.buf.get(x, y), P.mist, clamp(k), x, y, 5));
      }
  }

  /** Friedrich's ruin: the west gable of a roofless abbey, the sky showing through its window. */
  private paintRuin(cx: number, base: number): void {
    const cv = this.cv;
    const lit = P.ruinLit;
    const dark = P.ruin;
    const stone = (x: number, y: number, k = 0) => cv.put(x, y, mix(x <= cx - 2 ? lit : mix(dark, lit, 0.18), dark, k));
    const top = base - 46;
    for (let y = top; y <= base + 1; y++)
      for (let x = cx - 13; x <= cx + 13; x++) {
        const dx = x - cx;
        // A steep gable; its right shoulder has fallen in a ragged stair.
        let roof = top + Math.abs(dx) * 1.7;
        if (dx > 3) roof = Math.max(roof, top + 12 + Math.floor((dx - 3) / 3) * 5);
        if (y < roof) continue;
        // The great window: a lancet, with a mullion and a ring of tracery in its head.
        const head = base - 36 + dx * dx * 0.5;
        const inWindow = Math.abs(dx) <= 5 && y > head && y < base - 9;
        if (inWindow) {
          const ring = Math.abs(Math.hypot(dx, y - (base - 29)) - 3.2) < 0.7;
          if (!ring && !(dx === 0 && y > base - 25)) continue;
          stone(x, y, 0.35);
          continue;
        }
        // Courses of masonry, and a darker reveal round the window.
        const reveal = Math.abs(dx) <= 6 && y > head - 2 && y < base - 8;
        stone(x, y, reveal ? 0.45 : (y - top) % 6 === 5 ? 0.2 : 0);
      }
    // A buttress, a broken pier, and one wind-bent tree.
    for (let y = base - 22; y <= base + 1; y++) for (let x = cx - 16; x <= cx - 14; x++) if (y > base - 22 + (cx - 14 - x) * 3) stone(x, y);
    for (let y = base - 17; y <= base + 2; y++) for (let x = cx + 18; x <= cx + 21; x++) if (y > base - 17 + ((x * 3) % 4)) stone(x, y, 0.2);
    for (let i = 0; i < 12; i++) cv.put(cx + 25 + Math.round(i * i * 0.03), base + 5 - i, dark);
    for (const [x, y, r] of [[29, -9, 3], [33, -7, 2], [26, -11, 2]] as const)
      for (let yy = -r; yy <= r; yy++)
        for (let xx = -r; xx <= r; xx++) if (xx * xx + yy * yy <= r * r && bayer(cx + x + xx, base + y + yy) < 0.85) cv.put(cx + x + xx, base + y + yy, yy < 0 && xx < 1 ? P.hillNear : dark);
  }

  private paintMeadow(): void {
    const cv = this.cv;
    const rng = new Rng(2024);
    const depthAt = (y: number) => clamp((y - HORIZON) / (H - HORIZON));
    /** How deep in moon-shadow a spot is: under the dragon, beside each knight. */
    const shadowAt = (x: number, y: number): number => {
      const fy = floorY(x);
      let s = smoothstep(fy + 44, fy - 4, y - (x - 320) * 0.05) * 0.85;
      for (const k of Object.values(KNIGHTS)) {
        const u = (x - (k.x + 26)) / 46;
        const v = (y - (k.y + 3)) / 11;
        s = Math.max(s, clamp(1.25 - (u * u + v * v)) * 0.8);
      }
      return clamp(s);
    };
    for (let y = HORIZON; y < H; y++)
      for (let x = 0; x < W; x++) {
        const dp = depthAt(y);
        // Broad patches of moonlight and of longer, darker grass, flattening into the distance.
        const patch = fbm2(x / (60 + dp * 60), y / (10 + dp * 26), 12, 1 << 20, 4);
        const fine = noise2(x / 3, y / (1.5 + dp * 3), 23);
        const v = 0.5 + (patch - 0.5) * 0.7 + (fine - 0.5) * (0.1 + dp * 0.22) + dp * 0.04;
        const far = tone(GRASS_FAR, v + 0.12, x, y, 2.5);
        const near = tone(GRASS, v + 0.1, x, y, 3);
        let c = dmix(far, near, smoothstep(0.02, 0.4, dp), x, y, 6);
        if (patch > 0.56) c = dmix(c, P.haze, clamp((patch - 0.56) * 2.4) * (0.5 - dp * 0.15), x, y, 5);
        const sh = shadowAt(x, y);
        if (sh > 0) {
          const q = Math.floor(sh * 5 + bayer(x, y)) / 5;
          if (q > 0) c = shaded(c, Math.min(1, q) * 0.8);
        }
        cv.put(x, y, c, poolAt(x, y));
      }

    // Tufts: thousands of little upright strokes, taller and sparser toward the lens.
    for (let n = 0; n < 5200; n++) {
      const dp = rng.next() ** 0.7;
      const y = Math.round(HORIZON + 3 + dp * (H - HORIZON - 3));
      const x = Math.round(rng.range(-4, W + 4));
      if (y < floorY(x) - 40) continue;
      const h = Math.round(1 + dp * 6 + rng.range(0, 2));
      const lean = rng.range(-0.5, 0.5);
      const base = cv.buf.get(x, y);
      if (!base) continue;
      const lit = rng.next() < 0.55;
      const sh = shadowAt(x, y);
      const tip = lit ? mix(base, sh > 0.4 ? GRASS[4] : GRASS[6], 0.55) : mix(base, GRASS[0], 0.4);
      for (let j = 0; j < h; j++) {
        const px = Math.round(x + lean * j);
        const i = cv.index(px, y - j);
        if (i < 0 || y - j < HORIZON) continue;
        cv.buf.data[i] = mix(base, tip, 0.35 + (0.65 * j) / h);
      }
    }

    // Wildflowers, in overabundance: specks far off, proper little blooms close to.
    const kinds: Array<[Color, Color, Color]> = [
      [P.daisy, P.daisyShade, P.yolk],
      [P.daisy, P.daisyShade, P.yolk],
      [P.poppy, P.poppyHi, P.ink],
      [P.pink, P.daisy, P.poppy],
      [P.yolk, P.daisy, P.toast],
      [P.bluebell, P.daisyShade, P.daisy],
    ];
    for (let n = 0; n < 900; n++) {
      const dp = rng.next() ** 0.8;
      const y = Math.round(HORIZON + 4 + dp * (H - HORIZON - 6));
      const x = Math.round(rng.next() < 0.5 ? rng.range(0, 250) * rng.next() ** 0.6 : rng.range(0, W));
      if (y < floorY(x) + 3 || !cv.has(x, y)) continue;
      const [petal, petalHi, eye] = rng.pick(kinds);
      const sh = shadowAt(x, y) > 0.35;
      const p1 = sh ? shaded(petal, 0.5) : petal;
      const p2 = sh ? shaded(petalHi, 0.5) : petalHi;
      const set = (dx: number, dy: number, c: Color) => {
        const i = cv.index(x + dx, y + dy);
        if (i >= 0) cv.buf.data[i] = c;
      };
      if (dp < 0.3) set(0, 0, p1);
      else if (dp < 0.62) {
        set(0, 0, p1);
        set(1, 0, p2);
        set(0, 1, mix(p1, GRASS[1], 0.5));
      } else {
        set(0, -1, p2);
        set(-1, 0, p1);
        set(1, 0, p1);
        set(0, 1, p1);
        set(0, 0, sh ? shaded(eye, 0.4) : eye);
        set(0, 2, GRASS[2]);
        set(0, 3, GRASS[1]);
      }
    }
  }

  /** Each knight's own stock of marshmallows, heaped on the grass within reach of his stick. */
  private paintPiles(): void {
    const cv = this.cv;
    const rng = new Rng(88);
    const heap: Array<[number, number, number]> = [];
    for (const [hx, hy, count] of [
      [KNIGHTS.left.x + 64, KNIGHTS.left.y + 24, 11],
      [KNIGHTS.right.x - 86, KNIGHTS.right.y + 14, 10],
      [KNIGHTS.back.x + 58, KNIGHTS.back.y + 8, 7],
    ] as const)
      for (let n = 0; n < count; n++) heap.push([hx + rng.range(-10, 10), hy + rng.range(-3, 4) - (n > 5 ? 5 : 0) - (n > 8 ? 4 : 0), rng.next()]);
    heap.sort((a, b) => a[1] - b[1]);
    for (const [px, py, r] of heap) {
      // A soft contact shadow under each.
      for (let i = -3; i <= 5; i++) {
        const j = cv.index(Math.round(px) + i, Math.round(py) + 4);
        if (j >= 0) cv.buf.data[j] = shaded(cv.buf.data[j], 0.35);
      }
      const glow = poolAt(px, py) * 0.9;
      marsh((mx, my, c) => cv.put(mx, my, c, glow), px, py, { w: 8 + (r > 0.7 ? 1 : 0), h: 7, toast: 0 });
    }
  }
}
