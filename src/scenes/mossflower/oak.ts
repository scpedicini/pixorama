import { PixelBuffer } from '../../engine/buffer';
import { type Color, hex, mix, ramp, scale } from '../../engine/color';
import { bayer, dmix } from '../../engine/dither';
import { curve, Mask, paint } from '../../engine/mask';
import { fbm2, noise2, Rng } from '../../engine/rng';
import { branchAt, CHIMNEY, DOOR, H, OWL_HOLLOW, W } from './layout';
import { P, RAMPS } from './palette';

/** A twig with leaves hanging from the branch, animated by the scene. */
export interface Sprig {
  x: number;
  y: number;
  len: number;
  seed: number;
}

/**
 * The great oak: trunk, roots, the long branch and a canopy painted as
 * hundreds of small overlapping discs — part impressionist dab, part
 * Hashimoto kite-cloud.
 */
export class Oak {
  readonly buf = new PixelBuffer(W, H);
  /** Canopy discs are kept separately so they can be drawn over the kites. */
  readonly canopy = new PixelBuffer(W, H);
  readonly sprigs: Sprig[] = [];
  readonly window = { x: 70, y: 212, r: 7 };
  private trunkMask!: Mask;

  constructor() {
    this.paintTrunk();
    this.paintBranches();
    this.paintBarkTexture();
    this.paintFeatures();
    this.groundTheRoots();
    this.paintCanopy();
  }

  private trunkRight(y: number): number {
    const keys: Array<[number, number]> = [
      [-10, 142],
      [40, 136],
      [100, 150],
      [130, 160],
      [160, 154],
      [200, 158],
      [235, 166],
      [258, 180],
      [272, 204],
      [284, 236],
    ];
    for (let i = 1; i < keys.length; i++) {
      if (y <= keys[i][0]) {
        const [y0, x0] = keys[i - 1];
        const [y1, x1] = keys[i];
        const k = (y - y0) / (y1 - y0);
        const s = k * k * (3 - 2 * k);
        return x0 + (x1 - x0) * s;
      }
    }
    return keys[keys.length - 1][1];
  }

  private paintTrunk(): void {
    let m = Mask.fromFn(-2, -10, 250, 292, (px, py) => px < this.trunkRight(py) + Math.sin(py * 0.21) * 1.2 && py < 286);
    // Roots spreading into the ground.
    const roots = [
      curve(168, 250, 204, 266, 252, 290, 13, 2),
      curve(126, 262, 150, 280, 178, 302, 8, 1.5),
      curve(60, 262, 40, 286, 4, 304, 15, 5),
      curve(92, 268, 86, 290, 66, 318, 9, 1.5),
      curve(20, 270, 10, 300, -6, 330, 12, 6),
    ];
    for (const r of roots) m = m.union(Mask.stroke(r));
    this.trunkMask = m;
    paint(this.buf, m, P.bark, { ink: false });
  }

  private paintBranches(): void {
    const b = this.buf;
    const pts: Array<readonly [number, number, number]> = [];
    for (let i = 0; i <= 40; i++) {
      const p = branchAt(i / 40);
      pts.push([p.x, p.y, p.r]);
    }
    let m = Mask.stroke(pts);
    // Sub-branches climbing into the crown, and a knuckle where the big limb joins.
    const subs = [
      curve(250, 80, 248, 40, 266, -12, 8, 3),
      curve(397, 63, 420, 36, 452, 10, 4.5, 1.5),
      curve(300, 64, 320, 40, 334, 14, 5, 2),
      curve(460, 74, 478, 64, 492, 50, 2.5, 1),
      curve(120, 60, 150, 30, 190, -10, 22, 10),
      curve(60, 60, 40, 30, 20, -10, 26, 14),
    ];
    for (const s of subs) m = m.union(Mask.stroke(s));
    this.trunkMask = this.trunkMask.union(m);
    paint(b, m, P.bark, { ink: false });

    // Hanging leaf sprigs off the branch, animated later.
    const rng = new Rng(3);
    for (const s of [0.58, 0.66, 0.79, 0.86, 0.93, 0.98]) {
      const p = branchAt(s);
      this.sprigs.push({ x: p.x, y: p.y + p.r * 0.6, len: rng.int(10, 22), seed: Math.round(s * 100) });
    }
  }

