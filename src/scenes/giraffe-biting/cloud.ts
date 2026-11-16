/**
 * The solitary rain cloud: a cluster of boiling puffs, dark-bellied with
 * water, a hard white solarised line along its sunlit crown. After the bite
 * it has a scalloped notch out of its underside, deflates as it drains, and
 * finally frays into nothing.
 *
 * Also here: the "palatine", a stole of cloud fluff the giraffe wears
 * around its neck after pulling its head out of the cloud.
 */
import type { PixelBuffer } from '../../engine/buffer';
import { type Color, mix } from '../../engine/color';
import { bayer, dmix, dpass } from '../../engine/dither';
import { bump, clamp, smoothstep } from '../../engine/math';
import { noise2, rand } from '../../engine/rng';
import { tone } from '../../engine/shade';
import { GY, H, NOTCH, SHADOW, W } from './layout';
import { CLOUD_DRY, CLOUD_T, P } from './palette';
import { cloudAt, type CloudState } from './story';
import { cyc, EV, LOOP, osc } from './timing';
import type { TubeSample } from './tube';

/** Puffs in cloud space: [x, y, r]. The base is flat at y = BASE. */
const PUFFS: ReadonlyArray<readonly [number, number, number]> = [
  [-41, 5, 11],
  [-31, -5, 14],
  [-13, -13, 18],
  [8, -12, 17],
  [27, -4, 14],
  [41, 4, 11],
  [-22, 6, 13],
  [-3, 4, 15],
  [15, 5, 14],
  [31, 8, 9],
  [-48, 10, 6],
  [48, 10, 6],
  [-2, -24, 10],
];
const BASE = 15.5;
/** The bite: three overlapping tooth-scallops around the notch. */
const BITE: ReadonlyArray<readonly [number, number, number]> = [
  [NOTCH.x - 7.5, NOTCH.y + 0.5, 6.4],
  [NOTCH.x, NOTCH.y - 4, 7.6],
  [NOTCH.x + 7.5, NOTCH.y + 0.5, 6.4],
];

const LX = 0.55;
const LY = -0.66;
const LZ = 0.5;

/** Static noise in cloud space, sampled on a quarter-unit grid (it moves and scales with the cloud). */
const G = { x0: -66, y0: -46, step: 0.25, w: 529, h: 297 } as const;
function grid(fn: (lx: number, ly: number) => number): Float32Array {
  const a = new Float32Array(G.w * G.h);
  for (let j = 0; j < G.h; j++) for (let i = 0; i < G.w; i++) a[j * G.w + i] = fn(G.x0 + i * G.step, G.y0 + j * G.step);
  return a;
}
function sample(a: Float32Array, lx: number, ly: number): number {
  const i = Math.max(0, Math.min(G.w - 1, Math.round((lx - G.x0) / G.step)));
  const j = Math.max(0, Math.min(G.h - 1, Math.round((ly - G.y0) / G.step)));
  return a[j * G.w + i];
}

export class Cloud {
  private inside = new Uint8Array(W * H);
  private kf = new Float32Array(W * H);
  private kf2 = new Float32Array(W * H);
  private best = new Uint8Array(W * H);
  private ramp: Color[] = CLOUD_T.slice();
  private radii = new Float32Array(PUFFS.length);
  private edgeN = grid((x, y) => noise2(x / 4.5, y / 4.5, 41));
  private baseN = grid((x) => noise2(x / 3, 7, 42));
  private fadeN = grid((x, y) => noise2(x / 3.5, y / 3.5, 43));
  private lipN = grid((x) => noise2(x / 1.5, 3, 44));
  private wetN = grid((x, y) => noise2(x / 2, y / 2, 45));
  private fk = 0;
  private fk2 = 0;
  private fi = 0;

