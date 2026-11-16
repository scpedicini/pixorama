import { type FrozenLayer, PixelBuffer } from '../../engine/buffer';
import { type Color, mix } from '../../engine/color';
import { bayer, dmix } from '../../engine/dither';
import { Mask, paint } from '../../engine/mask';
import { clamp, smoothstep } from '../../engine/math';
import { fbm2, noise1, noise2, rand, Rng } from '../../engine/rng';
import { voronoi } from './cells';
import { ACACIA, GY, H, HORIZON, NEST, PUDDLE, SHADOW, SUN, W } from './layout';
import { P } from './palette';

/** Ground-plane mapping for the cracked clay (see `plainAt`). */
const KX = 2.7;
const KZ = 820;

/** Dune ridges: [crest x, height, half-width left, half-width right]. Lit on the sun (right) side. */
const FAR_DUNES: ReadonlyArray<readonly [number, number, number, number]> = [
  [40, 20, 70, 90],
  [150, 30, 80, 70],
  [255, 17, 60, 80],
  [345, 26, 70, 95],
  [470, 33, 90, 70],
  [560, 19, 60, 70],
  [650, 27, 70, 80],
];
const NEAR_DUNES: ReadonlyArray<readonly [number, number, number, number]> = [
  [-10, 9, 60, 80],
  [205, 7, 70, 60],
  [420, 11, 90, 100],
  [610, 8, 70, 70],
];

/** Height of the tallest dune over column x, and which side of its crest x is on (+1 sunward). */
function dunes(list: typeof FAR_DUNES, x: number): { h: number; side: number; k: number } {
  let best = 0;
  let side = 0;
  let k = 0;
  for (const [cx, hh, wl, wr] of list) {
    const w = x < cx ? wl : wr;
    const u = (x - cx) / w;
    if (Math.abs(u) >= 1) continue;
    const v = hh * (1 - u * u) ** 1.6;
    if (v > best) {
      best = v;
      side = x < cx ? -1 : 1;
      k = Math.abs(u);
    }
  }
  return { h: best, side, k };
}

/** Ground colours that sit under everything else (sky, dunes, clay, scrub). */
export class Backdrop {
  readonly buf = new PixelBuffer(W, H);
  /** The acacia and its nest, drawn after the heat shimmer. */
  readonly tree = new PixelBuffer(W, H);
  readonly treeLayer: FrozenLayer;
  /** Foreground tufts that sway; positions only, drawn by the scene. */
  readonly tufts: Array<{ x: number; y: number; n: number; len: number; seed: number }> = [];

  constructor() {
    this.paintSky();
    this.paintHills();
    this.paintPlain();
    this.paintScatter();
    this.paintTree();
    this.treeLayer = this.tree.freeze();
  }

  private paintSky(): void {
    const b = this.buf;
    const stops: Array<[number, Color]> = [
      [0, P.sky0],
      [0.28, P.sky1],
      [0.52, P.sky2],
      [0.74, P.sky3],
      [0.9, P.sky4],
      [1, P.sky5],
    ];
    for (let y = 0; y < HORIZON; y++) {
      const k = y / HORIZON;
      let s = 1;
      while (s < stops.length - 1 && k > stops[s][0]) s++;
      const [k0, c0] = stops[s - 1];
      const [k1, c1] = stops[s];
      for (let x = 0; x < W; x++) {
        let c = dmix(c0, c1, (k - k0) / (k1 - k0), x, y, 4);
        // A thin dust haze low in the sky.
        const n = fbm2(x / 70, y / 9, 5, W / 70, 3);
        c = dmix(c, P.sky5, clamp((n - 0.5) * 2) * smoothstep(HORIZON * 0.55, HORIZON, y) * 0.5, x, y, 3);
        b.data[y * W + x] = c;
      }
    }
    // The white sun, its glare in stepped rings, and one thin dark ring:
    // the Sabattier line of a solarised print.
    for (let y = 0; y < HORIZON; y++)
      for (let x = Math.max(0, SUN.x - 120); x < W; x++) {
        const d = Math.hypot(x + 0.5 - SUN.x, y + 0.5 - SUN.y);
        const i = y * W + x;
        if (d <= SUN.r) {
          b.data[i] = d > SUN.r - 1.2 ? P.sunHalo : P.sun;
          continue;
        }
        const g = Math.max(0, 1 - (d - SUN.r) / 110) ** 2.2;
        if (g > 0) b.data[i] = dmix(b.data[i], P.sunHalo, g * 0.95, x, y, 6);
        if (d > SUN.r + 4.2 && d < SUN.r + 5.4) b.data[i] = mix(b.data[i], P.sunRing, 0.35);
      }
  }

