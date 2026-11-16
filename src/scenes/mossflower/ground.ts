import { PixelBuffer } from '../../engine/buffer';
import { hex, mix, ramp, scale } from '../../engine/color';
import { dmix } from '../../engine/dither';
import { Mask, paint } from '../../engine/mask';
import { fbm2, noise1, Rng } from '../../engine/rng';
import { RAMPS } from './palette';
import { BRIDGE, bridgeHump, H, HORIZON, pathY, POND, STREAM, W } from './layout';
import { P } from './palette';

/**
 * The ground plane: meadow, footpath, banks, stones and the little stone
 * bridge, painted once. Water pixels are recorded in `water` (with a
 * per-pixel "mirror line") so the reflection pass can repaint them every frame.
 */
export class Ground {
  readonly buf = new PixelBuffer(W, H);
  /** 1 where there is open water. */
  readonly water = new Uint8Array(W * H);
  /** For each water pixel, the y of the far shore above it: reflections mirror about this line. */
  readonly shore = new Int16Array(W * H);
  /** Puddle centres on the path, for extra ripples. */
  readonly puddles: Array<{ x: number; y: number; rx: number; ry: number }> = [];
  /** Indices of every water pixel, for the per-frame reflection pass. */
  waterIdx = new Int32Array(0);
  /** Scratch: water pixels hidden behind something this frame. */
  readonly covered = new Uint8Array(W * H);

  constructor() {
    this.paintMeadow();
    this.paintMidground();
    this.paintWater();
    this.paintPath();
    this.paintStones();
    this.paintBridge();
    this.computeShore();
  }

  private paintMeadow(): void {
    const b = this.buf;
    for (let y = HORIZON; y < H; y++) {
      const depth = (y - HORIZON) / (H - HORIZON); // 0 far → 1 near
      const far = mix(P.hillDark, P.grassLight, 0.55);
      const base = depth < 0.35 ? mix(far, P.grass, depth / 0.35) : mix(P.grass, P.grassDark, (depth - 0.35) / 0.65);
      // Noise is squashed vertically (ground seen at a glancing angle) and chunkier up close.
      const sy = 3 + depth * 7;
      for (let x = 0; x < W; x++) {
        const n = fbm2(x / 16, (y - HORIZON) / sy + y * 0.02, 3, 1 << 16);
        let c = dmix(base, n > 0.5 ? P.grassLight : P.grassDeep, Math.abs(n - 0.5) * 1.2, x, y, 3);
        // Wet, misty sheen over the whole meadow; the distance dissolves into fog.
        c = dmix(c, P.fogCool, 0.18 + Math.max(0, 0.5 - depth * 1.5), x, y, 4);
        b.data[y * W + x] = c;
      }
    }
    // Grass tufts: tiny upright strokes, sparse far, dense near.
    const rng = new Rng(5);
    for (let i = 0; i < 2600; i++) {
      const y = Math.floor(HORIZON + 4 + Math.pow(rng.next(), 0.7) * (H - HORIZON - 4));
      const x = Math.floor(rng.range(0, W));
      const depth = (y - HORIZON) / (H - HORIZON);
      const len = 1 + Math.floor(depth * 4 * rng.next());
      const c = rng.next() < 0.5 ? mix(P.grassLight, P.moss, rng.next()) : P.grassDeep;
      const lean = rng.next() < 0.5 ? 0 : rng.next() < 0.5 ? -1 : 1;
      for (let j = 0; j < len; j++) b.set(x + (j === len - 1 ? lean : 0), y - j, mix(c, P.fog, Math.max(0, 0.4 - depth)));
    }
  }

