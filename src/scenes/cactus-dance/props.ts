import type { PixelBuffer } from '../../engine/buffer';
import { type Color, mix } from '../../engine/color';
import { smoothstep, TAU } from '../../engine/math';
import { Sprite } from '../../engine/pen';
import { rand, Rng } from '../../engine/rng';
import { drawSmoke } from '../../fx/smoke';
import { column, face, shadow, SUNWARD, tube } from './characters/kit';
import { dot } from './halftone';
import { P, RAMPS } from './palette';
import { clock, cyc, LOOP, osc } from './timing';

/* ───────────────────────────── The vardo ───────────────────────────── */

/**
 * The troupe's bow-top wagon. Its side panel is painted like Dubuffet's
 * Hourloupe: a jigsaw of black-edged cells, white or hatched red and blue.
 */
export class Wagon {
  private s = new Sprite(100, 80, 46, 72);
  /** Chimney top, for the smoke and the bunting (screen space). */
  readonly chimney: { x: number; y: number };

  constructor(
    readonly x: number,
    readonly y: number,
  ) {
    this.paint();
    this.chimney = { x: x + 17, y: y - 57 };
  }

  private paint(): void {
    const pen = this.s.begin(false);
    const L = SUNWARD;
    // Shafts resting on the ground at the front.
    tube(pen, [[24, -16, 1], [44, -2, 1]], RAMPS.woodDark);
    tube(pen, [[27, -15, 1], [47, -1, 1]], RAMPS.wood);
    // Steps at the back.
    for (let i = 0; i < 3; i++) pen.poly([[-33, -14 + i * 5], [-27, -14 + i * 5], [-27, -12 + i * 5], [-33, -12 + i * 5]], RAMPS.wood, L);
    // Undercarriage.
    pen.poly([[-27, -17], [27, -17], [27, -14], [-27, -14]], RAMPS.woodDark, L);
    // Body, flaring outward toward the eaves.
    pen.poly([[-25, -16], [25, -16], [29, -38], [-29, -38]], RAMPS.wagonRed, L);
    // Bow top.
    const roof = pen.m.ellipse(0, -38, 32, 15);
    const top = roof.intersect(pen.m.poly([[-40, -60], [40, -60], [40, -38], [-40, -38]]));
    pen.mask(top, RAMPS.wagonRoof, { ...L, shadow: 3 });
    // Roof ribs.
    for (const rx of [-22, -12, -2, 8, 18]) {
      const h = 15 * Math.sqrt(1 - (rx / 32) ** 2);
      pen.line(rx, -39, rx, -38 - h + 2, mix(RAMPS.wagonRoof.hi, P.white, 0.15));
    }
    // Chimney.
    pen.poly([[16, -51], [19, -51], [19, -57], [16, -57]], RAMPS.iron, L);
    pen.poly([[15, -58], [20, -58], [20, -57], [15, -57]], RAMPS.iron, L);
    // Teal frame round the side.
    pen.poly([[-24, -18], [24, -18], [27, -36], [-27, -36]], RAMPS.wagonTeal, L);
    pen.poly([[-22, -20], [22, -20], [24.5, -34], [-24.5, -34]], RAMPS.wagonRed, { ...L, ink: false });
    this.hourloupe(pen.buf, this.s.ax - 17, this.s.ay - 33, 30, 12);
    // Window at the front with a lees-red curtain.
    pen.poly([[15, -32], [22, -32], [22, -23], [15, -23]], RAMPS.wagonYellow, L);
    pen.poly([[16, -31], [21, -31], [21, -24], [16, -24]], RAMPS.vest, { ink: false });
    pen.line(18, -31, 18, -24, RAMPS.vest.hi);
    pen.line(16, -28, 21, -28, P.gold);
    // Wheels: painted spokes inside a dark rim.
    for (const [wx, wy, wr] of [[-17, -9, 9], [17, -7, 7]] as const) {
      pen.ellipse(wx, wy, wr, wr, RAMPS.woodDark, L);
      pen.ellipse(wx, wy, wr - 1.6, wr - 1.6, RAMPS.wagonYellow, { ...L, ink: false });
      pen.ellipse(wx, wy, wr - 3, wr - 3, RAMPS.wagonRed, { ...L, ink: false });
      for (let k = 0; k < 8; k++) {
        const a = (k / 8) * TAU + 0.2;
        pen.line(wx, wy, wx + Math.cos(a) * (wr - 1.6), wy + Math.sin(a) * (wr - 1.6), P.gold);
      }
      pen.ellipse(wx, wy, 1.6, 1.6, RAMPS.iron, { ink: false });
    }
    // Scalloped trim along the eaves.
    for (let x = -30; x <= 30; x++) {
      pen.px(x, -38, (x & 3) === 0 ? RAMPS.wagonYellow.lo : RAMPS.wagonYellow.mid);
      if ((x & 3) === 1) pen.px(x, -37, RAMPS.wagonYellow.mid);
    }
    this.s.finish({ ink: P.ink, rimColor: P.sunHalo, rimDir: [1, 0], rimK: 0.25 });
  }