  private paintHills(): void {
    const b = this.buf;
    for (const [list, base, haze, lit, mid, shade] of [
      [FAR_DUNES, HORIZON - 4, 0.42, P.hillFarLit, P.hillFar, P.hillShade],
      [NEAR_DUNES, HORIZON + 1, 0.18, P.hillNearLit, P.hillNear, P.hillShade],
    ] as const)
      for (let x = 0; x < W; x++) {
        const d = dunes(list, x + 0.5 + noise1(x / 5, 14) * 0.6);
        if (d.h < 0.5) continue;
        const top = Math.round(base - d.h);
        for (let y = top; y <= base; y++) {
          const down = (y - top) / Math.max(1, d.h);
          // Sunward faces lit, the lee side in violet shade, crest catching a line of light.
          let c = d.side > 0 ? dmix(lit, mid, d.k * 0.8, x, y, 3) : dmix(shade, mid, d.k * 0.9, x, y, 3);
          if (y === top && d.side > 0) c = mix(c, P.sun, 0.25);
          c = dmix(c, P.plainFar, down * 0.55, x, y, 4);
          b.set(x, y, dmix(c, P.sky4, haze, x, y, 4));
        }
      }
    // Far acacias standing on the horizon line.
    for (const [tx, s] of [
      [214, 1],
      [232, 0.7],
      [468, 0.9],
      [503, 1.2],
      [596, 0.8],
    ] as const) {
      const ty = HORIZON - 1;
      const top = ty - Math.round(7 * s);
      b.line(tx, ty, tx, top + 1, P.farTree);
      const hw = Math.round(5 * s);
      for (let x = tx - hw; x <= tx + hw; x++) {
        b.set(x, top, P.farTree);
        if (Math.abs(x - tx) < hw - 1) b.set(x, top - 1, mix(P.farTree, P.hillFar, 0.3));
      }
    }
  }

  /** Ochre clay that cracks into plates, finer and hazier with distance. */
  private paintPlain(): void {
    const b = this.buf;
    const sun = [0.72, -0.69];
    for (let y = HORIZON; y < H; y++) {
      const dy = y + 0.5 - HORIZON;
      const sx = dy / KX; // px per ground unit across
      const sz = (dy * dy) / KZ; // px per ground unit in depth
      const near = smoothstep(HORIZON, 300, y);
      const crackW = 0.55 + 1.3 * smoothstep(270, 360, y);
      const show = smoothstep(2.2, 7, sz);
      for (let x = 0; x < W; x++) {
        let c = dmix(P.plainFar, P.clay, near, x, y, 6);
        // Wind-laid dust: a long low texture.
        const dust = noise2(x / 26, y / (2 + sz * 0.5), 21);
        c = dmix(c, P.clayLit, clamp((dust - 0.55) * 2.4) * 0.6, x, y, 3);
        const grit = rand(x, y, 3);
        if (grit > 0.985) c = mix(c, P.clayHi, 0.5);
        else if (grit < 0.012) c = mix(c, P.clayLo, 0.6);
        if (show > 0) {
          const gx = (x + 0.5 - W / 2) / dy * KX;
          const gz = KZ / dy;
          const cell = voronoi(gx, gz, 77, 0.8);
          // Edge direction on screen.
          let ex = cell.ex * sx;
          let ey = -cell.ey * sz;
          const el = Math.hypot(ex, ey) || 1;
          ex /= el;
          ey /= el;
          const px = cell.e * el; // distance to the edge in screen pixels
          const v = rand(cell.id, 5);
          // Each plate its own shade of dried mud.
          if (v > 0.72) c = dmix(c, P.clayLit, 0.45 * show, x, y, 3);
          else if (v < 0.22) c = dmix(c, P.clayLo, 0.35 * show, x, y, 3);
          const toSun = ex * sun[0] + ey * sun[1];
          if (px < crackW) {
            const deep = px < crackW * 0.5 && crackW > 1.2;
            c = dmix(c, deep ? P.crackLo : toSun < 0 ? P.crack : mix(P.crack, P.clayLo, 0.5), show, x, y, 3);
          } else if (px < crackW + 1.1) {
            // The curled lip of each plate: lit where it faces the sun.
            if (toSun > 0.25) c = dmix(c, P.clayHi, 0.75 * show, x, y, 3);
            else if (toSun < -0.25) c = dmix(c, P.clayLo, 0.6 * show, x, y, 3);
          }
        }
        b.data[y * W + x] = c;
      }
    }
  }

