import { PixelBuffer } from '../../engine/buffer';
import { type Color, hex, mix, ramp, scale, TRANSPARENT } from '../../engine/color';
import { dmix } from '../../engine/dither';
import { Mask, paint } from '../../engine/mask';
import { Pen } from '../../engine/pen';
import { fbm2, Rng } from '../../engine/rng';
import { H, HORIZON, W } from './layout';
import { P } from './palette';

export interface VillageLight {
  x: number;
  y: number;
  w: number;
  h: number;
  seed: number;
}

export interface SmokeSource {
  x: number;
  y: number;
  seed: number;
}

/**
 * The far world: sky, the pale colonnade of distant trunks, the hill village.
 * All static — rendered once at startup into two layers that the mist drifts
 * between, which is where the depth comes from (Hashimoto's stacked planes).
 */
export class Backdrop {
  /** Opaque: sky + farthest trees. */
  readonly far = new PixelBuffer(W, H);
  /** Transparent: hill, village, nearer trunks. */
  readonly mid = new PixelBuffer(W, H);
  readonly windows: VillageLight[] = [];
  readonly smoke: SmokeSource[] = [];
  readonly pennant = { x: 0, y: 0 };

  constructor() {
    this.paintSky();
    this.paintFarTrees();
    this.paintHill();
    this.paintVillage();
    this.paintMidTrees();
    this.fogMid();
  }

  private paintSky(): void {
    const b = this.far;
    for (let y = 0; y < H; y++) {
      const k = Math.min(1, y / HORIZON);
      const base = k < 0.5 ? mix(P.skyTop, P.skyMid, k * 2) : mix(P.skyMid, P.skyLow, (k - 0.5) * 2);
      for (let x = 0; x < W; x++) {
        // A warm, rain-diffused glow over the village: the one "sun" in the picture.
        const dx = (x - 470) / 250;
        const dy = (y - 160) / 120;
        const g = Math.max(0, 1 - dx * dx - dy * dy);
        let c = dmix(base, P.glow, g * g * 0.62, x, y, 6);
        // Painterly cloud mottling, very low contrast.
        const n = fbm2(x / 46, y / 22, 7, W / 46);
        c = dmix(c, P.fogCool, Math.max(0, n - 0.48) * 0.9, x, y, 4);
        b.data[y * W + x] = c;
      }
    }
  }

  private trunk(b: PixelBuffer, rng: Rng, x: number, w: number, top: number, bottom: number, col: Color, dark: Color): void {
    const lean = rng.range(-0.06, 0.06);
    const pts: Array<readonly [number, number, number]> = [];
    for (let y = top; y <= bottom; y += 10) {
      const k = (y - top) / (bottom - top);
      pts.push([x + lean * (y - bottom) + Math.sin(y * 0.05 + x) * 1.2, y, (w / 2) * (0.75 + 0.35 * k)]);
    }
    const m = Mask.stroke(pts);
    paint(b, m, { lo: dark, mid: col, hi: mix(col, P.skyLow, 0.3) }, { ink: false, shadow: Math.max(1, Math.round(w / 5)), light: [-1, 0] });
    // A few limbs reaching up into the murk.
    const limbs = rng.int(1, 3);
    for (let i = 0; i < limbs; i++) {
      const y0 = rng.range(top + 20, top + (bottom - top) * 0.5);
      const dir = rng.next() < 0.5 ? -1 : 1;
      const len = rng.range(20, 45);
      const lm = Mask.capsule(x + lean * (y0 - bottom), y0, x + dir * len * 0.7, y0 - len, w * 0.22, 0.8);
      paint(b, lm, col, { ink: false });
    }
  }

  private paintFarTrees(): void {
    const rng = new Rng(11);
    const b = this.far;
    // Two ranks of ghost-trunks, the farther one barely separated from the fog.
    for (const rank of [0, 1]) {
      const col = rank === 0 ? mix(P.farTree, P.skyMid, 0.35) : P.farTree;
      const dark = rank === 0 ? mix(P.farTree2, P.skyMid, 0.35) : P.farTree2;
      const n = rank === 0 ? 18 : 12;
      for (let i = 0; i < n; i++) {
        const x = (i + rng.range(0.1, 0.9)) * (W / n);
        const w = rank === 0 ? rng.range(4, 8) : rng.range(7, 13);
        this.trunk(b, rng, x, w, -10, HORIZON + 4, col, dark);
      }
      // Soft foliage masses hanging at the top of the frame.
      for (let i = 0; i < 70; i++) {
        const x = rng.range(0, W);
        const y = rng.range(-10, 70) * (rank === 0 ? 1 : 0.7);
        const r = rng.range(5, 13);
        const fc = mix(rank === 0 ? P.farTree : P.farTree2, hex('#8fa58f'), 0.4);
        paint(b, Mask.ellipse(x, y, r, r * 0.8), mix(fc, P.skyTop, rank === 0 ? 0.4 : 0.15), { ink: false });
      }
    }
    // Ground fog pooled along the horizon.
    for (let y = 120; y < H; y++) {
      const k = Math.min(1, Math.max(0, (y - 120) / (HORIZON - 120)));
      for (let x = 0; x < W; x++) b.data[y * W + x] = dmix(b.data[y * W + x], P.fog, k * 0.75, x, y, 4);
    }
  }

