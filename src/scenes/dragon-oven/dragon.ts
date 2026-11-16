import { PixelBuffer } from '../../engine/buffer';
import { add, type Color, mix, TRANSPARENT } from '../../engine/color';
import { bayer } from '../../engine/dither';
import { curve, Mask, outline, type StrokePt } from '../../engine/mask';
import { clamp } from '../../engine/math';
import { Rng } from '../../engine/rng';
import { BELLY, DRAGON_FLOOR, H, LIP, W } from './layout';
import { LIP_TONES, MEMBRANE, P, PLATE, SCALE } from './palette';
import { forNormals, lambert, type Normal, norm3, scaleAt, tone, type Vec3 } from './shade';

/** Cool twilight key from above and slightly behind the dragon (the orb). */
type Pt2 = readonly [number, number];

export const KEY: Vec3 = norm3([0.15, -0.85, 0.5]);

/** Where the hearth's light comes from: the belly opening, a little proud of the surface. */
const HEARTH_Z = 26;

/**
 * Hearth light on a surface (0..1+) given its normal: Lambert toward the
 * opening times an inverse-square-ish falloff.
 */
export function hearthOn(n: Normal, h = 0, reach = 120): number {
  const lx = BELLY.x - n.x;
  const ly = BELLY.y - n.y;
  const lz = HEARTH_Z - h;
  const dist = Math.hypot(lx, ly, lz) || 1;
  const lam = Math.max(0, (n.nx * lx + n.ny * ly + n.nz * lz) / dist);
  return lam / (1 + (dist / reach) ** 2);
}

/** Normalised radius of (x, y) in the belly ellipse: < 1 is inside the opening. */
export function bellyR(x: number, y: number): number {
  const u = (x + 0.5 - BELLY.x) / BELLY.rx;
  const v = (y + 0.5 - BELLY.y) / BELLY.ry;
  return Math.sqrt(u * u + v * v) / bellyWobble(Math.atan2(v, u));
}

/** The opening isn't a porthole: its edge wanders like a cave mouth. */
export function bellyWobble(th: number): number {
  return 1 + 0.05 * Math.sin(3 * th + 1) + 0.035 * Math.sin(7 * th + 2) + 0.02 * Math.sin(12 * th);
}

export interface Surface {
  ramp: readonly Color[];
  /** Distance (px) over which the edge rolls round to face us. */
  depth: number;
  /** [scale width, row height] or null for smooth skin. */
  scales?: readonly [number, number] | null;
  ambient?: number;
  /** Multiplier on the hearth light this surface receives. */
  warmth?: number;
  /** Lavender rim where the surface turns away under the sky. */
  rim?: number;
  /** Pick the tone ramp per pixel (e.g. plates on the underside). */
  rampAt?: (x: number, y: number, n: Normal) => readonly Color[];
  /** Override the scale texture per pixel (ventral plates). */
  pattern?: (x: number, y: number, n: Normal) => number;
}

/**
 * A layer that holds a static, lit painting plus a per-pixel "how much hearth
 * light lands here" map, so the warm light can be re-applied each frame at
 * whatever strength the dragon's breathing gives it.
 */
export class LitLayer {
  readonly buf: PixelBuffer;
  readonly glow: Float32Array;
  /** The layer covers [ox, ox + w) × [oy, oy + h) of the frame; masks are in frame coordinates. */
  constructor(
    readonly w: number,
    readonly h: number,
    readonly ox = 0,
    readonly oy = 0,
  ) {
    this.buf = new PixelBuffer(w, h);
    this.glow = new Float32Array(w * h);
  }

  private index(x: number, y: number): number {
    const lx = x - this.ox;
    const ly = y - this.oy;
    return lx < 0 || ly < 0 || lx >= this.w || ly >= this.h ? -1 : ly * this.w + lx;
  }

  /** Volume-shade a mask into the layer. */
  shade(m: Mask, s: Surface): void {
    const amb = s.ambient ?? 0.22;
    const warmth = s.warmth ?? 1;
    const rimK = s.rim ?? 0.35;
    forNormals(m, s.depth, (n) => {
      const { x, y } = n;
      const i = this.index(x, y);
      if (i < 0) return;
      let v = amb + (1 - amb) * lambert(n, KEY) * 0.62;
      const pat = s.pattern ? s.pattern(x, y, n) : s.scales ? scaleAt(x, y, s.scales[0], s.scales[1]) : 0;
      // Scales crest in the light and melt together in shadow.
      v += pat * (0.06 + 0.22 * v);
      let c = tone(s.rampAt ? s.rampAt(x, y, n) : s.ramp, v, x, y);
      // Sky rim on the upper silhouette.
      if (n.d < 2.2 && n.ny < -0.35 && rimK > 0) c = mix(c, P.sky3, rimK * (2.2 - n.d) * 0.5);
      this.buf.data[i] = c;
      this.glow[i] = hearthOn(n) * warmth * (pat < 0 ? 0.7 : 1);
    });
  }

