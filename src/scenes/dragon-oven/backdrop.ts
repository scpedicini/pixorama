import { PixelBuffer } from '../../engine/buffer';
import { type Color, mix } from '../../engine/color';
import { dmix } from '../../engine/dither';
import { Mask, paint } from '../../engine/mask';
import { clamp, smoothstep, TAU } from '../../engine/math';
import { fbm2, noise1, rand, Rng } from '../../engine/rng';
import { drawSmoke } from '../../fx/smoke';
import { BELLY, H, HORIZON, MELT, ORB, STAR, W } from './layout';
import { P } from './palette';
import { clock, cyc, osc } from './timing';

/** Radius of the orb's halo. */
const ORB_R = 96;

const SKY_STOPS: ReadonlyArray<readonly [number, Color]> = [
  [0, P.sky0],
  [0.22, P.sky1],
  [0.48, P.sky2],
  [0.72, P.sky3],
  [0.88, P.sky4],
  [1, P.sky5],
];

function skyAt(k: number): Color {
  for (let i = 1; i < SKY_STOPS.length; i++) {
    const [k1, c1] = SKY_STOPS[i];
    if (k <= k1) {
      const [k0, c0] = SKY_STOPS[i - 1];
      return mix(c0, c1, (k - k0) / (k1 - k0));
    }
  }
  return SKY_STOPS[SKY_STOPS.length - 1][1];
}

interface Peak {
  x: number;
  y: number;
  /** Fall per pixel on the left and right flanks. */
  sl: number;
  sr: number;
  seed: number;
}

/** A mountain range as a crowd of sharp peaks; the skyline is their lower envelope. */
class Range {
  readonly peaks: Peak[] = [];
  constructor(seed: number, n: number, yMin: number, yMax: number, sMin: number, sMax: number, extra: Peak[] = []) {
    const rng = new Rng(seed);
    for (let i = 0; i < n; i++) {
      const x = ((i + rng.range(0.1, 0.9)) / n) * (W + 120) - 60;
      this.peaks.push({ x, y: rng.range(yMin, yMax), sl: rng.range(sMin, sMax), sr: rng.range(sMin, sMax), seed: seed * 100 + i });
    }
    this.peaks.push(...extra);
  }

  at(x: number): { y: number; p: Peak } {
    let best = Infinity;
    let bp = this.peaks[0];
    for (const p of this.peaks) {
      const y = p.y + (x < p.x ? (p.x - x) * p.sl : (x - p.x) * p.sr);
      if (y < best) {
        best = y;
        bp = p;
      }
    }
    // A little crag on the skyline.
    return { y: best + (noise1(x / 3, bp.seed) - 0.5) * 2.2, p: bp };
  }
}

const FAR = new Range(3, 9, 96, 140, 0.45, 0.9, [
  { x: 92, y: 74, sl: 0.7, sr: 0.62, seed: 901 },
  { x: 560, y: 70, sl: 0.6, sr: 0.75, seed: 902 },
]);
const NEAR = new Range(8, 12, 150, 178, 0.35, 0.7, [
  { x: 24, y: 128, sl: 0.6, sr: 0.55, seed: 903 },
  { x: 632, y: 136, sl: 0.6, sr: 0.5, seed: 904 },
]);

function nearRidge(x: number): number {
  return NEAR.at(x).y;
}

/** Where the castle's lit windows are, for flicker. */
interface Window {
  x: number;
  y: number;
  seed: number;
}

/**
 * The far world, painted once: Pelton's banded sky, two ranges of snow
 * peaks, the castle, pine-dark foothills and the snowfield. Animated pieces
 * (veils, orb emanations, stars, window light) are drawn over it per frame.
 */
export class Backdrop {
  readonly buf = new PixelBuffer(W, H);
  /** 1 where the frame shows open sky (veils and halo only touch these). */
  readonly sky = new Uint8Array(W * H);
  private veilTex = new Float32Array(W * 150);
  private ringIdx = new Int32Array(0);
  private ringD = new Float32Array(0);
  private windows: Window[] = [];
  private stars: Array<{ x: number; y: number; n: number; ph: number; big: boolean }> = [];
  readonly chimney = { x: 0, y: 0 };

