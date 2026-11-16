import { PixelBuffer } from '../../engine/buffer';
import { type Color, mix, scale } from '../../engine/color';
import { dmix } from '../../engine/dither';
import { ring } from '../../engine/math';
import { LOOP, since } from './timing';
import { curve, Mask, paint } from '../../engine/mask';
import { fbm2, rand, Rng } from '../../engine/rng';
import { H, W } from './layout';
import { CHARD_STEMS, P, RAMPS } from './palette';

export interface Leaf {
  a: number; // angle from vertical (radians, + = right)
  stem: number;
  blade: number;
  width: number;
  color: Color;
  seed: number;
}

export interface Plant {
  x: number;
  y: number;
  s: number;
  leaves: Leaf[];
}

/**
 * Rainbow chard, the noun of the seed and the garden's crop: inky crinkled
 * leaves on crimson, saffron, magenta and ivory stems. Leaves recoil and
 * spring back when raindrops hit them.
 */
export class Garden {
  readonly plants: Plant[] = [];
  /** Soil + fence, painted once. */
  readonly bed = new PixelBuffer(W, H);
  readonly basket = { x: 556, y: 336 };

  constructor() {
    this.paintBed();
    const rng = new Rng(4242);
    const rows: Array<[number, number[], number]> = [
      [309, [548, 574, 602, 628], 0.72],
      [332, [540, 612, 638], 0.95],
      [358, [528, 562, 596, 628], 1.2],
    ];
    for (const [y, xs, s] of rows)
      for (const x of xs) {
        const n = rng.int(5, 7);
        const leaves: Leaf[] = [];
        for (let i = 0; i < n; i++) {
          const a = ((i + 0.5) / n - 0.5) * 2.1 + rng.range(-0.15, 0.15);
          leaves.push({
            a,
            stem: rng.range(5, 9) * s,
            blade: rng.range(9, 13) * s,
            width: rng.range(5, 7) * s,
            color: CHARD_STEMS[rng.int(0, CHARD_STEMS.length - 1)],
            seed: rng.int(0, 1 << 20),
          });
        }
        // Draw outer leaves first so the upright ones sit in front.
        leaves.sort((p, q) => Math.abs(q.a) - Math.abs(p.a));
        this.plants.push({ x: x + rng.range(-3, 3), y, s, leaves });
      }
  }

  private paintBed(): void {
    const b = this.bed;
    // Tilled soil in furrows.
    for (let y = 296; y < H; y++)
      for (let x = 512; x < W; x++) {
        const edge = 528 - (y - 296) * 0.32;
        if (x < edge) continue;
        const furrow = Math.sin((y - 296) * 0.55 + Math.sin(x * 0.05) * 0.6);
        const n = fbm2(x / 5, y / 3, 61, 1 << 16);
        let c = furrow > 0.3 ? P.mud : P.mudDark;
        c = dmix(c, P.mudWet, n * 0.8, x, y, 3);
        if (furrow > 0.85) c = mix(c, P.path, 0.35);
        b.set(x, y, c);
      }
    // Wattle fence: stakes with woven withies.
    const wood = RAMPS.wood;
    const fence = (x0: number, y0: number, x1: number, y1: number) => {
      const len = Math.hypot(x1 - x0, y1 - y0);
      const n = Math.round(len / 7);
      for (let i = 0; i <= n; i++) {
        const x = x0 + ((x1 - x0) * i) / n;
        const y = y0 + ((y1 - y0) * i) / n;
        paint(b, Mask.capsule(x, y, x, y - 15, 1.2, 1), wood.lo, { ink: P.ink });
      }
      for (let row = 0; row < 4; row++) {
        for (let i = 0; i < n; i++) {
          const xa = x0 + ((x1 - x0) * i) / n;
          const ya = y0 + ((y1 - y0) * i) / n - 3 - row * 3.2;
          const xb = x0 + ((x1 - x0) * (i + 1)) / n;
          const yb = y0 + ((y1 - y0) * (i + 1)) / n - 3 - row * 3.2;
          const over = (i + row) % 2 ? 0.8 : -0.8;
          paint(b, Mask.stroke(curve(xa, ya, (xa + xb) / 2, (ya + yb) / 2 + over, xb, yb, 1.3, 1.3, 4)), (i + row) % 2 ? wood : RAMPS.woodDark, { ink: P.ink });
        }
      }
      // Moss on the top withy.
      for (let i = 0; i < n * 7; i += 3) {
        const x = x0 + ((x1 - x0) * i) / (n * 7);
        const y = y0 + ((y1 - y0) * i) / (n * 7) - 14;
        b.set(x, y, P.moss);
      }
    };
    fence(530, 298, 640, 290);
    fence(530, 298, 504, 360);
  }

  /** Angular offset of a leaf this frame: the sum of its recent raindrop impacts. */
  private recoil(t: number, leaf: Leaf): { off: number; hit: number } {
    let off = 0;
    let hit = 99;
    for (let j = 0; j < 4; j++) {
      const at = rand(leaf.seed, j) * LOOP;
      const dt = since(t, at);
      off += 0.16 * ring(dt, 2.4, 3.2);
      hit = Math.min(hit, dt);
    }
    return { off, hit };
  }