  /** Dry scrub, grass and stones, with their shadows. */
  private paintScatter(): void {
    const b = this.buf;
    const rng = new Rng(404);
    const clear = (x: number, y: number) => {
      const dx = (x - PUDDLE.x) / (PUDDLE.rx * 1.7);
      const dy = (y - PUDDLE.y) / (PUDDLE.ry * 2.4);
      if (dx * dx + dy * dy < 1) return false;
      // Keep the giraffe's hooves on bare clay.
      if (x > 370 && x < 490 && y > GY - 8 && y < GY + 6) return false;
      // ...and nothing poking up behind its back.
      if (x > 380 && x < 500 && y < 236) return false;
      return true;
    };
    const items: Array<{ x: number; y: number; kind: number; s: number }> = [];
    for (let i = 0; i < 120; i++) {
      // More things near the horizon (more ground per pixel there).
      const y = HORIZON + 3 + Math.floor((H - HORIZON - 3) * rng.next() ** 1.6);
      const x = rng.range(-10, W + 10);
      if (!clear(x, y)) continue;
      const r = rng.next();
      items.push({ x, y, kind: r < 0.62 ? 0 : r < 0.8 ? 1 : 2, s: (y - HORIZON) / 120 });
    }
    items.sort((a, c) => a.y - c.y);
    for (const it of items) {
      const sc = Math.max(0.15, it.s);
      if (it.kind === 0) this.tuft(b, it.x, it.y, sc, rand(it.x | 0, it.y));
      else if (it.kind === 1) this.shrub(b, it.x, it.y, sc, rand(it.y, it.x | 0));
      else this.stone(b, it.x, it.y, sc);
    }
    // Foreground clumps that sway, along the bottom edge.
    for (const [x, y, n, len] of [
      [14, 360, 13, 30],
      [34, 362, 9, 22],
      [76, 363, 8, 18],
      [196, 362, 9, 16],
      [430, 363, 6, 12],
      [538, 362, 10, 22],
      [606, 360, 14, 32],
      [628, 363, 9, 24],
    ] as const)
      this.tufts.push({ x, y, n, len, seed: x });
  }

  private tuft(b: PixelBuffer, x: number, y: number, sc: number, seed: number): void {
    const n = 3 + Math.floor(seed * 4);
    const len = 2 + 9 * sc;
    // Shadow first.
    for (let i = 0; i < len * 1.2; i++) b.set(Math.round(x - 1 - i * 0.9), Math.round(y + i * 0.25), mix(b.get(Math.round(x - 1 - i * 0.9), Math.round(y + i * 0.25)), P.shadow, 0.35));
    for (let i = 0; i < n; i++) {
      const a = -Math.PI / 2 + (i / Math.max(1, n - 1) - 0.5) * 1.3 + (rand(i, seed * 999) - 0.5) * 0.3;
      const l = len * (0.6 + 0.4 * rand(i, seed * 77));
      const c = i % 3 === 0 ? P.grass1 : i % 3 === 1 ? P.grass2 : P.grass3;
      b.line(x, y, x + Math.cos(a) * l, y + Math.sin(a) * l, c);
    }
  }