  /** Bark: vertical furrows on the trunk, lengthwise grain on the branch, moss on the upper faces. */
  private paintBarkTexture(): void {
    const b = this.buf;
    const m = this.trunkMask;
    m.forEach((x, y) => {
      const onBranch = y < 120 && x > 165;
      const f = onBranch ? noise2(x * 0.06, y * 0.42, 31) : noise2(x * 0.32, y * 0.045, 31);
      const f2 = fbm2(x / 14, y / 22, 44, 1 << 16);
      let c: Color = P.bark;
      if (f < 0.22) c = P.barkDeep;
      else if (f < 0.36) c = P.barkDark;
      else if (f > 0.8) c = P.barkLight;
      // Edge lighting: shadow on the lower/right faces, a cool rim from the bright fog behind.
      const right = !m.has(x + 1, y);
      const right2 = !m.has(x + 3, y) || !m.has(x + 6, y + 3);
      const top = !m.has(x, y - 2);
      const bottom = !m.has(x, y + 3);
      if (bottom) c = mix(c, P.barkDeep, 0.6);
      if (right2) c = mix(c, P.barkDeep, 0.35);
      if (right) c = mix(c, P.fogDeep, 0.45);
      // Large-scale tonal variation: the trunk is lit from upper left.
      const lit = Math.max(0, 1 - x / 170) * 0.35 + (f2 - 0.5) * 0.5;
      c = dmix(c, P.barkLight, Math.max(0, lit), x, y, 3);
      // Moss on tops and in damp patches.
      const mossy = (top && f2 > 0.3) || (f2 > 0.62 && fbm2(x / 5, y / 5, 8, 1 << 16) > 0.5);
      if (mossy) c = dmix(c, (x + y) & 1 ? P.barkMoss : P.moss, 0.85, x, y, 2);
      if (top && !m.has(x, y - 1)) c = mix(c, P.leafPale, 0.35);
      b.set(x, y, c);
    });
    // Ink the silhouette lightly where it meets the sky.
    m.forEach((x, y) => {
      if (!m.has(x + 1, y) || !m.has(x, y - 1) || !m.has(x, y + 1)) b.set(x, y, mix(b.get(x, y), P.inkCool, 0.45));
    });
  }

  private paintFeatures(): void {
    const b = this.buf;
    const wood = RAMPS.wood;

    // Door recess (the door itself is drawn per frame so it can open).
    const { x0, x1, top, bottom } = DOOR;
    const cx = (x0 + x1) / 2;
    const rr = (x1 - x0) / 2;
    const arch = (pad: number) =>
      Mask.fromFn(x0 - pad - 1, top - pad - 1, x1 + pad + 1, bottom, (px, py) => {
        if (py > bottom) return false;
        if (py >= top + rr) return px >= x0 - pad && px <= x1 + pad;
        const dx = px - cx;
        const dy = py - (top + rr);
        return dx * dx + dy * dy <= (rr + pad) * (rr + pad);
      });
    const frame = arch(3);
    paint(b, frame, ramp('#6e5a44'), { ink: false, light: [-1, -1] });
    frame.forEach((x, y) => {
      if ((Math.atan2(y - (top + rr), x - cx) * 6) % 1 < 0.15 && y < top + rr) b.set(x, y, P.barkDeep);
    });
    paint(b, arch(0), mix(P.barkDeep, P.inkCool, 0.4), { ink: false });
    // Doorstep.
    paint(b, Mask.ellipse(cx, bottom + 2, rr + 8, 3), ramp('#8d8c82'), { ink: P.ink, light: [-1, -1] });

    // Round window with a warm glow behind wavy glass.
    const { x: wx, y: wy, r } = this.window;
    paint(b, Mask.ellipse(wx, wy, r + 2, r + 2), wood, { ink: false });
    Mask.ellipse(wx, wy, r, r).forEach((x, y) => {
      const k = Math.hypot(x - wx, y - wy) / r;
      b.set(x, y, dmix(P.flame, P.warmDeep, k * 0.9, x, y, 3));
    });
    b.line(wx - r, wy, wx + r, wy, wood.lo);
    b.line(wx, wy - r, wx, wy + r, wood.lo);
    // A flower box under the window — chard seedlings, of course.
    paint(b, Mask.rect(wx - 8, wy + r + 3, 17, 3), wood, { ink: P.ink });
    for (let i = 0; i < 5; i++) {
      const sx = wx - 6 + i * 3;
      b.set(sx, wy + r + 2, [P.chardCrimson, P.chardSaffron, P.chardMagenta][i % 3]);
      b.set(sx, wy + r + 1, P.chardLeafLight);
      b.set(sx + 1, wy + r + 1, P.chardLeaf);
    }

    // Owl hollow.
    const { x: ox, y: oy } = OWL_HOLLOW;
    paint(b, Mask.ellipse(ox, oy, 10, 13), ramp('#6f6352'), { ink: false });
    paint(b, Mask.ellipse(ox, oy + 1, 8, 11), mix(P.barkDeep, P.inkCool, 0.6), { ink: false });

    // Stove-pipe chimney poking out of the trunk.
    const { x: chx, y: chy } = CHIMNEY;
    const iron = RAMPS.iron;
    paint(b, Mask.rect(chx - 24, chy + 8, 24, 4), iron, { ink: P.ink });
    paint(b, Mask.rect(chx - 2, chy, 4, 12), iron, { ink: P.ink });
    paint(b, Mask.poly([[chx - 4, chy + 1], [chx, chy - 3], [chx + 4, chy + 1]]), iron, { ink: P.ink });

    // Hanging inn sign: "The Chard & Kettle".
    const sx = 146;
    const sy = 210;
    b.line(sx, sy - 6, sx + 18, sy - 6, wood.lo);
    b.line(sx + 3, sy - 6, sx + 3, sy - 2, P.lampIron);
    b.line(sx + 15, sy - 6, sx + 15, sy - 2, P.lampIron);
    paint(b, Mask.rect(sx, sy - 2, 19, 10), wood, { ink: P.ink });
    // Chard leaf painted on the sign.
    paint(b, Mask.ellipse(sx + 10, sy + 2, 5, 2.5, -0.3), P.chardLeafLight, { ink: false });
    b.line(sx + 5, sy + 5, sx + 14, sy + 1, P.chardCrimson);
  }