  /** Field furniture in the middle distance: a drystone wall, a haystack, tussocks, wildflowers. */
  private paintMidground(): void {
    const b = this.buf;
    const rng = new Rng(314);
    const fogK = (y: number) => Math.max(0, 0.55 - (y - HORIZON) / 90);
    // Drystone wall, tumbledown in places, receding along a field boundary.
    for (let x = 196; x < 452; x += 3) {
      const y = 226 + (x - 196) * -0.04 + Math.sin(x * 0.05) * 1.5;
      if (x > 300 && x < 318) continue; // a gap where it has fallen
      const h = x > 290 && x < 330 ? 2 : 4;
      for (let j = 0; j < h; j++) {
        const c = j === h - 1 ? P.moss : (x + j) % 2 ? P.stone : P.stoneDark;
        b.fillRect(x + (j % 2), Math.round(y - j * 1.6), 3, 2, mix(c, P.fog, fogK(y)));
      }
      b.fillRect(x, Math.round(y + 1), 3, 1, mix(P.grassDeep, P.fog, fogK(y)));
    }
    // A haystack with a little thatched cap, leaning against the wall.
    {
      const x = 268;
      const y = 225;
      const straw = ramp(mix(hex('#b49a63'), P.fog, 0.35));
      paint(b, Mask.poly([[x - 9, y], [x - 7, y - 9], [x - 2, y - 15], [x + 2, y - 15], [x + 7, y - 9], [x + 9, y]]), straw, { ink: false, shadow: 2, light: [-1, -1] });
      for (let i = -7; i <= 7; i += 3) b.line(x + i, y - 1, x + i * 0.6, y - 10, straw.lo);
      paint(b, Mask.poly([[x - 4, y - 13], [x, y - 19], [x + 4, y - 13]]), mix(P.mud, P.fog, 0.3), { ink: false });
    }
    // Tussocks and low bushes, each a little heap of dabs.
    const bush = (x: number, y: number, size: number) => {
      const fk = fogK(y);
      for (let j = 0; j < size * 2.5; j++) {
        const a = rng.range(Math.PI, Math.PI * 2);
        const d = Math.sqrt(rng.next());
        const dx = Math.cos(a) * d * size * 1.3;
        const dy = Math.sin(a) * d * size * 0.7;
        const top = -dy / (size * 0.7);
        const col = mix(mix(P.grassDeep, P.leafLight, top * 0.8 + rng.range(-0.15, 0.15)), P.fog, fk);
        paint(b, Mask.ellipse(x + dx, y + dy, rng.range(1.5, 2.8), rng.range(1.2, 2)), col, { ink: false });
      }
    };
    const spots = [
      [214, 247, 7], [236, 244, 5], [340, 240, 6], [372, 246, 8], [418, 236, 5], [452, 250, 7],
      [566, 247, 8], [598, 238, 6], [628, 250, 9], [205, 282, 6], [470, 277, 6], [575, 280, 7],
      [612, 276, 6], [300, 232, 4], [526, 232, 5],
    ];
    for (const [x, y, s] of spots) bush(x, y, s);
    // Wildflowers: chard-coloured pin-pricks in the grass.
    const flowers = [P.chardCrimson, P.chardSaffron, P.chardMagenta, P.chardIvory];
    for (let i = 0; i < 140; i++) {
      const x = rng.range(190, W);
      const y = rng.range(HORIZON + 14, H - 10);
      if (x > 500 && y > 286) continue; // the garden
      const c = mix(rng.pick(flowers), P.fog, fogK(y) + 0.15);
      b.set(x, y, c);
      if (y > 270) b.set(x, y + 1, P.grassDeep);
    }
    // Signpost by the bridge.
    {
      const x = 470;
      const y = 258;
      const wood = RAMPS.wood;
      paint(b, Mask.rect(x, y - 20, 2, 21), wood, { ink: P.ink });
      paint(b, Mask.poly([[x - 9, y - 18], [x + 1, y - 18], [x + 1, y - 14], [x - 9, y - 14], [x - 11, y - 16]]), wood, { ink: P.ink });
      paint(b, Mask.poly([[x + 1, y - 12], [x + 10, y - 12], [x + 12, y - 10], [x + 10, y - 8], [x + 1, y - 8]]), wood, { ink: P.ink });
      b.line(x - 7, y - 16, x - 2, y - 16, wood.lo);
      b.line(x + 3, y - 10, x + 8, y - 10, wood.lo);
      b.set(x, y - 21, P.moss);
      b.set(x + 1, y - 21, P.moss);
    }
  }