  /** Flat-paint a mask (no normals), optionally with its own hearth light. */
  flat(m: Mask, c: Color | ((x: number, y: number) => Color), glow = 0): void {
    m.forEach((x, y) => {
      const i = this.index(x, y);
      if (i < 0) return;
      this.buf.data[i] = typeof c === 'number' ? c : c(x, y);
      this.glow[i] = glow;
    });
  }

  /** Is this frame pixel already painted? */
  has(x: number, y: number): boolean {
    const i = this.index(x, y);
    return i >= 0 && this.buf.data[i] !== TRANSPARENT;
  }

  /** Darken the edge of `m` wherever it lies over something already painted (a crease). */
  crease(m: Mask, k = 0.55): void {
    const marks: number[] = [];
    m.forEach((x, y) => {
      if (!m.isEdge(x, y)) return;
      const i = this.index(x, y);
      if (i >= 0) marks.push(i);
    });
    for (const i of marks) this.buf.data[i] = mix(this.buf.data[i], P.ink, k);
  }
}

/** Is a pixel centre inside the dragon's torso? */
export function inTorso(x: number, y: number): boolean {
  if (y > DRAGON_FLOOR) return false;
  return inEllipse(x, y, 430, 244, 142, 82) || inEllipse(x, y, 336, 226, 66, 76) || inEllipse(x, y, 380, 200, 70, 46);
}

/** Ellipse test at pixel centres. */
function inEllipse(x: number, y: number, cx: number, cy: number, rx: number, ry: number): boolean {
  const u = (x - cx) / rx;
  const v = (y - cy) / ry;
  return u * u + v * v <= 1;
}

/**
 * The static dragon: wing, body, haunch, foreleg and tail. Painted once
 * into a full-frame lit layer. The belly opening is left to the Hearth, the
 * neck and head to the Head, and the tail tip is animated separately.
 */
export class DragonBody {
  readonly layer = new LitLayer(W, H);
  /** Where the animated tail tip attaches. */
  readonly tailEnd = { x: 548, y: 352, r: 8 };

  constructor() {
    this.paintWing();
    const torso = this.torsoMask();
    this.paintSpikes(torso);
    this.paintTorso(torso);
    this.paintHaunch();
    this.paintPlates();
    this.paintForeleg();
    this.paintTail();
    outline(this.layer.buf, P.ink, 0.86);
    // The outline ring is new pixels: give them the light of their neighbours.
    this.fillOutlineGlow();
  }

  private fillOutlineGlow(): void {
    const { buf, glow, w } = this.layer;
    for (let i = 0; i < glow.length; i++) {
      if (buf.data[i] === TRANSPARENT || glow[i] > 0) continue;
      const g = Math.max(glow[i - 1] ?? 0, glow[i + 1] ?? 0, glow[i - w] ?? 0, glow[i + w] ?? 0);
      glow[i] = g * 0.6;
    }
  }

  private torsoMask(): Mask {
    return Mask.fromFn(250, 140, 600, DRAGON_FLOOR, inTorso);
  }

  private paintWing(): void {
    // The far wing, raised behind the back and dark against the orb's halo.
    this.wing([412, 182], [402, 134], [428, 94], [[364, 80], [340, 112], [350, 146], [378, 170]], [404, 190], true);
    // The near wing, half-spread up and back.
    this.wing([446, 172], [486, 120], [524, 70], [[636, 44], [636, 102], [616, 150], [578, 178]], [520, 190], false);
  }