  constructor() {
    this.paintSky();
    const skyOnly = this.buf.data.slice();
    this.paintPeaks();
    this.paintCastle();
    this.paintFoothills();
    this.paintSnowfield();
    // Anything painted over the sky since (peaks, castle, pines) is no longer sky.
    for (let i = 0; i < this.sky.length; i++) if (this.buf.data[i] !== skyOnly[i]) this.sky[i] = 0;
    this.bakeOrb();
    this.buildVeils();
    this.buildStars();
  }

  private paintSky(): void {
    const b = this.buf;
    for (let y = 0; y < HORIZON; y++) {
      const k = clamp(y / (HORIZON - 20));
      const base = skyAt(k);
      for (let x = 0; x < W; x++) {
        // Pelton's sky is never flat: it glows where the orb is.
        const dx = (x - ORB.x) / 230;
        const dy = (y - ORB.y) / 150;
        const g = Math.max(0, 1 - Math.sqrt(dx * dx + dy * dy));
        let c = dmix(base, P.sky4, g * g * 0.55, x, y, 8);
        // Long, low cloud bars near the horizon.
        const n = fbm2(x / 70, y / 5, 21, W / 70, 3);
        const bar = smoothstep(0.55, 0.75, n) * smoothstep(60, 150, y) * (1 - smoothstep(170, 200, y));
        c = dmix(c, mix(P.sky4, P.veil, 0.5), bar * 0.55, x, y, 4);
        const deep = smoothstep(0.62, 0.8, fbm2(x / 50, y / 4, 22, W / 50, 3)) * smoothstep(110, 160, y);
        c = dmix(c, P.sky2, deep * 0.4, x, y, 4);
        b.data[y * W + x] = c;
        this.sky[y * W + x] = 1;
      }
    }
  }

  private paintRange(range: Range, lit: Color, snow: Color, shade: Color, deep: Color, haze: number): void {
    const b = this.buf;
    for (let x = 0; x < W; x++) {
      const { y: ry, p } = range.at(x);
      const top = Math.round(ry);
      for (let y = Math.max(0, top); y < HORIZON + 2; y++) {
        const depth = y - top;
        // Faces turned toward the orb catch the rose light; the rest stays lavender.
        const facing = p.x < ORB.x ? x > p.x : x < p.x;
        let c = facing ? lit : snow;
        // Gullies radiate from each summit: noise over the angle from the apex.
        const a = (x - p.x) / (y - p.y + 4);
        const rib = noise1(a * 7 + 50, p.seed) * 0.7 + fbm2(x / 4, y / 9, p.seed, 1 << 20, 2) * 0.3;
        const fromTop = y - p.y;
        if (rib > 0.6 && fromTop > 8) c = facing ? shade : deep;
        else if (rib > 0.53 && fromTop > 6) c = mix(c, facing ? shade : deep, 0.4);
        // The near face of the ridge line is a crisp lit edge.
        if (depth === 0) c = facing ? mix(lit, P.orb, 0.3) : mix(snow, P.orb, 0.15);
        c = dmix(c, P.sky4, haze + clamp((y - (HORIZON - 30)) / 40) * 0.45, x, y, 4);
        b.data[y * W + x] = c;
      }
    }
  }

  private paintPeaks(): void {
    this.paintRange(FAR, mix(P.peakLit, P.sky4, 0.3), mix(P.peakSnow, P.sky3, 0.35), mix(P.peakShade, P.sky3, 0.4), mix(P.peakDeep, P.sky3, 0.35), 0.25);
    this.paintRange(NEAR, P.peakLit, P.peakSnow, P.peakShade, P.peakDeep, 0.05);
  }