  /** A field of Voronoi cells with heavy black borders and hatched fills. */
  private hourloupe(b: PixelBuffer, x0: number, y0: number, w: number, h: number): void {
    const rng = new Rng(1949);
    const seeds = Array.from({ length: 9 }, () => [rng.range(0, w), rng.range(0, h)] as const);
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        let d1 = Infinity;
        let d2 = Infinity;
        let id = 0;
        seeds.forEach(([sx, sy], i) => {
          const d = Math.hypot(x + 0.5 - sx, (y + 0.5 - sy) * 1.3);
          if (d < d1) {
            d2 = d1;
            d1 = d;
            id = i;
          } else if (d < d2) d2 = d;
        });
        let c: Color;
        if (d2 - d1 < 1.2 || x === 0 || y === 0 || x === w - 1 || y === h - 1) c = P.ink;
        else if (id % 3 === 0) c = P.white;
        else if (id % 3 === 1) c = ((x + y) >> 1) & 1 ? hexRed : P.white;
        else c = ((x - y) >> 1) & 1 ? hexBlue : P.white;
        b.set(x0 + x, y0 + y, c);
      }
  }

  drawShadow(out: PixelBuffer): void {
    shadow(out, this.x + 2, this.y + 1, 36, 5, 0.9);
  }

  draw(out: PixelBuffer, t: number): void {
    this.s.drawTo(out, this.x, this.y);
    // A string of red chillies by the door, swinging to the music.
    const sw = Math.sin(TAU * cyc(t, 32)) * 1.2;
    for (let i = 0; i < 5; i++) {
      const x = Math.round(this.x + 26 + sw * (i / 4));
      const y = this.y - 36 + i * 2;
      out.set(x, y, i & 1 ? RAMPS.band.mid : RAMPS.band.hi);
      out.set(x + 1, y, RAMPS.band.lo);
    }
    out.set(Math.round(this.x + 26), this.y - 37, P.tuft);
  }

  drawSmoke(out: PixelBuffer, t: number): void {
    drawSmoke(out, clock, t, this.chimney.x + 1, this.chimney.y - 1, { puffs: 6, cycles: 8, rise: 26, drift: -12, r0: 1, r1: 3.5, color: P.cloud, alpha: 0.75, seed: 4 });
  }
}

const hexRed = RAMPS.wagonRed.mid;
const hexBlue = RAMPS.bandana.mid;

/* ─────────────────────────── The tall saguaro ─────────────────────────── */

/** An old, tall saguaro at the back that the bunting is tied to. It dozes through the party. */
export class Pole {
  private s = new Sprite(50, 90, 25, 84);
  constructor(
    readonly x: number,
    readonly y: number,
  ) {}

  /** The tip of its left arm, where the bunting is tied (screen space). */
  tie(t: number) {
    const sway = osc(t, 4) * 0.8;
    return { x: this.x - 12 + sway, y: this.y - 64 };
  }

  drawShadow(out: PixelBuffer): void {
    shadow(out, this.x, this.y + 1, 9, 3, 0.8);
  }

  draw(out: PixelBuffer, t: number): void {
    const pen = this.s.begin(false);
    const sway = osc(t, 4) * 0.8;
    const R = RAMPS.saguaro;
    tube(pen, [[-4, -30, 2.8], [-12, -32, 2.8], [-12 + sway, -54, 2.6], [-12 + sway, -60, 2.6]], R);
    tube(pen, [[4, -22, 2.8], [11, -24, 2.8], [11 + sway * 0.6, -40, 2.6]], R);
    column(pen, { x0: 0, y0: 0, x1: sway, y1: -68, r: 6.5, ramp: R, ribs: 7 });
    // Asleep: closed eyes, a slow snore (the mouth opens every other bar).
    const snore = Math.max(0, Math.sin(TAU * cyc(t, 8)));
    face(pen, sway + 0.5, -62, { mouth: snore * 0.5, blink: true, span: 5 });
    // Blossoms on its crown.
    for (const [bx, by] of [[-2, -74], [2, -75], [5, -73]] as const) {
      pen.ellipse(bx + sway, by, 1.7, 1.2, P.white, { ...SUNWARD, ink: false });
      pen.px(bx + sway, by, P.bloomYellow);
    }
    this.s.finish({ ink: P.ink, rimColor: P.sunHalo, rimDir: [1, 0], rimK: 0.25 });
    this.s.drawTo(out, this.x, this.y);
    // Zzz, drifting up from the sleeper every other bar.
    const p = cyc(t, 8);
    if (p > 0.1 && p < 0.9) {
      const k = (p - 0.1) / 0.8;
      const zx = Math.round(this.x + 6 + k * 8 + Math.sin(k * 6) * 1.5);
      const zy = Math.round(this.y - 72 - k * 16);
      if ((1 - k) * 1.4 > dot(zx, zy)) for (const [dx, dy] of Z) out.set(zx + dx, zy + dy, mix(P.note, P.skyTop, 0.35));
    }
  }
}