  private wing(S: Pt2, E: Pt2, Wr: Pt2, tips: readonly Pt2[], root: Pt2, far: boolean): void {
    const L = this.layer;
    // Membrane: leading edge, then scalloped trailing edge between finger tips.
    const pts: Array<readonly [number, number]> = [S, E, Wr, tips[0]];
    for (let i = 0; i < tips.length - 1; i++) {
      const a = tips[i];
      const b = tips[i + 1];
      const mx = (a[0] + b[0]) / 2;
      const my = (a[1] + b[1]) / 2;
      // Pull the midpoint toward the wrist: the membrane sags between fingers.
      pts.push([mx + (Wr[0] - mx) * 0.2, my + (Wr[1] - my) * 0.2]);
      pts.push(b);
    }
    pts.push(root);
    const mem = Mask.poly(pts);
    // Finger angles from the wrist, unwrapped so they increase across the fan.
    const wrapPi = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
    const a0 = Math.atan2(tips[0][1] - Wr[1], tips[0][0] - Wr[0]);
    const dir = Math.sign(wrapPi(Math.atan2(tips[tips.length - 1][1] - Wr[1], tips[tips.length - 1][0] - Wr[0]) - a0)) || 1;
    const rel = (x: number, y: number) => wrapPi(Math.atan2(y - Wr[1], x - Wr[0]) - a0) * dir;
    const angs = tips.map(([x, y]) => rel(x, y));
    L.flat(mem, (x, y) => {
      const ang = rel(x, y);
      let panel = 0;
      let k = 0;
      for (let i = 0; i < angs.length - 1; i++) {
        if (ang >= angs[i] && ang <= angs[i + 1]) {
          panel = i;
          k = (ang - angs[i]) / (angs[i + 1] - angs[i]);
        }
      }
      if (ang > angs[angs.length - 1]) {
        panel = angs.length - 1;
        k = clamp((ang - angs[angs.length - 1]) / 0.8);
      }
      // Each panel is a shallow fold: lit after the leading finger, shadowed into the next.
      const dist = Math.hypot(x - Wr[0], y - Wr[1]);
      let v = 0.75 - k * 0.55 - panel * 0.05 + (dist / 140) * 0.15;
      if (far) v -= 0.25;
      // Veins.
      const vein = Math.abs(Math.sin((ang - angs[panel]) * 18 + dist * 0.02)) < 0.08 && dist > 20;
      if (vein) v -= 0.25;
      let c = tone(MEMBRANE, v, x, y);
      // Twilight shows through the thin skin near the trailing edge.
      c = mix(c, P.sky3, clamp((dist - 50) / 120) * (far ? 0.3 : 0.22));
      return c;
    });
    // Bones: arm, forearm, fingers, and the hooked thumb.
    const bone = (pts: StrokePt[], depth = 3) =>
      L.shade(Mask.stroke(pts), { ramp: SCALE, depth, scales: null, ambient: far ? 0.15 : 0.3, rim: 0.6, warmth: far ? 0 : 1 });
    for (const tp of tips) bone([[Wr[0], Wr[1], 2.6], [(Wr[0] + tp[0]) / 2, (Wr[1] + tp[1]) / 2, 1.8], [tp[0], tp[1], 0.8]], 2);
    bone([[S[0], S[1], 8], [E[0], E[1], 6]], 5);
    bone([[E[0], E[1], 6], [Wr[0], Wr[1], 4]], 4);
    const hook = Mask.stroke(curve(Wr[0], Wr[1] - 2, Wr[0] - 5, Wr[1] - 9, Wr[0] - 1, Wr[1] - 13, 2.2, 0.6, 6));
    L.flat(hook, (x, y) => tone([P.ink, mix(P.teeth, P.sky3, 0.4), P.teeth], 0.3 + (Wr[1] - y) / 26 - (x - Wr[0]) / 20, x, y));
  }

  private paintSpikes(torso: Mask): void {
    const L = this.layer;
    // Walk the back's silhouette and plant a row of raked spines.
    for (let x = 300; x <= 568; x += 13) {
      let top = -1;
      for (let y = torso.y0; y < torso.y0 + torso.h; y++)
        if (torso.has(x, y)) {
          top = y;
          break;
        }
      if (top < 0) continue;
      const h = 9 + Math.sin(((x - 300) / 268) * Math.PI) * 9;
      const m = Mask.poly([
        [x - 6, top + 6],
        [x + 6, top + 6],
        [x + 7, top - h],
      ]);
      L.flat(m, (px, py) => {
        const side = px < x + (py - top) * -0.05 + 1;
        return side ? mix(SCALE[4], P.sky3, 0.2) : SCALE[1];
      });
    }
  }

  private paintTorso(torso: Mask): void {
    this.layer.shade(torso, { ramp: SCALE, depth: 30, scales: [11, 7], ambient: 0.14, rim: 0.6 });
  }