  private paintCastle(): void {
    const b = this.buf;
    // On a shoulder of the near ridge, far left.
    const cx = 64;
    const base = Math.round(nearRidge(cx)) + 4;
    const col = P.castle;
    const roof = mix(P.castle, P.sky0, 0.3);
    const lit = mix(P.castle, P.peakLit, 0.25);
    const block = (x: number, y: number, w: number, h: number) => {
      b.fillRect(x, y, w, h, col);
      b.fillRect(x, y, 1, h, lit);
    };
    block(cx - 16, base - 12, 32, 12);
    block(cx - 22, base - 22, 7, 22);
    block(cx + 12, base - 26, 8, 26);
    block(cx - 5, base - 30, 10, 18);
    // Crenellations and conical roofs.
    for (let i = 0; i < 16; i += 2) b.fillRect(cx - 16 + i * 2, base - 14, 2, 2, col);
    const cone = (x: number, y: number, w: number, h: number) => paint(b, Mask.poly([[x - 1, y], [x + w + 1, y], [x + w / 2, y - h]]), roof, { ink: false });
    cone(cx - 22, base - 22, 7, 9);
    cone(cx + 12, base - 26, 8, 11);
    cone(cx - 5, base - 30, 10, 12);
    // Snow on the roofs.
    for (const [x, y] of [[cx - 19, base - 29], [cx + 15, base - 35], [cx - 1, base - 40]] as const) {
      b.set(x, y, P.peakSnow);
      b.set(x + 1, y, P.peakSnow);
    }
    // Windows (lit per frame).
    for (const [x, y] of [[cx - 19, base - 17], [cx + 15, base - 20], [cx + 15, base - 14], [cx - 1, base - 24], [cx - 10, base - 7], [cx + 5, base - 7]] as const)
      this.windows.push({ x, y, seed: x * 7 + y });
    for (const w of this.windows) b.fillRect(w.x, w.y, 2, 2, mix(P.castle, P.sky0, 0.5));
    this.chimney.x = cx + 16;
    this.chimney.y = base - 38;
  }

  private pine(b: PixelBuffer, x: number, base: number, h: number, body: Color, dark: Color, snow: Color): void {
    const tiers = Math.max(3, Math.round(h / 5));
    for (let i = 0; i < tiers; i++) {
      const k = i / tiers;
      const ty = base - h + k * h;
      const half = 1 + k * h * 0.32;
      const th = h / tiers + 2;
      for (let yy = 0; yy < th; yy++) {
        const hw = half * (yy / th) + 0.6;
        for (let xx = Math.floor(-hw); xx <= Math.ceil(hw); xx++) {
          const px = x + xx;
          const py = Math.round(ty + yy);
          let c = xx > hw * 0.15 ? dark : body;
          // Snow lies on the upper face of each tier.
          if (yy <= 1 + (Math.abs(xx) < hw * 0.6 ? 1 : 0) && Math.abs(xx) <= hw) c = snow;
          b.set(px, py, c);
        }
      }
    }
    b.set(x, base - h - 1, snow);
  }

  private paintFoothills(): void {
    const b = this.buf;
    const rng = new Rng(77);
    // A dark band of pines along the valley's far edge, thicker at the sides.
    for (let pass = 0; pass < 2; pass++) {
      const n = pass === 0 ? 120 : 70;
      for (let i = 0; i < n; i++) {
        const x = rng.range(-4, W + 4);
        const sideBias = Math.min(1, Math.abs(x - W / 2) / (W / 2));
        if (rng.next() > 0.25 + sideBias * 0.9) continue;
        const base = HORIZON + 3 + pass * 4 + rng.range(-2, 3);
        const h = rng.range(10, 18) + pass * 5;
        const fog = pass === 0 ? 0.35 : 0.1;
        this.pine(b, Math.round(x), Math.round(base), Math.round(h), mix(P.pine, P.sky3, fog), mix(P.pineLo, P.sky3, fog), mix(P.pineSnow, P.sky3, fog * 0.6));
      }
    }
  }

  private paintSnowfield(): void {
    const b = this.buf;
    const top = HORIZON + 2;
    for (let y = top; y < H; y++) {
      const k = (y - top) / (H - top);
      // Ground-plane coordinates: rows crowd together toward the horizon.
      const gz = 900 / (y - HORIZON + 14);
      for (let x = 0; x < W; x++) {
        // Pines planted along the far edge were painted first.
        if (b.data[y * W + x] !== 0) continue;
        const gx = ((x - W / 2) * gz) / 300;
        // Wind-carved drifts: long swells, lit on their windward crest, blue in the lee.
        const n = fbm2(gx / 9, gz / 2.2, 41, 1 << 20, 3);
        const n2 = fbm2(gx / 9, (gz + 0.6) / 2.2, 41, 1 << 20, 3);
        const crest = n - n2;
        let c = mix(P.snowLo, P.snow, clamp(k * 3.5));
        if (crest > 0.03) c = dmix(c, P.snowHi, clamp((crest - 0.03) * 14) * 0.8, x, y, 3);
        else if (crest < -0.04) c = dmix(c, P.snowLo, clamp((-0.04 - crest) * 10) * 0.7, x, y, 3);
        // The sky's rose in the far snow.
        c = dmix(c, P.sky4, clamp(1 - k * 3) * 0.35, x, y, 4);
        // The hearth warms everything within reach, static part.
        const dx = (x - BELLY.x) / 250;
        const dy = (y - MELT.y) / 80;
        const g = Math.max(0, 1 - Math.sqrt(dx * dx + dy * dy));
        c = dmix(c, P.snowWarm, g * g * 0.5, x, y, 6);
        b.data[y * W + x] = c;
      }
    }
    this.paintStream();
  }