const Z = [[0, 0], [1, 0], [2, 0], [1, 1], [0, 2], [1, 2], [2, 2]] as const;

/* ───────────────────────────── Bunting ───────────────────────────── */

const FLAG_COLORS: Color[] = [P.wine, P.gold, P.ribbonC, RAMPS.band.mid, P.white, RAMPS.bandana.mid, P.tuna];

/** Papel-picado-style pennants on a sagging string, rippling as a gust runs along them. */
export function drawBunting(out: PixelBuffer, t: number, a: { x: number; y: number }, b: { x: number; y: number }): void {
  const sag = 12 + osc(t, 4) * 1.2;
  const n = Math.ceil(Math.abs(b.x - a.x));
  const at = (u: number) => ({ x: a.x + (b.x - a.x) * u, y: a.y + (b.y - a.y) * u + sag * 4 * u * (1 - u) });
  for (let i = 0; i <= n; i++) {
    const p = at(i / n);
    out.set(Math.round(p.x), Math.round(p.y), mix(P.ink, P.lip, 0.35));
  }
  const flags = Math.floor(n / 9);
  for (let i = 1; i < flags; i++) {
    const u = i / flags;
    const p = at(u);
    const col = FLAG_COLORS[i % FLAG_COLORS.length];
    const flutter = Math.sin(TAU * (cyc(t, 16) - u * 1.6)) * 1.6;
    const x0 = Math.round(p.x) - 2;
    const y0 = Math.round(p.y) + 1;
    for (let j = 0; j < 6; j++) {
      const w = Math.max(0, 2.5 - j * 0.45);
      const sx = (flutter * j) / 5;
      for (let k = -Math.floor(w); k <= Math.ceil(w); k++) {
        const x = Math.round(x0 + 2 + k + sx);
        const c = k > 0 ? mix(col, P.white, 0.15) : j > 3 ? mix(col, P.ink, 0.2) : col;
        out.set(x, y0 + j, c);
      }
    }
    // A naive painted eye or dot on alternate flags.
    if (i % 2 === 0) out.set(x0 + 2 + Math.round(flutter * 0.3), y0 + 1, i % 4 === 0 ? P.ink : P.white);
  }
}

/* ───────────────────────────── Music notes ───────────────────────────── */

const GLYPHS: ReadonlyArray<readonly string[]> = [
  ['...#.', '...##', '...#.#', '...#..', '.###.', '####.', '.##..'],
  ['.#####', '.#...#', '.#...#', '.#...#', '##..##', '##..##'],
  ['..#', '..#', '..#', '..#', '###', '###', '.#.'],
  ['..#..', '..##.', '..#.#', '..#..', '###..', '###..'],
];

export interface NoteSource {
  x: number;
  y: number;
  seed: number;
  /** Lifetimes per loop for each slot (an integer). */
  rate: number;
  slots: number;
  rise: number;
  drift: number;
  /** Fraction of notes printed in warm orange rather than ink. */
  warm: number;
}

/**
 * Notes floating up from an instrument, wobbling and dissolving through the
 * halftone screen at the top of their climb. Each slot repeats a whole
 * number of times per loop and picks a fresh glyph and spot every time.
 */
export function drawNotes(out: PixelBuffer, t: number, s: NoteSource, gate: (p0: number) => number = () => 1): void {
  for (let j = 0; j < s.slots; j++) {
    const u = (t * s.rate) / LOOP + rand(j, s.seed);
    const c = Math.floor(u) % s.rate;
    const p = u - Math.floor(u);
    // `gate` can mute a note by its birth time (e.g. only while the band is cheering).
    const born = ((Math.floor(u) - rand(j, s.seed)) * LOOP) / s.rate;
    const g = gate(born);
    if (g <= 0) continue;
    const glyph = GLYPHS[Math.floor(rand(j, c, s.seed, 2) * GLYPHS.length)];
    const x0 = s.x + (rand(j, c, s.seed, 3) - 0.5) * 14 + p * s.drift + Math.sin(p * TAU * 1.5 + j) * 2.5;
    const y0 = s.y - p * s.rise - glyph.length;
    const vis = Math.min(1, p * 8) * (1 - smoothstep(0.55, 1, p)) * g;
    const col = rand(j, c, s.seed, 4) < s.warm ? P.noteWarm : P.note;
    for (let yy = 0; yy < glyph.length; yy++)
      for (let xx = 0; xx < glyph[yy].length; xx++) {
        if (glyph[yy][xx] !== '#') continue;
        const x = Math.round(x0) + xx;
        const y = Math.round(y0) + yy;
        if (vis > dot(x, y) * 0.9) out.set(x, y, col);
      }
  }
}