  private shrub(b: PixelBuffer, x: number, y: number, sc: number, seed: number): void {
    const rx = 3 + 9 * sc;
    const ry = rx * 0.55;
    // Shadow, cast left and toward us.
    paint(b, Mask.ellipse(x - rx * 0.5, y + 1, rx * 1.05, ry * 0.45), mix(P.clayLo, P.shadow, 0.35), { ink: false });
    const m = Mask.fromFn(x - rx, y - ry * 2, x + rx, y, (px, py) => {
      const dx = (px - x) / rx;
      const dy = (py - (y - ry)) / ry;
      const q = dx * dx + dy * dy;
      return q < 1 && noise2(px / 1.6, py / 1.6, (seed * 1000) | 0) > 0.28 + q * 0.3;
    });
    m.forEach((px, py) => {
      const dy = (py - (y - ry * 2)) / (ry * 2);
      const dx = (px - x) / rx;
      const lit = dx - dy * 0.8;
      const c = lit > 0.2 ? P.shrub2 : lit > -0.5 ? P.shrub1 : P.shrub0;
      b.set(px, py, c);
    });
    // A few bare thorny twigs poking out.
    const twigs = 2 + Math.floor(seed * 3);
    for (let i = 0; i < twigs; i++) {
      const a = -Math.PI * (0.15 + 0.7 * rand(i, seed * 31));
      b.line(x, y - ry, x + Math.cos(a) * rx * 1.25, y - ry + Math.sin(a) * ry * 2, P.shrub0);
    }
  }

  private stone(b: PixelBuffer, x: number, y: number, sc: number): void {
    const rx = 1 + 3.5 * sc;
    const ry = rx * 0.6;
    paint(b, Mask.ellipse(x - rx * 0.6, y + 0.5, rx, ry * 0.5), mix(P.clayLo, P.shadow, 0.3), { ink: false });
    paint(b, Mask.ellipse(x, y - ry * 0.6, rx, ry), { lo: P.stone0, mid: P.stone1, hi: P.stone2 }, { light: [1, -1], shadow: 1, ink: false });
  }