  /** Field value (≤ 1), the runner-up, and the winning puff, at cloud-space (lx, ly). Results in fk, fk2, fi. */
  private field(lx: number, ly: number, c: CloudState): void {
    let k = -1;
    let k2 = -1;
    let bi = 0;
    const n = (sample(this.edgeN, lx, ly) - 0.5) * 3.2;
    for (let i = 0; i < PUFFS.length; i++) {
      const p = PUFFS[i];
      const r = this.radii[i] + n;
      const dx = lx - p[0];
      const dy = ly - p[1];
      const v = 1 - (dx * dx + dy * dy) / (r * r);
      if (v > k) {
        k2 = k;
        k = v;
        bi = i;
      } else if (v > k2) k2 = v;
    }
    // Flat, slightly ragged base.
    const base = BASE + (sample(this.baseN, lx, 0) - 0.5) * 2.4;
    if (ly > base) k = Math.min(k, (base - ly) * 0.3);
    if (c.fade > 0) k -= c.fade * (1.05 + 0.9 * sample(this.fadeN, lx, ly));
    this.fk = k;
    this.fk2 = k2;
    this.fi = bi;
  }

  /** Signed distance (cloud units) to the bite, negative inside a scallop. */
  private bite(lx: number, ly: number): number {
    let d = Infinity;
    for (const [bx, by, br] of BITE) d = Math.min(d, Math.hypot(lx - bx, ly - by) - br);
    return d;
  }

  draw(out: PixelBuffer, t: number): void {
    const c = cloudAt(t);
    if (c.fade >= 1) return;
    for (let i = 0; i < CLOUD_T.length; i++) this.ramp[i] = mix(CLOUD_DRY[i], CLOUD_T[i], c.wet);
    for (let i = 0; i < PUFFS.length; i++) this.radii[i] = PUFFS[i][2] * (1 + 0.045 * osc(t, 3 + (i % 4), i * 0.17));
    const s = c.s;
    const x0 = Math.max(0, Math.floor(c.x - 58 * s));
    const x1 = Math.min(W - 1, Math.ceil(c.x + 58 * s));
    if (x1 < x0) return;
    const y0 = Math.max(0, Math.floor(c.y - 38 * s));
    const y1 = Math.min(H - 1, Math.ceil(c.y + 20 * s));
    if (x1 < 0 || x0 >= W) return;
    const inside = this.inside;
    // Pass 1: coverage.
    for (let y = y0; y <= y1; y++)
      for (let x = x0; x <= x1; x++) {
        const lx = (x + 0.5 - c.x) / s;
        const ly = (y + 0.5 - c.y) / s;
        this.field(lx, ly, c);
        const fk = this.fk;
        let on = fk > 0;
        // Wisps at a dissolving edge.
        if (on && c.fade > 0 && fk < 0.12) on = dpass(fk / 0.12, x, y);
        let v = on ? 1 : 0;
        // The bite opens a dark cavity into the cloud; only its lowest lip is open to the sky.
        if (on && c.bitten && this.bite(lx, ly) < 0) v = ly > BASE - 2 + (sample(this.lipN, lx, 0) - 0.5) * 2 ? 0 : 2;
        const i = y * W + x;
        inside[i] = v;
        this.kf[i] = fk;
        this.kf2[i] = this.fk2;
        this.best[i] = this.fi;
      }
    const at = (x: number, y: number) => x >= x0 && x <= x1 && y >= y0 && y <= y1 && inside[y * W + x] !== 0;
    // Pass 2: shade.
    for (let y = y0; y <= y1; y++)
      for (let x = x0; x <= x1; x++) {
        const cover = inside[y * W + x];
        if (!cover) continue;
        const lx = (x + 0.5 - c.x) / s;
        const ly = (y + 0.5 - c.y) / s;
        if (cover === 2) {
          // Inside the cavity: dark, wet cloud-flesh, darkest under the roof, a wet glint here and there.
          const depth = clamp(-this.bite(lx, ly) / 5);
          let col = dmix(P.hole1, P.hole0, depth, x, y, 3);
          if (sample(this.wetN, lx, ly) > 0.78) col = mix(col, P.water1, 0.5);
          out.data[y * W + x] = col;
          continue;
        }
        const i = y * W + x;
        const [px, py, pr] = PUFFS[this.best[i]];
        const nx = (lx - px) / pr;
        const ny = (ly - py) / pr;
        const nz = Math.sqrt(Math.max(0, 1 - nx * nx - ny * ny));
        let v = 0.16 + 0.84 * Math.max(0, nx * LX + ny * LY + nz * LZ);
        // Rain-heavy belly.
        v -= smoothstep(-8, BASE, ly) * (0.2 + 0.42 * c.wet);
        // Creases where one puff tucks behind another.
        if (this.kf2[i] > -0.05 && this.kf[i] < 0.2) v -= 0.18;
        let col = tone(this.ramp, v, x, y, 3);
        // The cut face of the bite: dark, wet cloud-flesh.
        if (c.bitten) {
          const d = this.bite(lx, ly);
          // Deepest under the roof of the bite, where the water wells out.
          const roof = ly < NOTCH.y ? 1 : 0.5;
          if (d < (1.8 * roof) / s + 0.4) col = dmix(this.ramp[3], this.ramp[1], clamp(d / 2), x, y, 2);
        }
        // Silhouette: a hard white line where it faces the sun, soft grey elsewhere.
        if (!at(x + 1, y) || !at(x, y - 1)) {
          if (!at(x, y - 1) || !at(x + 1, y - 1)) col = ly < 6 ? P.sun : col;
        } else if (!at(x - 1, y) || !at(x, y + 1)) col = mix(col, this.ramp[0], 0.55);
        out.data[y * W + x] = col;
      }
    this.drawVirga(out, t, c);
    this.drawCrumbs(out, t, c);
  }

