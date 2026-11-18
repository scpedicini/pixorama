import { bayer } from '../../engine/dither';
import { clamp, smoothstep, TAU } from '../../engine/math';
import { noise2, rand, Rng } from '../../engine/rng';
import { type Canvas, holeR, holeWobble, tone } from './light';
import { HOLE } from './layout';
import { HEAT, ROCK } from './palette';
import { cyc, exhale, flare, step } from './timing';

/** Marks pixels of the canvas that burn: repainted every frame. */
const BURNING = 0xff010203 >>> 0;

/** The rising flame texture: noise periodic in y over FLAME_ROWS pixels. */
const FLAME_PERIOD = 12;
const FLAME_ROWS = FLAME_PERIOD * 5;
const X0 = Math.floor(HOLE.x - HOLE.rx * 1.2);
const FLAME_COLS = Math.ceil(HOLE.rx * 2.4) + 2;

/** Where the fire is hottest: low in the cave, behind the banked coals. */
const HOT = { x: HOLE.x + 2, y: HOLE.y + 22 } as const;

interface Lump {
  x: number;
  y: number;
  r: number;
  seed: number;
}

/** The burning pixels, as parallel arrays: this is the hottest loop in the scene. */
interface Burning {
  n: number;
  i: Int32Array;
  x: Int16Array;
  y: Int16Array;
  /** Normalised radius in the opening. */
  r: Float32Array;
  /** Static heat of this spot before anything flickers. */
  base: Float32Array;
  /** Which coal this pixel belongs to (−1: open fire), and how brightly it catches the glow. */
  coal: Int16Array;
  inner: Float32Array;
  /** How much the rising flames show here. */
  flame: Float32Array;
  thr: Float32Array;
}

/**
 * The dragon's stomach: a cave of banked coals behind a ragged ring of
 * stones. Nothing spills: the fire stays inside, and the marshmallows go in
 * to it. The stones are painted once into the dragon's canvas; everything
 * that burns behind them is worked out per pixel, per frame.
 */
export class Hearth {
  private px!: Burning;
  private candidates: number[] = [];
  private coals: Lump[] = [];
  private coalPhase!: Float32Array;
  private coalRate!: Int32Array;
  private flame = new Float32Array(FLAME_ROWS * FLAME_COLS);

  /** Paint the stones and mark out the fire. Call while building the dragon, before anything that overlaps it. */
  paint(cv: Canvas): void {
    const { x: cx, y: cy, rx, ry } = HOLE;
    // Everything that burns starts as a marker; whatever is still marked at the end is fire.
    for (let y = Math.floor(cy - ry * 1.2); y <= cy + ry * 1.2; y++)
      for (let x = X0; x < X0 + FLAME_COLS; x++) {
        if (holeR(x, y) < 1) {
          cv.put(x, y, BURNING);
          this.candidates.push(y * cv.w + x);
        }
      }

    const rng = new Rng(733);
    // The ring of stones the opening is built from, all the way round: a roof above, a sill below.
    const ring: Lump[] = [];
    const N = 36;
    for (let i = 0; i < N; i++) {
      const th = (i / N) * TAU + rng.range(-0.04, 0.04);
      const wob = holeWobble(th);
      const top = Math.max(0, -Math.sin(th));
      const r = rng.range(6, 9.5) + top * 2;
      const rr = wob * rng.range(0.98, 1.07);
      ring.push({ x: cx + Math.cos(th) * rx * rr, y: cy + Math.sin(th) * ry * rr, r, seed: rng.next() * 100 });
      // A second, smaller course outside the first, here and there.
      if (rng.next() < 0.3)
        ring.push({
          x: cx + Math.cos(th + 0.07) * (rx * rr + r + 3),
          y: cy + Math.sin(th + 0.07) * (ry * rr + r + 2),
          r: rng.range(3.5, 6),
          seed: rng.next() * 100,
        });
    }
    // A few have tumbled into the mouth and hang from the roof.
    for (let i = 0; i < 7; i++) {
      const th = -Math.PI * rng.range(0.12, 0.88);
      const rr = rng.range(0.72, 0.86);
      ring.push({ x: cx + Math.cos(th) * rx * rr, y: cy + Math.sin(th) * ry * rr, r: rng.range(4.5, 8), seed: rng.next() * 100 });
    }
    ring.sort((a, b) => a.y - b.y);
    for (const s of ring) this.stone(cv, s, 1.9);

    // Coals inside the cave: a bank across the bottom, climbing the walls.
    for (let tries = 0; tries < 2500 && this.coals.length < 84; tries++) {
      const u = rng.range(-1, 1);
      const v = rng.range(-0.9, 1);
      const r0 = Math.hypot(u, v);
      if (r0 > 0.97) continue;
      // The bed of the fire sags in the middle; the walls are lined all the way up, thinly.
      const bed = 0.3 - 0.22 * Math.cos(u * 1.9);
      const onWall = r0 > 0.8;
      if (v < bed && !onWall) continue;
      const x = cx + u * rx;
      const y = cy + v * ry;
      const r = 3.2 + clamp(v) * 4 + rng.next() ** 2 * 5;
      if (this.coals.some((q) => Math.hypot(q.x - x, (q.y - y) * 1.2) < (q.r + r) * 0.7)) continue;
      this.coals.push({ x, y, r, seed: rng.next() * 100 });
    }
    this.coals.sort((a, b) => a.y - b.y);
    this.coalPhase = new Float32Array(this.coals.length);
    this.coalRate = new Int32Array(this.coals.length);
    for (let i = 0; i < this.coals.length; i++) {
      this.coalPhase[i] = rand(i, 77);
      this.coalRate[i] = 2 + Math.floor(rand(i, 78) * 5);
    }

    for (let j = 0; j < FLAME_ROWS; j++)
      for (let i = 0; i < FLAME_COLS; i++) {
        // Rows run downward, so scrolling the lookup up makes the flames rise.
        this.flame[j * FLAME_COLS + i] =
          (noise2(j / 5, (i + X0 - cx) / 7, 9, FLAME_PERIOD) - 0.5) * 0.3 + (noise2(j / 2.5, (i + X0 - cx) / 3, 19, FLAME_PERIOD * 2) - 0.5) * 0.12;
      }
  }