  private paintHaunch(): void {
    const L = this.layer;
    const thigh = Mask.fromFn(470, 205, 590, DRAGON_FLOOR, (x, y) => y <= DRAGON_FLOOR - 4 && inEllipse(x, y, 530, 262, 56, 52));
    L.shade(thigh, { ramp: SCALE, depth: 22, scales: [6, 4], ambient: 0.16 });
    L.crease(thigh, 0.5);
    const foot = Mask.ellipse(546, 310, 30, 8);
    L.shade(foot, { ramp: SCALE, depth: 6, scales: [4, 3], ambient: 0.2 });
    L.crease(foot, 0.4);
    this.claws([
      [516, 312],
      [527, 315],
      [538, 316],
    ]);
  }

  /** Ivory hooked claws, gripping at the snow. */
  private claws(at: ReadonlyArray<readonly [number, number]>): void {
    for (const [x, y] of at) {
      const m = Mask.stroke([
        [x + 3, y - 2, 2],
        [x - 1, y, 1.4],
        [x - 4, y + 2, 0.6],
      ]);
      this.layer.flat(m, (_px, py) => (py < y - 0.5 ? P.teeth : mix(P.teeth, P.ink, 0.35)), 0.6);
    }
  }

  /** Ventral plates around the hearth, laid in a spiral like a snail's operculum. */
  private paintPlates(): void {
    const L = this.layer;
    const { x: cx, y: cy, rx, ry } = BELLY;
    const outerRx = rx * 1.75;
    const outerRy = ry * 1.55;
    const zone = Mask.fromFn(cx - outerRx, cy - outerRy, cx + outerRx, Math.min(DRAGON_FLOOR - 2, cy + outerRy), (x, y) => {
      if (!this.layer.has(Math.floor(x), Math.floor(y))) return false;
      const u = (x - cx) / outerRx;
      const v = (y - cy) / outerRy;
      return u * u + v * v <= 1;
    });
    L.shade(zone, {
      ramp: PLATE,
      depth: 24,
      ambient: 0.22,
      warmth: 1.4,
      rim: 0,
      pattern: (x, y) => {
        const u = (x + 0.5 - cx) / rx;
        const v = (y + 0.5 - cy) / ry;
        const r = Math.hypot(u, v);
        const th = Math.atan2(v, u);
        // Spiral seams (one turn every 0.28 of radius) and radial seams.
        const sp = (th / (Math.PI * 2) + (r - 1) / 0.28) % 1;
        const spf = sp < 0 ? sp + 1 : sp;
        if (spf < 0.09) return -1.6;
        const radial = ((th / (Math.PI * 2)) * (r < 1.35 ? 28 : 36) + 1000) % 1;
        if (radial < 0.07) return -1;
        return spf < 0.3 ? 0.8 : 0;
      },
    });
    // Fade the plate edge into the scales with a dithered seam.
    zone.forEach((x, y) => {
      const u = (x + 0.5 - cx) / outerRx;
      const v = (y + 0.5 - cy) / outerRy;
      const q = Math.sqrt(u * u + v * v);
      if (q > 0.86 && (q - 0.86) / 0.14 > bayer(x, y)) {
        // Revert to the torso scales.
        const i = y * W + x;
        L.buf.data[i] = mix(L.buf.data[i], SCALE[2], 0.6);
      }
    });
    // The lip of the hearth: a thick, raised rim.
    const lip = Mask.fromFn(cx - rx - LIP - 4, cy - ry - LIP - 4, cx + rx + LIP + 4, cy + ry + LIP + 4, (x, y) => {
      const r = bellyR(x - 0.5, y - 0.5);
      const th = Math.atan2(y - cy, x - cx);
      // Thicker at the bottom, where the belly sags over the coals.
      const thick = (LIP + 2 * Math.max(0, Math.sin(th))) / ((rx + ry) / 2);
      return r > 1 && r < 1 + thick;
    });
    L.shade(lip, {
      ramp: LIP_TONES,
      depth: 4,
      ambient: 0.3,
      warmth: 1.7,
      rim: 0,
      // Fleshy folds running round the rim.
      pattern: (x, y) => (Math.sin(Math.atan2(y - cy, x - cx) * 26) > 0.55 ? -1 : 0),
    });
    L.crease(lip, 0.35);
  }