  private hillY(x: number): number {
    return 194 + Math.sin(x * 0.012 + 1) * 6 + Math.sin(x * 0.041) * 2 - Math.max(0, 1 - Math.abs(x - 470) / 140) * 10;
  }

  private paintHill(): void {
    const b = this.mid;
    for (let x = 0; x < W; x++) {
      const top = Math.round(this.hillY(x));
      for (let y = top; y < HORIZON + 8; y++) {
        const n = fbm2(x / 9, y / 5, 21, W / 9);
        const c = dmix(P.hill, P.hillDark, n * 1.2 - 0.2 + (y - top) * 0.02, x, y, 3);
        b.data[y * W + x] = y === top ? mix(c, P.skyLow, 0.4) : c;
      }
    }
  }

  private paintVillage(): void {
    const b = this.mid;
    const pen = new Pen(b, 0, 0, false, { ink: false });
    const rng = new Rng(23);

    const plaster = ramp('#a9a594');
    const plasterWarm = ramp('#b29f80');
    const stone = ramp('#8c8f88');
    const thatch = ramp('#80705a');
    const slate = ramp('#5f676b');
    const timber = hex('#4b4740');

    const house = (x: number, w: number, h: number, roofH: number, wall = plaster, roof = thatch, chimney = true) => {
      const base = Math.round(this.hillY(x + w / 2)) + 3;
      const top = base - h;
      pen.poly([[x, base], [x, top], [x + w, top], [x + w, base]], wall, { light: [-1, 0], shadow: 2 });
      // Half-timbering.
      if (wall === plaster || wall === plasterWarm) {
        pen.line(x, top, x + w - 1, top, timber);
        pen.line(x, top, x, base, timber);
        pen.line(x + w - 1, top, x + w - 1, base, timber);
        pen.line(x + Math.floor(w / 2), top, x + Math.floor(w / 2), base, timber);
        pen.line(x, base - Math.floor(h / 2), x + w - 1, base - Math.floor(h / 2), timber);
        pen.line(x, top, x + Math.floor(w / 2), base - Math.floor(h / 2), timber);
      }
      // Roof with a thatch/slate texture.
      const rm = Mask.poly([[x - 3, top + 1], [x + w / 2, top - roofH], [x + w + 3, top + 1]]);
      paint(b, rm, roof, { ink: false, light: [-1, -1] });
      rm.forEach((px, py) => {
        if ((py + (px >> 2)) % 3 === 0 && rng.next() < 0.5) b.set(px, py, scale(roof.mid, 0.82));
      });
      if (chimney) {
        const cx = Math.round(x + w * rng.range(0.2, 0.75));
        const cy = Math.round(top - roofH * 0.45);
        pen.poly([[cx, cy + 4], [cx, cy - 4], [cx + 3, cy - 4], [cx + 3, cy + 4]], stone);
        this.smoke.push({ x: cx + 1.5, y: cy - 5, seed: this.smoke.length + 1 });
      }
      // Windows (lit per frame).
      const wins = Math.max(1, Math.floor(w / 9));
      for (let i = 0; i < wins; i++) {
        if (rng.next() < 0.2) continue;
        const wx = Math.round(x + ((i + 0.5) * w) / wins - 1);
        const wy = Math.round(top + h * 0.3);
        b.fillRect(wx, wy, 2, 3, hex('#3d3a36'));
        this.windows.push({ x: wx, y: wy, w: 2, h: 3, seed: this.windows.length + 1 });
      }
      // Door.
      if (w > 14) b.fillRect(Math.round(x + w * 0.3), base - 5, 3, 5, hex('#4a3d33'));
    };

    // Village wall along the hill crest.
    for (let x = 360; x < 618; x++) {
      const y = Math.round(this.hillY(x)) + 4;
      for (let j = 0; j < 4; j++) b.set(x, y - j, (x + j * 3) % 6 === 0 ? stone.lo : j === 3 ? stone.hi : stone.mid);
    }

    // Church: long nave + steeple, left of centre.
    {
      const x = 398;
      const base = Math.round(this.hillY(x + 14)) + 3;
      pen.poly([[x, base], [x, base - 14], [x + 30, base - 14], [x + 30, base]], stone, { light: [-1, 0] });
      const rm = Mask.poly([[x - 2, base - 13], [x + 15, base - 23], [x + 32, base - 13]]);
      paint(b, rm, slate, { ink: false });
      // Steeple tower.
      pen.poly([[x - 9, base], [x - 9, base - 30], [x + 1, base - 30], [x + 1, base]], stone, { light: [-1, 0] });
      paint(b, Mask.poly([[x - 11, base - 29], [x - 4, base - 52], [x + 3, base - 29]]), slate, { ink: false });
      b.fillRect(x - 6, base - 25, 3, 5, hex('#3d3a36'));
      this.windows.push({ x: x - 6, y: base - 25, w: 3, h: 5, seed: 90 });
      // Rose window.
      b.set(x + 4, base - 10, hex('#3d3a36'));
      b.set(x + 14, base - 9, hex('#3d3a36'));
      b.set(x + 24, base - 9, hex('#3d3a36'));
      this.windows.push({ x: x + 14, y: base - 9, w: 1, h: 1, seed: 91 });
    }

    house(366, 20, 12, 9, plasterWarm, thatch);
    house(436, 16, 11, 8, plaster, slate);
    house(453, 22, 13, 10, plaster, thatch);
    house(477, 14, 10, 7, plasterWarm, thatch, false);

    // Round watch-tower with a conical cap and a pennant.
    {
      const x = 498;
      const base = Math.round(this.hillY(x + 7)) + 3;
      pen.poly([[x, base], [x, base - 36], [x + 14, base - 36], [x + 14, base]], stone, { light: [-1, 0], shadow: 4 });
      for (let y = base - 34; y < base; y += 4) pen.line(x + 1, y, x + 12, y, scale(stone.mid, 0.9));
      paint(b, Mask.poly([[x - 3, base - 35], [x + 7, base - 55], [x + 17, base - 35]]), slate, { ink: false });
      b.fillRect(x + 5, base - 26, 3, 4, hex('#3d3a36'));
      this.windows.push({ x: x + 5, y: base - 26, w: 3, h: 4, seed: 92 });
      b.line(x + 7, base - 55, x + 7, base - 62, timber);
      this.pennant.x = x + 8;
      this.pennant.y = base - 62;
    }

    house(518, 24, 13, 10, plaster, thatch);
    house(546, 18, 11, 9, plasterWarm, slate);
    house(568, 20, 12, 8, plaster, thatch);
    house(592, 15, 10, 7, plasterWarm, thatch);

    // A watermill wheel by the stream's source.
    {
      const cx = 612;
      const cy = Math.round(this.hillY(612)) - 2;
      paint(b, Mask.ellipse(cx, cy, 6, 6), ramp('#6c5f4e'), { ink: false });
      paint(b, Mask.ellipse(cx, cy, 3, 3), ramp('#5a4f42'), { ink: false });
      for (let a = 0; a < 8; a++) {
        const ang = (a / 8) * Math.PI * 2;
        b.set(Math.round(cx + Math.cos(ang) * 6), Math.round(cy + Math.sin(ang) * 6), hex('#4a4138'));
      }
    }
  }