  drawLeaf(b: PixelBuffer, t: number, px: number, py: number, leaf: Leaf, opts: { extraA?: number; scale?: number; pull?: [number, number] } = {}): void {
    const { off, hit } = this.recoil(t, leaf);
    const sc = opts.scale ?? 1;
    if (sc <= 0.05) return;
    const a = leaf.a + off + (opts.extraA ?? 0);
    const dx = Math.sin(a);
    const dy = -Math.cos(a);
    let sx = px + dx * leaf.stem * sc;
    let sy = py + dy * leaf.stem * sc;
    if (opts.pull) {
      sx += opts.pull[0];
      sy += opts.pull[1];
    }
    // Blade droops outward a little more than the stem.
    const ba = a + Math.sign(a || 1) * 0.25;
    const bdx = Math.sin(ba);
    const bdy = -Math.cos(ba);
    const L = leaf.blade * sc;
    const cx = sx + bdx * L * 0.5;
    const cy = sy + bdy * L * 0.5;
    const stemCol = leaf.color;
    paint(b, Mask.capsule(px, py, sx, sy, 1.3 * sc, 0.9 * sc), stemCol, { ink: P.ink });
    const m = Mask.ellipse(cx, cy, L * 0.55, leaf.width * 0.5 * sc, ba - Math.PI / 2);
    const leafRamp = { lo: P.chardLeafDark, mid: P.chardLeaf, hi: P.chardLeafLight };
    paint(b, m, leafRamp, { ink: P.ink, light: [-1, -1], shadow: 1 });
    // Savoy crinkle: dark puckers and lighter bumps.
    m.forEach((x, y) => {
      if (m.isEdge(x, y)) return;
      const n = rand(x, y, leaf.seed & 1023);
      if (n < 0.14) b.set(x, y, P.chardLeafDark);
      else if (n > 0.9) b.set(x, y, P.chardLeafLight);
    });
    // Coloured midrib and a couple of veins.
    b.line(sx, sy, sx + bdx * L * 0.85, sy + bdy * L * 0.85, mix(stemCol, P.chardLeaf, 0.15));
    for (const f of [0.35, 0.6]) {
      const vx = sx + bdx * L * f;
      const vy = sy + bdy * L * f;
      b.set(vx - bdy * 1.6, vy + bdx * 1.6, mix(stemCol, P.chardLeaf, 0.55));
      b.set(vx + bdy * 1.6, vy - bdx * 1.6, mix(stemCol, P.chardLeaf, 0.55));
    }
    // A bead of rain on the leaf, and the flash of a fresh hit.
    b.set(cx - bdy * 1.2, cy + bdx * 1.2 - 1, mix(P.chardLeafLight, P.rain, 0.7));
    if (hit < 0.12) {
      b.blend(cx, cy - 2, P.rain, 0.9);
      b.blend(cx - 2, cy - 3, P.rain, 0.6);
      b.blend(cx + 2, cy - 3, P.rain, 0.6);
    }
  }

  drawPlant(b: PixelBuffer, t: number, pl: Plant, skip?: Leaf): void {
    // Shadowed crown at the base.
    paint(b, Mask.ellipse(pl.x, pl.y, 4 * pl.s, 1.6 * pl.s), scale(P.chardLeafDark, 0.8), { ink: false });
    for (const leaf of pl.leaves) if (leaf !== skip) this.drawLeaf(b, t, pl.x, pl.y, leaf);
  }

  drawBasket(b: PixelBuffer): void {
    const { x, y } = this.basket;
    const W2 = RAMPS.wicker;
    // Heap of picked chard.
    const heap: Array<[number, number, number, Color]> = [
      [-5, -10, -0.7, P.chardCrimson],
      [-1, -12, -0.2, P.chardSaffron],
      [3, -11, 0.4, P.chardMagenta],
      [6, -9, 0.9, P.chardIvory],
      [0, -9, 0.1, P.chardOrange],
    ];
    for (const [hx, hy, a, c] of heap) {
      paint(b, Mask.ellipse(x + hx + Math.sin(a) * 3, y + hy - 2, 2.5, 5, a), { lo: P.chardLeafDark, mid: P.chardLeaf, hi: P.chardLeafLight }, { ink: P.ink });
      b.line(x + hx, y + hy + 3, x + hx + Math.sin(a) * 5, y + hy - 3, c);
    }
    paint(b, Mask.poly([[x - 9, y - 8], [x + 9, y - 8], [x + 7, y], [x - 7, y]]), W2, { ink: P.ink });
    for (let i = -8; i <= 8; i += 2) b.line(x + i, y - 8, x + i * 0.8, y, W2.lo);
    for (let j = -6; j < 0; j += 3) b.line(x - 8, y + j, x + 8, y + j, W2.hi);
    b.line(x - 9, y - 8, x + 9, y - 8, W2.hi);
    // Handle.
    paint(b, Mask.stroke(curve(x - 8, y - 8, x, y - 22, x + 8, y - 8, 0.9, 0.9, 8)), W2.mid, { ink: P.ink });
  }
}