  /** One static stone: a faceted lump, daylit on top, taking fire on the side that faces the mouth. */
  private stone(cv: Canvas, s: Lump, warmth: number): void {
    const wob = (th: number) => 1 + 0.15 * Math.sin(2 * th + s.seed) + 0.1 * Math.sin(3 * th + s.seed * 1.7) + 0.05 * Math.sin(5 * th + s.seed * 2.3);
    const R = Math.ceil(s.r * 1.35);
    const toFire = Math.atan2(HOT.y - s.y, HOT.x - s.x);
    const dist = Math.hypot(HOT.x - s.x, HOT.y - s.y);
    const reach = 1 / (1 + (dist / 80) ** 2);
    for (let yy = -R; yy <= R; yy++)
      for (let xx = -R; xx <= R; xx++) {
        const x = Math.floor(s.x) + xx;
        const y = Math.floor(s.y) + yy;
        const dx = x + 0.5 - s.x;
        const dy = (y + 0.5 - s.y) * 1.12;
        const th = Math.atan2(dy, dx);
        const q = Math.hypot(dx, dy) / (s.r * wob(th));
        if (q > 1) continue;
        // Chisel the round normal into a few flat faces.
        const fa = Math.round((th + s.seed) / 0.9) * 0.9 - s.seed;
        const tilt = q < 0.45 ? q * 0.6 : 0.3 + (q - 0.45) * 1.25;
        const nx = Math.cos(fa) * tilt;
        const ny = Math.sin(fa) * tilt;
        const nz = Math.sqrt(Math.max(0.02, 1 - tilt * tilt));
        const day = 0.12 + 0.5 * Math.max(0, -0.52 * nx - 0.6 * ny + 0.6 * nz) + 0.16 * (0.5 - 0.5 * ny);
        let c = tone(ROCK, day + (rand(Math.round(fa * 10), Math.floor(s.seed * 50)) - 0.5) * 0.08, x, y, 5);
        if (q > 0.86) c = tone(ROCK, day * 0.45, x, y, 5);
        // Half-wrapped, so the glow creeps round onto the faces we can see.
        const lam = Math.max(0, Math.cos(fa - toFire) * 0.62 + 0.38) * (0.3 + 0.7 * tilt) + 0.16;
        cv.put(x, y, c, lam * reach * warmth * 1.5, 1);
      }
  }