  private waterMask(): Mask {
    let m = Mask.stroke(STREAM.map(([x, y, r]) => [x, y, r] as const));
    const { cx, cy, rx, ry } = POND;
    m = m.union(
      Mask.fromFn(cx - rx - 4, cy - ry - 4, cx + rx + 4, cy + ry + 4, (px, py) => {
        const a = Math.atan2((py - cy) / ry, (px - cx) / rx);
        const wob = 1 + (noise1((a / (Math.PI * 2)) * 14 + 7, 3, 14) - 0.5) * 0.22;
        const dx = (px - cx) / (rx * wob);
        const dy = (py - cy) / (ry * wob);
        return dx * dx + dy * dy <= 1;
      }),
    );
    return m;
  }

  private paintWater(): void {
    const b = this.buf;
    const m = this.waterMask();
    // Muddy bank: a ring around the water, wider on the far side.
    const bank = Mask.fromFn(m.x0 - 3, m.y0 - 3, m.x0 + m.w + 3, m.y0 + m.h + 3, (px, py) => {
      const x = Math.floor(px);
      const y = Math.floor(py);
      return !m.has(x, y) && (m.has(x, y + 1) || m.has(x, y + 2) || m.has(x - 1, y) || m.has(x + 1, y) || m.has(x, y - 1));
    });
    bank.forEach((x, y) => b.set(x, y, m.has(x, y + 1) || m.has(x, y + 2) ? P.mudDark : mix(P.mud, P.grassLight, 0.3)));
    m.forEach((x, y) => {
      b.set(x, y, P.water);
      this.water[y * W + x] = 1;
    });
    // Reeds and sedge around the pond edge.
    const rng = new Rng(77);
    for (let i = 0; i < 70; i++) {
      const a = rng.range(Math.PI * 0.95, Math.PI * 2.05);
      const x = Math.round(POND.cx + Math.cos(a) * POND.rx * rng.range(0.9, 1.05));
      const y = Math.round(POND.cy + Math.sin(a) * POND.ry * 0.95);
      const h = rng.int(3, 9);
      const c = rng.next() < 0.5 ? P.grassLight : P.moss;
      for (let j = 0; j < h; j++) b.set(x + (j > h - 3 ? (i & 1 ? 1 : -1) : 0), y - j, c);
    }
  }

  private paintPath(): void {
    const b = this.buf;
    const rng = new Rng(99);
    for (let x = 96; x < W; x++) {
      const yc = pathY(x) + bridgeHump(x); // ground path, ignoring the bridge deck
      const half = 3.5 + (x < 200 ? (200 - x) * 0.02 : 0);
      for (let y = Math.floor(yc - half - 1); y <= Math.ceil(yc + half + 1); y++) {
        if (this.water[y * W + x]) continue;
        const d = Math.abs(y - yc) / half;
        const n = fbm2(x / 6, y / 3, 9, 1 << 16);
        const k = 1 - d + (n - 0.5) * 0.9;
        if (k <= 0) continue;
        const c = dmix(P.path, P.mudWet, n * 0.9, x, y, 3);
        b.set(x, y, k < 0.25 ? dmix(b.get(x, y), c, k * 4, x, y, 2) : c);
      }
    }
    // Rain puddles in the ruts.
    const spots = [
      [168, 266, 9, 2],
      [232, 265, 6, 1.5],
      [298, 264, 11, 2],
      [404, 263, 8, 2],
      [592, 261, 10, 2],
      [626, 262, 6, 1.5],
    ];
    for (const [x, y, rx, ry] of spots) {
      const m = Mask.ellipse(x, y, rx, ry);
      m.forEach((px, py) => {
        b.set(px, py, P.water);
        this.water[py * W + px] = 1;
      });
      // Darker lip on the near edge.
      m.forEach((px, py) => {
        if (!m.has(px, py + 1)) b.set(px, py + 1, P.mudDark);
      });
      this.puddles.push({ x, y, rx, ry });
    }
    // Stepping pebbles at the path edge.
    for (let i = 0; i < 40; i++) {
      const x = rng.range(120, W);
      const y = pathY(x) + bridgeHump(x) + (rng.next() < 0.5 ? -5 : 5) + rng.range(-1, 1);
      if (this.water[Math.round(y) * W + Math.round(x)]) continue;
      b.set(x, y, P.stoneLight);
      b.set(x + 1, y, P.stone);
      b.set(x, y + 1, P.stoneDark);
    }
  }