  /** Before the bite the cloud teases: drops that evaporate before they land. */
  private drawVirga(out: PixelBuffer, t: number, c: CloudState): void {
    const k = 1 - smoothstep(EV.bite - 1, EV.bite, t);
    if (k <= 0 || c.x < 0) return;
    for (let i = 0; i < 9; i++) {
      const n = 9 + (i % 4);
      const p = cyc(t, n, rand(i, 51));
      const cycle = Math.floor((t * n) / LOOP + rand(i, 51));
      const x = Math.round(c.x + (rand(i, cycle, 52) - 0.5) * 70 * c.s);
      const fall = p * 34;
      const y = c.y + BASE * c.s + 1 + fall;
      const a = (1 - p) * 0.75 * k;
      if (a < 0.08) continue;
      out.blend(x, y, P.water3, a);
      out.blend(x, y - 1, P.water3, a * 0.5);
    }
  }

  /** Torn bits of fluff flung out by the bite. */
  private drawCrumbs(out: PixelBuffer, t: number, c: CloudState): void {
    const age = t - EV.bite;
    if (age < 0 || age > 1.6) return;
    const nx = c.x + NOTCH.x * c.s;
    const ny = c.y + NOTCH.y * c.s;
    for (let i = 0; i < 9; i++) {
      const a = Math.PI * (0.15 + 0.7 * rand(i, 61)) + (i % 2 ? 0 : Math.PI);
      const sp = 14 + 22 * rand(i, 62);
      const x = nx + Math.cos(a) * sp * age;
      const y = ny + Math.sin(a) * sp * age * 0.6 + 9 * age * age;
      const r = (1.6 + 1.6 * rand(i, 63)) * (1 - age / 1.6);
      puff(out, x, y, r, this.ramp, 1);
    }
  }

  /** A pale pool of shade on the ground under the cloud. */
  drawShadow(out: PixelBuffer, t: number): void {
    const c = cloudAt(t);
    const k = 0.32 * (1 - c.fade);
    if (k <= 0.02) return;
    const h = GY - c.y;
    const sx = c.x + SHADOW.dx * h;
    // (Lifted a little so the pool of shade stays in the picture.)
    const sy = Math.min(GY + SHADOW.dy * h, H - 12);
    const rx = 46 * c.s;
    const ry = 6 * c.s;
    for (let y = Math.floor(sy - ry); y <= sy + ry; y++) {
      if (y < 0 || y >= H) continue;
      for (let x = Math.floor(sx - rx); x <= sx + rx; x++) {
        if (x < 0 || x >= W) continue;
        const q = ((x - sx) / rx) ** 2 + ((y - sy) / ry) ** 2;
        if (q >= 1) continue;
        const e = clamp((1 - q) * 3);
        if (!dpass(e, x, y)) continue;
        out.data[y * W + x] = mix(out.data[y * W + x], P.shadow, k);
      }
    }
  }