  /** An umbrella thorn with a sociable weavers' haystack nest in it. */
  private paintTree(): void {
    const t = this.tree;
    const { x: ax, y: ay } = ACACIA;
    const bark = { lo: P.bark0, mid: P.bark1, hi: P.bark2 };
    // Its shadow: a flat pool cast left and toward us.
    const sh = Mask.fromFn(ax - 120, ay - 2, ax + 60, ay + 16, (px, py) => {
      const dx = (px - (ax - 22)) / 70;
      const dy = (py - (ay + 6)) / 6.5;
      return dx * dx + dy * dy < 1 && noise2(px / 4, py / 2, 9) > 0.3;
    });
    sh.forEach((px, py) => t.set(px, py, mix(this.buf.get(px, py), P.shadow, 0.38)));
    const trunkSh = SHADOW.dx;
    for (let h = 0; h < 50; h++) t.set(Math.round(ax + trunkSh * h * 0.6), Math.round(ay + h * 0.12), mix(this.buf.get(ax, ay), P.shadow, 0.45));

    // Trunk and limbs.
    const limbs: Array<[number, number, number, number, number, number]> = [
      [ax, ay, ax + 2, ay - 26, 3.6, 2.6],
      [ax + 2, ay - 26, ax - 30, ay - 52, 2.4, 1.2],
      [ax + 2, ay - 26, ax + 6, ay - 56, 2.2, 1.2],
      [ax + 2, ay - 26, ax + 38, ay - 50, 2.4, 1.2],
      [ax + 30, ay - 46, ax + 60, ay - 52, 1.2, 0.7],
      [ax - 24, ay - 48, ax - 52, ay - 50, 1.2, 0.7],
    ];
    for (const [x0, y0, x1, y1, r0, r1] of limbs) paint(t, Mask.capsule(x0, y0, x1, y1, r0, r1), bark, { light: [1, -1], shadow: 1, ink: P.bark0 });
    t.set(ax - 4, ay, P.bark0);
    t.set(ax + 5, ay, P.bark0);

    // The flat crown: layered, clumpy, lit along its top.
    const cx = ax + 4;
    const cy = ay - 58;
    const crown = Mask.fromFn(cx - 80, cy - 16, cx + 80, cy + 12, (px, py) => {
      const u = (px - cx) / 74;
      const top = -7 - 6 * Math.cos(u * 1.4) + 3 * (noise1(px / 9, 3) - 0.5) * 2;
      const bot = 6 + 2 * Math.cos(u * 2.2) + 3 * (noise1(px / 7, 4) - 0.5) * 2;
      if (Math.abs(u) > 1) return false;
      const v = py - cy;
      const edge = Math.min(v - top, bot - v, (1 - Math.abs(u)) * 30);
      return edge > 0 && (edge > 2.5 || noise2(px / 2.2, py / 2.2, 8) > 0.4);
    });
    crown.forEach((px, py) => {
      const v = py - cy;
      const n = noise2(px / 3.2, py / 2.1, 6);
      // Leaf clumps: a lit crown on each clump, dark undersides.
      const clump = noise2(px / 6, py / 3, 7);
      let k = 0.62 - (v + 8) / 18 + (clump - 0.5) * 0.9 + (n - 0.5) * 0.45 + (px - cx) / 300;
      if (!crown.has(px, py - 1)) k += 0.45;
      if (!crown.has(px, py + 1)) k -= 0.3;
      const tones = [P.leaf0, P.leaf1, P.leaf2, P.leaf3];
      const q = clamp(k) * (tones.length - 1) + (bayer(px, py) - 0.5) * 0.6;
      t.set(px, py, tones[Math.max(0, Math.min(tones.length - 1, Math.round(q)))]);
    });
    // Sky peeking through the canopy.
    const rng = new Rng(17);
    for (let i = 0; i < 26; i++) {
      const px = Math.round(cx + rng.range(-62, 62));
      const py = Math.round(cy + rng.range(-6, 5));
      if (!crown.has(px, py) || !crown.has(px + 1, py)) continue;
      t.set(px, py, mix(this.buf.get(px, py), P.leaf1, 0.2));
      if (rng.next() < 0.5) t.set(px + 1, py, mix(this.buf.get(px + 1, py), P.leaf1, 0.25));
    }

    // The weavers' nest, hung under the crown: a straw assemblage.
    const { x: nx, y: ny } = NEST;
    const nest = Mask.fromFn(nx - 20, ny - 9, nx + 20, ny + 9, (px, py) => {
      const dx = (px - nx) / 18;
      const dy = (py - ny) / (py < ny ? 6 : 7.5);
      return dx * dx + dy * dy < 1 + (noise2(px / 1.5, py / 1.5, 31) - 0.5) * 0.5;
    });
    const straw = [P.grass0, P.grass1, P.grass2, P.grass3];
    nest.forEach((px, py) => {
      const dy = (py - ny) / 7;
      const s = noise2(px / 1.2 + py * 0.9, py / 3.5, 33);
      const k = 0.65 - dy * 0.55 + (s - 0.5) * 0.9 + (px - nx) / 60;
      const q = clamp(k) * 3 + (bayer(px, py) - 0.5) * 0.5;
      t.set(px, py, straw[Math.max(0, Math.min(3, Math.round(q)))]);
    });
    outlineMask(t, nest, P.grass0);
    // Straws poking out, and the dark entrance holes underneath.
    for (let i = 0; i < 18; i++) {
      const a = rng.range(0, Math.PI * 2);
      const r0x = Math.cos(a) * 17;
      const r0y = Math.sin(a) * 6.5;
      const len = rng.range(2, 4);
      t.line(nx + r0x, ny + r0y, nx + r0x + Math.cos(a + rng.range(-0.5, 0.5)) * len, ny + r0y + Math.sin(a) * len * 0.6, rng.next() < 0.5 ? P.grass2 : P.grass1);
    }
    for (const hx of [-11, -4, 3, 10]) {
      const hy = ny + 6 + (Math.abs(hx) < 5 ? 1 : 0);
      t.set(nx + hx, hy, P.bark0);
      t.set(nx + hx + 1, hy, P.bark0);
      t.set(nx + hx, hy - 1, P.grass0);
      t.set(nx + hx + 1, hy - 1, P.grass0);
    }
  }
}

/** Darken the outside ring of a painted mask into a thin outline. */
function outlineMask(b: PixelBuffer, m: Mask, c: Color): void {
  const marks: Array<[number, number]> = [];
  m.forEach((x, y) => {
    for (const [dx, dy] of [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ])
      if (!m.has(x + dx, y + dy)) marks.push([x + dx, y + dy]);
  });
  for (const [x, y] of marks) b.set(x, y, c);
}