  private paintStones(): void {
    const b = this.buf;
    const st = ramp('#8a8c82');
    const mossy = (x: number, y: number, rx: number, ry: number) => {
      const m = Mask.ellipse(x, y, rx, ry);
      paint(b, m, st, { light: [-1, -1], shadow: Math.max(1, Math.round(ry / 2)) });
      // Moss caps the top of every stone.
      m.forEach((px, py) => {
        if (!m.has(px, py - 2) && (px + py) % 3 !== 0) b.set(px, py, (px + py) % 2 ? P.moss : P.grassLight);
      });
      // Outline + dark contact shadow.
      Mask.ellipse(x, y + 1, rx + 1, ry).forEach((px, py) => {
        if (!m.has(px, py)) b.set(px, py, mix(b.get(px, py), P.inkCool, 0.55));
      });
    };
    // Stones ringing the pond and a flat one for the frog.
    mossy(262, 316, 7, 4);
    mossy(272, 322, 5, 3);
    mossy(462, 312, 6, 3);
    mossy(452, 334, 8, 4);
    mossy(310, 342, 6, 3);
    mossy(213, 300, 5, 3);
  }

  private paintBridge(): void {
    const b = this.buf;
    const { x0, x1, deckY } = BRIDGE;
    const stone = ramp('#8e8d80');
    const deckMask = Mask.fromFn(x0 - 2, deckY - 12, x1 + 2, deckY + 18, (px, py) => {
      const x = Math.floor(px);
      const top = deckY + 5 - bridgeHump(x) - 4;
      return py >= top && py <= top + 13 && px >= x0 - 1 && px <= x1 + 1;
    });
    // Arch opening where the stream passes.
    const archCx = (x0 + x1) / 2 - 4;
    const archTop = deckY + 4;
    const arch = Mask.fromFn(archCx - 16, archTop, archCx + 16, deckY + 22, (px, py) => {
      const dx = (px - archCx) / 14;
      const dy = (py - (deckY + 15)) / 11;
      return dx * dx + dy * dy <= 1 && py > archTop;
    });
    const body = deckMask.subtract(arch);
    paint(b, body, stone, { light: [-1, -1], shadow: 1 });
    // Ashlar courses.
    body.forEach((x, y) => {
      const course = Math.floor((y - deckY) / 3);
      const off = course % 2 ? 2 : 0;
      if ((y - deckY) % 3 === 0 || (x + off) % 6 === 0) b.set(x, y, scale(stone.mid, 0.82));
    });
    // Parapet top: moss and a lighter cap.
    body.forEach((x, y) => {
      if (!body.has(x, y - 1)) b.set(x, y, P.stoneLight);
      else if (!body.has(x, y - 2) && x % 4 !== 1) b.set(x, y, P.moss);
    });
    // Dark interior of the arch above the waterline.
    arch.forEach((x, y) => {
      if (!this.water[y * W + x]) b.set(x, y, mix(P.waterDeep, P.inkCool, 0.55));
    });
    // Arch voussoirs.
    arch.forEach((x, y) => {
      if (arch.isEdge(x, y) && body.has(x, y - 1)) b.set(x, y - 1, scale(stone.mid, 0.7));
    });
    // The bridge is solid: no water under its stones, and inked ends.
    const ink = hex('#2a2a26');
    body.forEach((x, y) => {
      this.water[y * W + x] = 0;
      if (!body.has(x - 1, y) || !body.has(x + 1, y)) b.set(x, y, mix(b.get(x, y), ink, 0.5));
    });
  }

  /** For each water column, find the far shore so reflections have a horizon to mirror about. */
  private computeShore(): void {
    for (let x = 0; x < W; x++) {
      let top = -1;
      for (let y = 0; y < H; y++) {
        const i = y * W + x;
        if (this.water[i]) {
          if (top < 0 || !this.water[i - W]) top = y;
          this.shore[i] = top;
        } else top = -1;
      }
    }
    const idx: number[] = [];
    for (let i = 0; i < W * H; i++) if (this.water[i]) idx.push(i);
    this.waterIdx = Int32Array.from(idx);
  }
}