  /**
   * The palatine: a collar of cloud fluff caught round the neck when the
   * head comes out of the cloud. It slides a little way down, drips, and
   * slowly evaporates.
   */
  drawCollar(out: PixelBuffer, t: number, neck: readonly TubeSample[]): void {
    const on = smoothstep(EV.pull - 0.1, EV.pull + 0.2, t);
    const evap = smoothstep(EV.last - 1, EV.rest + 1.2, t);
    if (on <= 0 || evap >= 1 || neck.length < 4) return;
    // Fraction of the way down from the head; it slips, then settles.
    const down = 0.14 + 0.2 * smoothstep(EV.pull + 0.3, EV.drink + 1.5, t) + 0.05 * smoothstep(EV.last, EV.rest, t);
    const i = Math.round((neck.length - 1) * (1 - down));
    const s = neck[i];
    const nx = -s.ty;
    const ny = s.tx;
    const ramp = CLOUD_DRY.slice() as Color[];
    const life = (1 - evap) * on;
    const R = s.r + 1;
    // Side tufts poking out past the neck, then the front band, sagging.
    const pts: Array<[number, number, number]> = [];
    for (let k = -1.25; k <= 1.251; k += 0.25) {
      const sag = (1 - k * k) * 2.2 + 1;
      const x = s.x + nx * R * k - s.tx * sag;
      const y = s.y + ny * R * k - s.ty * sag;
      const r = (Math.abs(k) > 1 ? 3.2 : 2.5) + 0.5 * osc(t, 12, k);
      pts.push([x, y, r]);
    }
    for (let j = 0; j < pts.length; j++) {
      const [x, y, r] = pts[j];
      // Evaporates tuft by tuft.
      if (rand(j, 71) < evap * 1.2) continue;
      puff(out, x, y, r * (0.55 + 0.45 * life), ramp, 1);
    }
    // Drips from the lowest point.
    if (evap < 0.8) {
      const low = pts[Math.floor(pts.length / 2)];
      for (let d = 0; d < 2; d++) {
        const ph = cyc(t, 22, d * 0.5);
        const fall = ph * ph * 60;
        if (ph < 0.25) continue;
        const dx = Math.round(low[0] + (d ? 3 : -2));
        const dy = Math.round(low[1] + low[2] + fall - 4);
        if (dy >= GY) continue;
        out.blend(dx, dy, P.water3, 0.85);
        out.blend(dx, dy - 1, P.water4, 0.5 * bump(ph));
      }
    }
  }
}

/** One small lit cloud puff (for crumbs and the collar). */
function puff(out: PixelBuffer, cx: number, cy: number, r: number, ramp: readonly Color[], k: number): void {
  if (r < 0.6) return;
  const rr = Math.ceil(r);
  for (let y = Math.floor(cy) - rr; y <= Math.floor(cy) + rr; y++)
    for (let x = Math.floor(cx) - rr; x <= Math.floor(cx) + rr; x++) {
      const dx = (x + 0.5 - cx) / r;
      const dy = (y + 0.5 - cy) / r;
      const q = dx * dx + dy * dy;
      if (q > 1 || x < 0 || y < 0 || x >= W || y >= H) continue;
      const v = 0.35 + 0.65 * clamp(dx * LX + dy * LY + Math.sqrt(1 - q) * LZ);
      let c = tone(ramp, v, x, y, 3);
      if (q > 0.7 && dx * LX + dy * LY < 0) c = mix(c, ramp[0], 0.4);
      if (k < 1 && bayer(x, y) > k) continue;
      out.data[y * W + x] = c;
    }
}