  /** A frozen stream winding out of the far left of the valley. */
  private paintStream(): void {
    const b = this.buf;
    for (let y = HORIZON + 6; y < H; y++) {
      const k = (y - HORIZON) / (H - HORIZON);
      const cx = 190 - k * 260 + Math.sin(k * 7) * 22;
      const hw = 1.5 + k * 14;
      for (let x = Math.floor(cx - hw - 2); x <= Math.ceil(cx + hw + 2); x++) {
        if (x < 0 || x >= W) continue;
        const u = (x - cx) / hw;
        if (Math.abs(u) > 1.12) continue;
        if (Math.abs(u) > 1) {
          b.data[y * W + x] = P.snowHi;
          continue;
        }
        let c = mix(P.iceLo, P.ice, clamp(1 - Math.abs(u)));
        // Reflected sky: the orb's gold lies along the middle of the ice.
        if (Math.abs(u) < 0.3) c = dmix(c, P.sky4, 0.6 - Math.abs(u), x, y, 3);
        const crack = fbm2(x / 6, y / 2, 55, 1 << 20, 2);
        if (crack > 0.66) c = P.iceHi;
        b.data[y * W + x] = c;
      }
    }
  }

  private buildVeils(): void {
    for (let y = 0; y < 150; y++) {
      for (let x = 0; x < W; x++) {
        // Draped curtains: thin vertical folds that sway as they rise.
        const wx = x + Math.sin(y / 23 + x / 90) * 9;
        const n = fbm2(wx / 9, y / 70, 61, W / 9, 3);
        const fold = Math.max(0, (n - 0.56) / 0.44);
        const fade = smoothstep(20, 90, y) * (1 - smoothstep(125, 150, y));
        this.veilTex[y * W + x] = fold * fade;
      }
    }
  }

  private buildStars(): void {
    const rng = new Rng(5);
    for (let i = 0; i < 70; i++) {
      const x = rng.range(0, W);
      const y = rng.range(0, 110) * rng.next();
      const d = Math.hypot(x - ORB.x, y - ORB.y);
      if (d < 70) continue;
      this.stars.push({ x: Math.round(x), y: Math.round(y), n: rng.int(2, 6), ph: rng.next(), big: rng.next() < 0.12 });
    }
  }

  /** Veils of light rising behind the peaks, sliding one width per loop. */
  drawVeils(out: PixelBuffer, t: number): void {
    const off = Math.floor(cyc(t, 1) * W);
    const breathe = 0.75 + 0.25 * osc(t, 2);
    for (let y = 30; y < 150; y++) {
      const row = y * W;
      for (let x = 0; x < W; x++) {
        let sx = x - off;
        if (sx < 0) sx += W;
        const v = this.veilTex[row + sx];
        if (v < 0.05) continue;
        // Only in open sky.
        if (!this.sky[row + x]) continue;
        const near = clamp(1 - Math.abs(x - ORB.x) / 300);
        const k = v * (0.18 + 0.32 * near) * breathe;
        out.data[row + x] = dmix(out.data[row + x], y > 100 ? P.veilGold : P.veil, k, x, y, 6);
      }
    }
  }