  /** Where bark meets earth: darken the foot of every column and let grass grow up over it. */
  private groundTheRoots(): void {
    const b = this.buf;
    const rng = new Rng(29);
    for (let x = 0; x < W; x++) {
      let bottom = -1;
      for (let y = H - 1; y >= 200; y--)
        if (b.get(x, y)) {
          bottom = y;
          break;
        }
      if (bottom < 0) continue;
      for (let j = 0; j < 7; j++) {
        const c = b.get(x, bottom - j);
        if (c) b.set(x, bottom - j, dmix(c, P.inkCool, (1 - j / 7) * 0.5, x, bottom - j, 3));
      }
      // Grass tufts overlapping the base (the trunk grows *out of* the meadow).
      if (rng.next() < 0.7) {
        const h = rng.int(2, 7);
        const col = rng.pick([P.grass, P.grassLight, P.moss, P.grassDark]);
        const lean = rng.next() < 0.5 ? -1 : 1;
        for (let j = 0; j < h; j++) b.set(x + (j > h * 0.6 ? lean : 0), bottom + 2 - j, mix(col, P.fogCool, 0.12));
      }
    }
  }

  private paintCanopy(): void {
    const c = this.canopy;
    const rng = new Rng(17);
    // Crown outline: y of the lower edge of the leaf mass at x.
    const bottom = (x: number) => {
      if (x < 0) return 80;
      const keys: Array<[number, number]> = [
        [0, 84],
        [50, 92],
        [100, 70],
        [160, 56],
        [220, 50],
        [280, 36],
        [330, 26],
        [380, 14],
        [420, 4],
        [440, -4],
      ];
      for (let i = 1; i < keys.length; i++)
        if (x <= keys[i][0]) {
          const k = (x - keys[i - 1][0]) / (keys[i][0] - keys[i - 1][0]);
          return keys[i - 1][1] + (keys[i][1] - keys[i - 1][1]) * k;
        }
      return -20;
    };
    const dabs: Array<{ x: number; y: number; r: number; depth: number }> = [];
    for (let i = 0; i < 1400; i++) {
      const x = rng.range(-8, 440);
      const yb = bottom(x);
      const y = rng.range(-12, yb + 4);
      if (y > yb + 4) continue;
      dabs.push({ x, y, r: rng.range(2.4, 5.2), depth: rng.next() });
    }
    // Clusters at the sub-branch tips and along the outer branch.
    const clusters: Array<[number, number, number, number]> = [
      [452, 8, 16, 60],
      [478, 30, 12, 45],
      [492, 52, 11, 40],
      [506, 78, 8, 26],
      [336, 14, 14, 50],
      [410, 40, 9, 26],
    ];
    for (const [cx, cy, rad, n] of clusters)
      for (let i = 0; i < n; i++) {
        const a = rng.range(0, Math.PI * 2);
        const d = Math.sqrt(rng.next()) * rad;
        dabs.push({ x: cx + Math.cos(a) * d * 1.3, y: cy + Math.sin(a) * d * 0.8, r: rng.range(2, 4.2), depth: rng.next() });
      }
    // Paint far-to-near so nearer discs overlap; lower discs are darker (shade inside the crown).
    dabs.sort((a, b) => a.depth - b.depth);
    for (const d of dabs) {
      const under = Math.max(0, Math.min(1, (d.y - (bottom(d.x) - 30)) / 34));
      const tone = d.depth * 0.7 + (1 - under) * 0.5 + (rng.next() - 0.5) * 0.3;
      const base = tone > 0.95 ? P.leafPale : tone > 0.7 ? P.leafLight : tone > 0.4 ? P.leaf : tone > 0.2 ? P.leafDark : P.leafDeep;
      const col = mix(base, P.fogCool, (1 - d.depth) * 0.25);
      const m = Mask.ellipse(d.x, d.y, d.r * 1.15, d.r * 0.85, rng.range(-0.5, 0.5));
      m.forEach((x, y) => {
        let k = col;
        if (!m.has(x + 1, y + 1)) k = scale(col, 0.72);
        else if (!m.has(x - 1, y - 1)) k = mix(col, P.leafPale, 0.4);
        c.set(x, y, k);
      });
    }
    // Occasional fog-glints on top edges.
    for (let y = 0; y < H; y++)
      for (let x = 0; x < W; x++) {
        const v = c.get(x, y);
        if (v && !c.get(x, y - 1) && bayer(x, y) < 0.3) c.set(x, y, mix(v, P.fog, 0.5));
      }
    void hex;
  }
}