  /** Collect what is still burning once the whole dragon is painted. */
  finish(cv: Canvas): void {
    const { y: cy, rx, ry } = HOLE;
    const d = cv.buf.data;
    const rows: number[][] = [];
    for (const i of this.candidates) {
      if (d[i] !== BURNING) continue;
      const x = i % cv.w;
      const y = Math.floor(i / cv.w);
      const r = holeR(x, y);
      const v = (y + 0.5 - cy) / ry;
      let coal = -1;
      let inner = 0;
      for (let k = this.coals.length - 1; k >= 0; k--) {
        const q = this.coals[k];
        let dx = (x + 0.5 - q.x) / q.r;
        let dy = ((y + 0.5 - q.y) / q.r) * 1.2;
        // Lumps, not balls.
        const th = Math.atan2(dy, dx);
        const lump = 1 + 0.16 * Math.sin(2 * th + q.seed) + 0.11 * Math.sin(3 * th + q.seed * 1.7) + 0.06 * Math.sin(5 * th + q.seed * 2.3);
        dx /= lump;
        dy /= lump;
        const qq = dx * dx + dy * dy;
        if (qq > 1) continue;
        coal = k;
        const nz = Math.sqrt(1 - qq);
        const hx = HOT.x - q.x;
        const hy = HOT.y - q.y;
        const hl = Math.hypot(hx, hy) || 1;
        inner = clamp(0.22 + 0.5 * ((dx * hx + dy * hy) / hl) + 0.3 * nz - (qq > 0.8 ? 0.25 : 0));
        break;
      }
      const hd = Math.hypot((x - HOT.x) / rx, (y - HOT.y) / ry);
      // The back of the cave: white-hot low down, darkening to the roof.
      const base = 0.97 - hd * 0.5 - smoothstep(-0.3, -1, v) * smoothstep(0.5, 1, r) * 0.42 - smoothstep(0.82, 1, r) * 0.12;
      const flame = 1;
      rows.push([i, x, y, r, base, coal, inner, flame, bayer(x, y)]);
    }
    const col = (k: number) => rows.map((row) => row[k]);
    this.px = {
      n: rows.length,
      i: Int32Array.from(col(0)),
      x: Int16Array.from(col(1)),
      y: Int16Array.from(col(2)),
      r: Float32Array.from(col(3)),
      base: Float32Array.from(col(4)),
      coal: Int16Array.from(col(5)),
      inner: Float32Array.from(col(6)),
      flame: Float32Array.from(col(7)),
      thr: Float32Array.from(col(8)),
    };
    this.candidates = [];
  }

  /** How hard the oven is burning: it draws with each breath out, and belches after the hiccup. */
  intensity(t: number): number {
    return 0.8 + 0.2 * exhale(t - 0.25) + 0.75 * flare(t);
  }

  draw(d: Uint32Array, t: number): void {
    const I = this.intensity(t);
    const fl = flare(t);
    const rise = Math.floor(cyc(t, 8) * FLAME_ROWS);
    const coalHeat = new Float32Array(this.coals.length);
    for (let k = 0; k < coalHeat.length; k++) coalHeat[k] = 0.5 + 0.5 * Math.sin(TAU * (cyc(t, this.coalRate[k]) + this.coalPhase[k]));
    const drive = 0.66 + 0.34 * I;
    const top = HEAT.length - 1;
    const p = this.px;
    const flame = this.flame;
    for (let q = 0; q < p.n; q++) {
      let heat: number;
      const coal = p.coal[q];
      const r = p.r[q];
      if (coal >= 0) {
        // A coal: dark crust, glowing where it faces the heart of the fire.
        heat = 0.14 + p.inner[q] * (0.5 + 0.2 * coalHeat[coal]) + 0.16 * (1 - r);
      } else {
        heat = p.base[q] + flame[((p.y[q] + rise) % FLAME_ROWS) * FLAME_COLS + p.x[q] - X0] * p.flame[q];
      }
      heat = heat * drive + fl * 0.3 * (1.2 - (r < 1.2 ? r : 1.2));
      const f = (heat < 0 ? 0 : heat > 1 ? 1 : heat) * top;
      let k = f | 0;
      // Dither only near each step, so the flames read as shapes.
      if ((f - k - 0.5) * 2 + 0.5 > p.thr[q]) k++;
      d[p.i[q]] = HEAT[k > top ? top : k];
    }
  }

  /**
   * The belch: after the hiccup, fire licks out over the top of the opening
   * in stepped tongues (12 fps) that leap and fall back as the flare decays.
   */
  drawBelch(d: Uint32Array, w: number, t: number): void {
    const fl = flare(t);
    if (fl < 0.04) return;
    const { x: cx, y: cy, rx, ry } = HOLE;
    const frame = step(t, 1, 384);
    for (let x = Math.floor(cx - rx * 0.92); x <= cx + rx * 0.92; x++) {
      const u = (x + 0.5 - cx) / rx;
      const topY = cy - ry * Math.sqrt(Math.max(0, 1 - u * u)) * holeWobble(Math.atan2(-Math.sqrt(Math.max(0, 1 - u * u)), u)) + 3;
      const lick = 0.55 + 0.45 * Math.sin(x * 0.55 + frame * 1.7) * Math.sin(x * 0.23 - frame * 0.9);
      const h = fl * (1 - Math.abs(u) * 0.55) * lick * 46;
      for (let j = 0; j < h; j++) {
        const k = j / h;
        const y = Math.round(topY - j);
        if (y < 0) break;
        if (k > 0.8 && bayer(x, y) < 0.5) continue;
        d[y * w + x] = k < 0.3 ? HEAT[9] : k < 0.55 ? HEAT[8] : k < 0.8 ? HEAT[7] : HEAT[6];
      }
    }
  }
}
