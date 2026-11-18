import type { PixelBuffer } from '../../engine/buffer';
import { type Color, mix } from '../../engine/color';
import { TAU } from '../../engine/math';
import { Rng } from '../../engine/rng';
import { H, W } from './layout';
import { GRASS, MOSS, night, P } from './palette';
import { cyc } from './timing';

type Kind = 'blade' | 'ear' | 'daisy' | 'poppy' | 'bell';

/** The flowers' colours by moonlight, worked out once. */
const N = {
  ink: night(P.ink),
  ear0: night(MOSS[3]),
  ear1: night(MOSS[4]),
  ear2: night(MOSS[5]),
  ear3: night(MOSS[6]),
  daisy: night(P.daisy),
  daisyShade: night(P.daisyShade),
  yolk: night(P.yolk),
  toast: night(P.toast),
  poppy: night(P.poppy),
  poppyHi: night(P.poppyHi),
  poppyLo: night(mix(P.poppy, P.shade, 0.35)),
  poppyEye: night(mix(P.ink, P.poppy, 0.4)),
  bell: night(P.bluebell),
  bellHi: night(mix(P.bluebell, P.daisy, 0.5)),
  bellLo: night(mix(P.bluebell, P.shade, 0.3)),
};
const EDGE = night(GRASS[0]);

function colours(kind: Kind, tone: number): { dark: Color; light: Color } {
  return {
    dark: night(mix(GRASS[1], GRASS[0], tone)),
    light: night(kind === 'blade' ? mix(GRASS[3], GRASS[5], tone) : GRASS[3]),
  };
}

interface Stalk {
  x: number;
  y: number;
  h: number;
  lean: number;
  kind: Kind;
  /** Whole sways per loop, and where in the sway it starts. */
  n: number;
  ph: number;
  amp: number;
  /** Moonlit colours at the root and the tip. */
  dark: Color;
  light: Color;
}

/**
 * The grass and flowers nearest the lens, along the bottom edge: tall enough
 * to overlap the knights' boots, and never quite still. They stand between
 * us and the fire, so they are seen by moonlight alone.
 */
export class Flora {
  private stalks: Stalk[] = [];

  constructor() {
    const rng = new Rng(515);
    const add = (x: number, kind: Kind, h: number) =>
      this.stalks.push({
        x,
        y: H + rng.range(1, 7),
        h,
        lean: rng.range(-0.35, 0.35),
        kind,
        n: rng.int(3, 6),
        ph: rng.next(),
        amp: rng.range(1.5, 4.5),
        ...colours(kind, rng.next()),
      });
    // A hedge of blades all the way along, thinner in the middle where the wanderer sits.
    for (let x = -4; x < W + 4; x += rng.range(2.5, 6)) {
      const mid = Math.exp(-(((x - 345) / 90) ** 2));
      if (rng.next() < mid * 0.75) continue;
      add(x, 'blade', rng.range(10, 30) * (1 - mid * 0.4));
    }
    // Flowers and seed heads: thick at the left, a clump at the right.
    const flowers: Kind[] = ['ear', 'daisy', 'daisy', 'poppy', 'bell', 'ear', 'poppy'];
    for (let i = 0; i < 30; i++) add(rng.range(-2, 250) * rng.next() ** 0.5, rng.pick(flowers), rng.range(22, 58));
    for (let i = 0; i < 9; i++) add(rng.range(395, 500), rng.pick(flowers), rng.range(16, 34));
    for (let i = 0; i < 5; i++) add(rng.range(262, 300), rng.pick(flowers), rng.range(14, 26));
    this.stalks.sort((a, b) => a.h - b.h);
  }

  draw(out: PixelBuffer, t: number): void {
    for (const s of this.stalks) {
      // A common breeze plus each stalk's own nodding.
      const sway = Math.sin(TAU * (cyc(t, 2) - s.x / 700)) * 1.6 + Math.sin(TAU * (cyc(t, s.n) + s.ph)) * s.amp;
      const tipX = s.x + s.lean * s.h + sway * (s.h / 40);
      const tipY = s.y - s.h;
      const n = Math.ceil(s.h);
      let hx = s.x;
      let hy = s.y;
      for (let i = 0; i <= n; i++) {
        const k = i / n;
        // Bends more toward the tip.
        hx = s.x + (tipX - s.x) * k * k;
        hy = s.y + (tipY - s.y) * k;
        const c = mix(s.dark, s.light, k * 0.9);
        out.set(hx, hy, c);
        if (s.kind === 'blade' && k < 0.6) out.set(hx + 1, hy, mix(c, EDGE, 0.35));
      }
      this.head(out, s, Math.round(hx), Math.round(hy), sway);
    }
  }

  private head(out: PixelBuffer, s: Stalk, x: number, y: number, sway: number): void {
    const set = (dx: number, dy: number, c: Color) => out.set(x + dx, y + dy, c);
    switch (s.kind) {
      case 'blade':
        return;
      case 'ear': {
        // A nodding seed head: grains alternating up the last of the stalk.
        const droop = sway > 0 ? 1 : -1;
        for (let j = 0; j < 9; j++) {
          const dx = Math.round((j / 9) ** 2 * 3 * droop);
          set(dx, -j, j % 2 ? N.ear1 : N.ear3);
          set(dx + (j % 2 ? 1 : -1), -j, j % 2 ? N.ear2 : N.ear0);
        }
        return;
      }
      case 'daisy': {
        for (const [dx, dy] of [[0, -3], [0, 3], [-3, 0], [3, 0], [-2, -2], [2, -2], [-2, 2], [2, 2]] as const) set(dx, dy, N.daisyShade);
        for (const [dx, dy] of [[0, -2], [0, 2], [-2, 0], [2, 0], [-1, -2], [1, -2], [-2, -1], [2, -1], [-1, 2], [1, 2], [-2, 1], [2, 1]] as const) set(dx, dy, N.daisy);
        for (const [dx, dy] of [[-1, -1], [0, -1], [1, -1], [-1, 0], [0, 0], [1, 0], [-1, 1], [0, 1], [1, 1]] as const) set(dx, dy, dx + dy > 0 ? N.toast : N.yolk);
        return;
      }
      case 'poppy': {
        for (let dy = -3; dy <= 2; dy++)
          for (let dx = -3; dx <= 3; dx++) {
            if (Math.abs(dx) === 3 && (dy === -3 || dy === 2)) continue;
            set(dx, dy, dy < -1 && dx < 1 ? N.poppyHi : dy > 0 || dx > 1 ? N.poppyLo : N.poppy);
          }
        set(0, 0, N.ink);
        set(0, -1, N.poppyEye);
        return;
      }
      case 'bell': {
        for (let j = 0; j < 4; j++) {
          const by = -j * 3;
          const side = j % 2 ? 1 : -1;
          set(side, by, N.bell);
          set(side * 2, by, N.bell);
          set(side * 2, by + 1, N.bellHi);
          set(side, by + 1, N.bellLo);
        }
      }
    }
  }
}