  private paintForeleg(): void {
    const L = this.layer;
    const upper = Mask.stroke([
      [312, 232, 22],
      [296, 270, 15],
    ]);
    const lower = Mask.stroke([
      [296, 270, 14],
      [284, 298, 10],
    ]);
    const paw = Mask.ellipse(268, 307, 22, 9);
    const leg = upper.union(lower);
    L.shade(leg, { ramp: SCALE, depth: 12, scales: [5, 4], ambient: 0.18, warmth: 1.2 });
    L.crease(leg, 0.5);
    L.shade(paw, { ramp: SCALE, depth: 6, scales: [4, 3], ambient: 0.22, warmth: 1.2 });
    L.crease(paw, 0.45);
    this.claws([
      [248, 309],
      [256, 313],
      [265, 315],
      [275, 315],
    ]);
  }

  private paintTail(): void {
    const L = this.layer;
    const pts: StrokePt[] = [
      [574, 286, 22],
      [606, 296, 19],
      [628, 318, 16],
      [622, 342, 14],
      [596, 357, 12],
      [566, 358, 10],
      [this.tailEnd.x, this.tailEnd.y, this.tailEnd.r],
    ];
    // Spines along the tail's top edge.
    const rng = new Rng(9);
    for (let i = 1; i < pts.length - 1; i++) {
      const [x, y, r] = pts[i];
      const [px, py] = pts[i - 1];
      const ang = Math.atan2(y - py, x - px) - Math.PI / 2;
      const bx = x + Math.cos(ang) * r * 0.8;
      const by = y + Math.sin(ang) * r * 0.8;
      const hgt = r * 0.7 + rng.range(0, 2);
      const tx = bx + Math.cos(ang) * hgt - 3;
      const ty = by + Math.sin(ang) * hgt;
      L.flat(Mask.poly([[bx - 4, by + 1], [bx + 4, by + 1], [tx, ty]]), (px2) => (px2 < tx ? mix(SCALE[4], P.sky3, 0.15) : SCALE[1]));
    }
    const tail = Mask.stroke(pts);
    L.shade(tail, { ramp: SCALE, depth: 10, scales: [5, 4], ambient: 0.2, warmth: 1.3 });
    L.crease(tail, 0.45);
  }
}

/**
 * The tail's last span, curling up out of the snow and swishing like a
 * contented cat's. Small enough to shade per frame.
 */
export function drawTailTip(out: PixelBuffer, end: { x: number; y: number; r: number }, swish: number, flick: number): void {
  const a = 0.42 + swish * 0.3 + flick * 0.7;
  const pts: StrokePt[] = [[end.x, end.y, end.r]];
  let x = end.x;
  let y = end.y;
  let ang = Math.PI + 0.5;
  const lens = [10, 9, 8, 6];
  const radii = [6, 4.2, 2.8, 1.2];
  for (let i = 0; i < lens.length; i++) {
    // Each joint bends a little more: the curl tightens toward the tip.
    ang += a * (0.5 + i * 0.35);
    x += Math.cos(ang) * lens[i];
    y += Math.sin(ang) * lens[i];
    pts.push([x, y, radii[i]]);
  }
  const m = Mask.stroke(pts);
  forNormals(m, 4, (n) => {
    const v = 0.2 + lambert(n, KEY) * 0.62 + scaleAt(n.x, n.y, 4, 3) * 0.15;
    let c = tone(SCALE, v, n.x, n.y);
    const h = hearthOn(n) * 1.3;
    if (h > 0.02) c = add(c, P.glow, Math.min(1, h));
    out.set(n.x, n.y, c);
  });
  // A barbed spade at the tip.
  const [tx, ty] = pts[pts.length - 1];
  const [px, py] = pts[pts.length - 2];
  const dx = tx - px;
  const dy = ty - py;
  const l = Math.hypot(dx, dy) || 1;
  const ux = dx / l;
  const uy = dy / l;
  const spade = Mask.poly([
    [tx - uy * 4, ty + ux * 4],
    [tx + ux * 7, ty + uy * 7],
    [tx + uy * 4, ty - ux * 4],
    [tx - ux * 1, ty - uy * 1],
  ]);
  spade.forEach((sx, sy) => out.set(sx, sy, spade.isEdge(sx, sy) ? P.ink : SCALE[3]));
  // Ink the silhouette.
  m.forEach((sx, sy) => {
    if (!m.isEdge(sx, sy)) return;
    if (sx === Math.round(end.x) || Math.hypot(sx - end.x, sy - end.y) < end.r - 1) return;
    out.set(sx, sy, mix(out.get(sx, sy), P.ink, 0.6));
  });
}