  private paintMidTrees(): void {
    const rng = new Rng(41);
    const b = this.mid;
    const xs = [222, 252, 284, 318, 345, 626, 644];
    for (const x of xs) {
      const w = rng.range(9, 15);
      this.trunk(b, rng, x + rng.range(-6, 6), w, -10, HORIZON + 6, P.midTree, P.midTreeDark);
    }
    // Low shrubs along the hill foot, like the misty bushes of the reference.
    // Each bush is a heap of small leaf-dabs, lighter on top.
    for (let i = 0; i < 26; i++) {
      const x = rng.range(190, W);
      const y = rng.range(HORIZON - 2, HORIZON + 6);
      const size = rng.range(8, 20);
      const base = mix(P.midTree, P.hillDark, rng.next() * 0.6);
      for (let j = 0; j < size * 2.2; j++) {
        const a = rng.range(Math.PI, Math.PI * 2);
        const d = Math.sqrt(rng.next());
        const dx = Math.cos(a) * d * size;
        const dy = Math.sin(a) * d * size * 0.6;
        const top = -dy / (size * 0.6);
        const col = mix(mix(base, P.midTreeDark, 0.5), mix(base, P.skyLow, 0.25), top * 0.8 + rng.range(-0.2, 0.2));
        const r = rng.range(1.6, 3.2);
        paint(b, Mask.ellipse(x + dx, y + dy, r * 1.2, r), col, { ink: false });
      }
    }
  }

  /** Atmospheric perspective: everything in the mid layer sits behind ~40% fog. */
  private fogMid(): void {
    const d = this.mid.data;
    for (let y = 0; y < H; y++)
      for (let x = 0; x < W; x++) {
        const i = y * W + x;
        if (d[i] === TRANSPARENT) continue;
        d[i] = dmix(d[i], P.fog, 0.36 + Math.max(0, (HORIZON - y) / HORIZON) * 0.2, x, y, 4);
      }
  }
}
