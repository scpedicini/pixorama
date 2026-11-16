import { PixelBuffer } from '../../engine/buffer';
import { type Color, mix } from '../../engine/color';
import { clamp, smoothstep } from '../../engine/math';
import { fbm2, noise1, rand, Rng } from '../../engine/rng';
import { dot, hmix } from './halftone';
import { backY, CLIFF, F, frontY, H, L, onTop, PEAR, R, SOMBREROS, UNDER, W } from './layout';
import { P } from './palette';

/**
 * The floating mesa, painted once. The top is baked sand with specks and
 * tufts; the cliffs show the desert's lees, wine-dark sediment laid down in
 * wavering bands, raked with teal runs and scratched with petroglyphs.
 */
export class Slab {
  readonly buf = new PixelBuffer(W, H);

  constructor() {
    this.paintTop();
    this.paintCliffs();
    this.paintGlyphs();
    this.paintRims();
  }

  private paintTop(): void {
    const b = this.buf;
    for (let y = 0; y < H; y++)
      for (let x = 0; x < W; x++) {
        if (!onTop(x + 0.5, y + 0.5)) continue;
        const n = fbm2(x / 20, y / 9, 11, W / 20, 3);
        // Warmer and brighter toward the sun (right), duskier toward the left corner.
        const sun = (x - 320) / 320;
        let c = hmix(P.sand, P.sandHi, clamp((n - 0.55) * 4 + sun * 0.5), x, y);
        c = hmix(c, P.sandLo, clamp((0.42 - n) * 4 - sun * 0.6), x, y);
        b.data[y * W + x] = c;
      }

    // Worn dance circles where the dancers stamp, as in the reference.
    for (const s of [...SOMBREROS, PEAR]) this.wornPatch(s.x, s.y + 1, 18, 6.5);

    const rng = new Rng(907);
    const scatter = (n: number, fn: (x: number, y: number) => void) => {
      for (let i = 0; i < n; i++) {
        const x = Math.floor(rng.range(L.x, R.x));
        const y = Math.floor(rng.range(backY(x) + 3, frontY(x) - 2));
        if (onTop(x + 0.5, y + 0.5)) fn(x, y);
      }
    };
    // Specks of orange grit.
    scatter(1300, (x, y) => b.set(x, y, rng.next() < 0.75 ? P.speck : P.speckDeep));
    // Pebbles: a dark body and a lit top.
    scatter(110, (x, y) => {
      b.set(x, y, P.speckDeep);
      b.set(x + 1, y, P.speckDeep);
      b.set(x, y - 1, P.lip);
      b.set(x + 1, y - 1, P.sandHi);
    });
    // Tufts of dry grass, some with a bloom.
    scatter(120, (x, y) => {
      const c = rng.next() < 0.5 ? P.tuft : P.tuftLo;
      b.set(x, y, c);
      b.set(x - 1, y - 1, c);
      b.set(x + 1, y - 1, c);
      if (rng.next() < 0.5) b.set(x, y - 2, P.tuft);
      if (rng.next() < 0.18) b.set(x + 1, y - 2, rng.next() < 0.5 ? P.flower : P.bloomYellow);
    });
  }

  private wornPatch(cx: number, cy: number, rx: number, ry: number): void {
    const b = this.buf;
    for (let y = Math.floor(cy - ry); y <= cy + ry; y++)
      for (let x = Math.floor(cx - rx); x <= cx + rx; x++) {
        const d = Math.hypot((x + 0.5 - cx) / rx, (y + 0.5 - cy) / ry);
        if (d > 1 || !onTop(x + 0.5, y + 0.5)) continue;
        const k = smoothstep(1, 0.55, d) * 0.9;
        if (k > dot(x, y)) b.data[y * W + x] = mix(b.data[y * W + x], P.dirt, 0.7);
      }
  }