  /** Bake the orb and its steady halo into the sky; list the halo's pixels by radius for the rings. */
  private bakeOrb(): void {
    const { x: ox, y: oy, r } = ORB;
    const R = ORB_R;
    const ring: Array<[number, number]> = [];
    for (let y = Math.max(0, oy - R); y < Math.min(HORIZON, oy + R); y++)
      for (let x = ox - R; x < ox + R; x++) {
        const d = Math.hypot(x + 0.5 - ox, y + 0.5 - oy);
        const i = y * W + x;
        if (d > R || !this.sky[i]) continue;
        if (d <= r) {
          // The orb itself: a flat, luminous disc with a rim and one soft crescent.
          let c: Color = P.orb;
          if (d > r - 1.5) c = P.orbRim;
          const cres = Math.hypot(x + 0.5 - (ox + 4), y + 0.5 - (oy + 3));
          if (cres > r - 2 && d < r - 1.5) c = mix(P.orb, P.orbRim, 0.5);
          this.buf.data[i] = c;
          this.sky[i] = 0;
          continue;
        }
        const halo = Math.pow(1 - (d - r) / (R - r), 2.2);
        this.buf.data[i] = dmix(this.buf.data[i], P.halo1, halo * 0.8, x, y, 8);
        ring.push([i, d]);
      }
    ring.sort((a, b) => a[1] - b[1]);
    this.ringIdx = Int32Array.from(ring.map((q) => q[0]));
    this.ringD = Float32Array.from(ring.map((q) => q[1]));
  }

  /** Pelton's concentric light: rings that swell out of the orb and dissolve. */
  drawOrb(out: PixelBuffer, t: number): void {
    const { r } = ORB;
    const R = ORB_R;
    const d = this.ringD;
    for (let k = 0; k < 3; k++) {
      const ph = cyc(t, 4, k / 3);
      const rr = r + 4 + ph * (R - r - 4);
      const fade = Math.sin(ph * Math.PI) * 0.55;
      const col = k === 1 ? P.halo2 : P.orbRim;
      // Binary search to the inner edge of this ring's band.
      let lo = 0;
      let hi = d.length;
      while (lo < hi) {
        const m = (lo + hi) >> 1;
        if (d[m] < rr - 1.6) lo = m + 1;
        else hi = m;
      }
      for (let j = lo; j < d.length && d[j] < rr + 1.6; j++) {
        const i = this.ringIdx[j];
        const a = (1 - Math.abs(d[j] - rr) / 1.6) * fade;
        out.data[i] = dmix(out.data[i], col, a, i % W, (i / W) | 0, 4);
      }
    }
  }

  drawStars(out: PixelBuffer, t: number): void {
    for (const s of this.stars) {
      const tw = 0.5 + 0.5 * Math.sin(TAU * (cyc(t, s.n) + s.ph));
      const base = out.data[s.y * W + s.x];
      const k = (s.big ? 0.5 : 0.25) + tw * (s.big ? 0.5 : 0.5);
      out.data[s.y * W + s.x] = mix(base, P.star, Math.min(1, k));
      if (s.big && tw > 0.7) {
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) out.blend(s.x + dx, s.y + dy, P.starCool, 0.35);
      }
    }
    // Pelton's star: a long-rayed cross that slowly breathes.
    const { x, y } = STAR;
    const pulse = 0.5 + 0.5 * osc(t, 4);
    const len = 7 + Math.round(pulse * 5);
    for (let i = -len; i <= len; i++) {
      const a = (1 - Math.abs(i) / (len + 1)) ** 1.4;
      out.blend(x + i, y, P.star, a);
      out.blend(x, y + i, P.star, a);
    }
    const dl = Math.round(len * 0.35);
    for (let i = -dl; i <= dl; i++) {
      const a = (1 - Math.abs(i) / (dl + 1)) * 0.45;
      out.blend(x + i, y + i, P.starCool, a);
      out.blend(x + i, y - i, P.starCool, a);
    }
    out.blend(x, y, P.star, 1);
    out.blend(x - 1, y, P.star, 0.9);
    out.blend(x + 1, y, P.star, 0.9);
    out.blend(x, y - 1, P.star, 0.9);
    out.blend(x, y + 1, P.star, 0.9);
  }

  drawCastle(out: PixelBuffer, t: number): void {
    for (const w of this.windows) {
      const f = 0.75 + 0.25 * Math.sin(TAU * (cyc(t, 7 + (w.seed % 5)) + rand(w.seed)));
      const c = mix(mix(P.castle, P.sky0, 0.5), P.castleLit, f);
      out.fillRect(w.x, w.y, 2, 2, c);
      out.blend(w.x, w.y - 1, P.castleLit, 0.18 * f);
    }
    drawSmoke(out, clock, t, this.chimney.x, this.chimney.y, { puffs: 6, cycles: 4, rise: 26, drift: 14, r0: 0.6, r1: 2.6, color: mix(P.sky3, P.veil, 0.5), alpha: 0.5, seed: 3 });
  }
}