  private paintCliffs(): void {
    const b = this.buf;
    for (let x = L.x; x <= R.x; x++) {
      const top = Math.ceil(frontY(x + 0.5) - 0.5);
      const leftFace = x < F.x;
      // Strata waver: two octaves of noise per column.
      const wob = (noise1(x / 7, 3) - 0.5) * 3 + (noise1(x / 29, 4) - 0.5) * 5;
      // Raw vertical runs, scraped down the face like the reference's teal drips.
      const run = rand(x, 7) < 0.2 ? { from: Math.floor(rand(x, 8) * 8), len: 5 + Math.floor(rand(x, 9) * 20) } : null;
      const deepRun = rand(x >> 1, 10) < 0.22;
      for (let d = 0; d < CLIFF; d++) {
        const y = top + d;
        const dd = d + wob * (d / CLIFF);
        let c = stratum(dd, x, y);
        if (run && d >= run.from && d < run.from + run.len) c = d > run.from + run.len - 3 ? P.streakDeep : P.streak;
        if (deepRun && d > CLIFF - 9 && rand(x, d, 11) < 0.7) c = mix(c, P.streakDeep, 0.6);
        // The left face turns from the sun.
        if (leftFace) c = mix(c, P.ink, 0.16);
        else c = mix(c, P.lip, 0.05);
        b.set(x, y, c);
      }
      // Turf hanging under the slab, ragged at the bottom.
      const hang = UNDER + Math.floor(rand(x, 12) * 3) - (rand(x >> 2, 13) < 0.3 ? 2 : 0);
      for (let d = 0; d < hang; d++) {
        const y = top + CLIFF + d;
        let c: Color = hmix(P.under, P.underLo, d / hang + (leftFace ? 0.25 : 0), x, y);
        if (d === 0) c = mix(c, P.ink, 0.25);
        b.set(x, y, c);
      }
    }
    // The near corner catches the light down its whole height.
    for (let d = 1; d < CLIFF; d++) b.set(F.x, Math.ceil(F.y) + d, mix(b.get(F.x, Math.ceil(F.y) + d), P.lip, 0.45));
  }

  /** Petroglyphs scratched into the right-hand cliff: a spiral, a dancer, a sun, a sombrero. */
  private paintGlyphs(): void {
    const b = this.buf;
    const glyph = (gx: number, rows: string[]) => {
      const top = Math.ceil(frontY(gx)) + 5;
      for (let j = 0; j < rows.length; j++)
        for (let i = 0; i < rows[j].length; i++) {
          if (rows[j][i] !== '#') continue;
          const x = gx + i;
          // Follow the slope of the face so the glyphs sit on the strata.
          const y = top + j + Math.round(frontY(x) - frontY(gx));
          b.set(x, y, mix(b.get(x, y), P.glyph, 0.7));
        }
    };
    glyph(392, ['.####.', '#....#', '#.##.#', '#.#..#', '#..##.', '.#....']);
    glyph(430, ['#...#', '.#.#.', '..#..', '.###.', '#.#.#', '..#..', '.#.#.', '#...#']);
    glyph(470, ['#.#.#', '.###.', '##.##', '.###.', '#.#.#']);
    glyph(530, ['..#..', '.###.', '#####', '..#..', '.#.#.']);
    glyph(118, ['#.#', '###', '.#.', '###', '#.#']);
    glyph(214, ['.##.', '#..#', '#.##', '#...', '.###']);
  }

  /** A pale lip along every edge of the top face. */
  private paintRims(): void {
    const b = this.buf;
    for (let x = L.x; x <= R.x; x++) {
      const yf = Math.ceil(frontY(x + 0.5) - 0.5) - 1;
      b.set(x, yf, P.lip);
      b.set(x, yf + 1, mix(P.cliff, P.lip, 0.6));
      const yb = Math.ceil(backY(x + 0.5) - 0.5);
      b.set(x, yb, mix(P.lip, P.sandHi, 0.4));
    }
  }
}

/** The colour of the cliff at depth `d` below the rim: bands of lees and ochre. */
function stratum(d: number, x: number, y: number): Color {
  const bands: Array<[number, Color]> = [
    [2, P.lip],
    [7, P.cliff],
    [10, P.terra],
    [14, P.lees],
    [16, P.leesHi],
    [21, P.cliff],
    [24, P.terra],
    [99, P.leesDeep],
  ];
  for (let i = 0; i < bands.length; i++) {
    const [end, c] = bands[i];
    if (d < end) {
      // Feather the lower boundary of each band with a little halftone.
      const next = bands[Math.min(bands.length - 1, i + 1)][1];
      return hmix(c, next, smoothstep(end - 1.2, end, d) * 0.9, x, y);
    }
  }
  return P.leesDeep;
}
