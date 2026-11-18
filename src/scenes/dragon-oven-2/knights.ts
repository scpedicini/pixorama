import { PixelBuffer } from '../../engine/buffer';
import { type Color, mix } from '../../engine/color';
import { bayer } from '../../engine/dither';
import { Mask, type Pt, type StrokePt } from '../../engine/mask';
import { bump, clamp, fract, lerp, smoothstep, track } from '../../engine/math';
import { rand } from '../../engine/rng';
import { drawSmoke } from '../../fx/smoke';
import { ball, blob, each, type Form, pipe, type Sample, scan } from './forms';
import { daylight, firelit, type Material, SUN, tone } from './light';
import { HOLE, KNIGHTS, TIPS } from './layout';
import { marsh } from './marsh';
import {
  CLOAK,
  CLOAK_BLUE,
  CLOAK_OCHRE,
  CORAL,
  ENAMEL_GROUND,
  ENAMEL_SKY,
  GILT_GROUND,
  GILT_SKY,
  HEAT,
  LEATHER,
  MAIL,
  night,
  P,
  STEEL_GROUND,
  STEEL_SKY,
} from './palette';
import { clock, cyc, HICCUP, osc, since } from './timing';

type XY = readonly [number, number];

/* ────────────────────────────────────────────────────────────────────────
 * Materials. Each returns a surface's daylit colour and leaves, in `lit`,
 * how much firelight it can take and what colour that takes it to. A knight
 * is shown in the moonlit version of the first, mixed toward the second by
 * however hard the oven is burning, so the fire can be turned up and down
 * without repainting him.
 * ──────────────────────────────────────────────────────────────────────── */

/** Sprite size and the anchor (ground, under the hips) inside it. */
const SW = 220;
const SH = 156;
const AX = 110;
const AY = 144;

/** Firelight is snapped to this many steps through the dither. */
const STEPS = 8;

/** Where the fire is brightest, as the knights see it. */
const FIRE = { x: HOLE.x, y: HOLE.y + 22 } as const;

/** What the materials need to know about the knight being drawn. */
const ctx = {
  /** Sprite → frame offset. */
  ox: 0,
  oy: 0,
  /** Depth of the fire relative to this knight: positive in front of him (toward us), negative beyond. */
  fz: 40,
};

/** The firelight on the pixel a material has just shaded: strength at full burn, and the colour at full strength. */
const lit = { k: 0, to: 0 as Color };

/** Firelight falling on a surface, wrapped a little round the form. */
function fireOn(s: Sample): number {
  const dx = FIRE.x - (s.x + ctx.ox);
  const dy = FIRE.y - (s.y + ctx.oy);
  const d = Math.hypot(dx, dy, ctx.fz) || 1;
  const lam = (s.nx * dx + s.ny * dy + s.nz * ctx.fz) / d;
  return Math.max(0, lam * 0.8 + 0.2) / (1 + (Math.hypot(dx, dy) / 170) ** 2);
}

/** The fire mirrored in polished plate: a hot streak where the reflection finds the hearth. */
function fireIn(s: Sample): number {
  const dx = FIRE.x - (s.x + ctx.ox);
  const dy = FIRE.y - (s.y + ctx.oy);
  const d = Math.hypot(dx, dy, ctx.fz) || 1;
  const r = (2 * s.nz * s.nx * dx + 2 * s.nz * s.ny * dy + (2 * s.nz * s.nz - 1) * ctx.fz) / d;
  return Math.max(0, r) ** 2.5 / (1 + (Math.hypot(dx, dy) / 200) ** 2);
}

const HOT_METAL = HEAT[7];

/**
 * Polished plate, the way Adi Granov paints it: a mirror, not a grey ramp.
 * What faces up shows the sky, palest at the horizon; what faces down shows
 * a hard dark band and then the meadow; and somewhere on every curve, hot
 * and unmistakable in the dark, is the fire.
 */
function plate(sky: readonly Color[], ground: readonly Color[], lift = 0): Material {
  return (s) => {
    const rx = 2 * s.nz * s.nx;
    const ry = 2 * s.nz * s.ny;
    const rz = 2 * s.nz * s.nz - 1;
    let c: Color;
    if (ry < 0.05) {
      const up = clamp(-ry);
      const glint = Math.max(0, rx * SUN[0] + ry * SUN[1] + rz * SUN[2]);
      c = tone(sky, 0.2 + 0.46 * (1 - up) ** 1.6 + 0.5 * glint ** 5 + 0.14 * daylight(s) + lift, s.x, s.y, 5);
    } else {
      c = tone(ground, 0.06 + 0.8 * clamp(ry) ** 0.55 + lift, s.x, s.y, 5);
    }
    lit.k = fireIn(s) * 1.6 + fireOn(s) * 0.75;
    lit.to = mix(c, HOT_METAL, 0.9);
    return c;
  };
}

const STEEL = plate(STEEL_SKY, STEEL_GROUND);
const STEEL_DARK = plate(STEEL_SKY, STEEL_GROUND, -0.16);
const STEEL_BRIGHT = plate(STEEL_SKY, STEEL_GROUND, 0.04);
const GILT = plate(GILT_SKY, GILT_GROUND, 0.04);
const ENAMEL = plate(ENAMEL_SKY, ENAMEL_GROUND);

/** Overlapping lames: a dark seam every `n` px round the form, with the next plate's edge catching the light. */
function lames(base: Material, n: number, by: 'u' | 'v' = 'v', phase = 0): Material {
  return (s) => {
    const c = base(s);
    const f = fract((by === 'u' ? s.u : s.v) / n + phase);
    if (f < 0.16) {
      lit.to = mix(lit.to, P.ink, 0.5);
      return mix(c, P.ink, 0.5);
    }
    return f < 0.32 ? mix(c, 0xffffffff, 0.3) : c;
  };
}

/** Anything that isn't a mirror: cloth, leather, skin. `fold` adds drapery. */
function cloth(ramp: readonly Color[], lift = 0, crisp = 3.5, fold?: (s: Sample) => number): Material {
  return (s) => {
    const c = tone(ramp, daylight(s) + lift + (fold ? fold(s) : 0), s.x, s.y, crisp);
    lit.k = fireOn(s) * 1.35;
    lit.to = firelit(c);
    return c;
  };
}

/** Mail: a weave of light and dark rings that only resolves into a tone at a distance. */
const MAILLE: Material = (s) => {
  const ring = (s.x + ((s.y >> 1) & 1)) & 1;
  const c = tone(MAIL, daylight(s) * 0.92 + (ring ? 0.13 : -0.13) + ((s.y & 1) === 0 ? 0.03 : -0.03), s.x, s.y, 5);
  lit.k = fireOn(s) * 1.1;
  lit.to = mix(c, HOT_METAL, 0.6);
  return c;
};

const SKIN_TONES = [P.skinShade, mix(P.skinShade, P.skin, 0.55), P.skin, mix(P.skin, P.sun, 0.45)];
const SKIN = cloth(SKIN_TONES, 0.12, 4);
const HIDE = cloth(LEATHER);
const HIDE_DARK = cloth(LEATHER, -0.14);

/* ────────────────────────────────────────────────────────────────────────
 * The rig. A knight is drawn in his own coordinates (origin on the ground
 * under his hips, +x toward where he faces), mirrored for whoever faces the
 * other way. Nearly all of him is painted once, at rest, into a few layers;
 * each frame the layers are set down again (sheared when he leans, nudged
 * when he nods) and only his arms are painted afresh.
 * ──────────────────────────────────────────────────────────────────────── */

/** One painted layer of a knight: its opaque pixels, and the firelight each can take. */
class Layer {
  private n: number;
  private xs: Int16Array;
  private ys: Int16Array;
  private k: Float32Array;
  private thr: Float32Array;
  /** STEPS + 1 colours per pixel: moonlit, then each step of firelight back toward its warm daytime colour. */
  private table: Uint32Array;

  constructor(base: Uint32Array, k: Float32Array, to: Uint32Array) {
    const xs: number[] = [];
    const ys: number[] = [];
    const ks: number[] = [];
    const thr: number[] = [];
    const table: number[] = [];
    for (let i = 0; i < base.length; i++) {
      if (!base[i]) continue;
      const x = i % SW;
      const y = (i / SW) | 0;
      xs.push(x);
      ys.push(y);
      ks.push(k[i]);
      thr.push(bayer(x, y));
      const dark = night(base[i]);
      for (let q = 0; q <= STEPS; q++) table.push(q === 0 ? dark : mix(dark, to[i] || base[i], q / STEPS));
    }
    this.n = xs.length;
    this.xs = Int16Array.from(xs);
    this.ys = Int16Array.from(ys);
    this.k = Float32Array.from(ks);
    this.thr = Float32Array.from(thr);
    this.table = Uint32Array.from(table);
  }

  /** Set the layer down at (dx, dy), each row pushed along by `shear[row]`, lit by a fire burning at `I`. */
  blit(dst: Uint32Array, I: number, dx: number, dy: number, shear?: Int16Array): void {
    const { n, xs, ys, k, thr, table } = this;
    const S = STEPS + 1;
    for (let j = 0; j < n; j++) {
      const y = ys[j] + dy;
      const x = xs[j] + dx + (shear ? shear[ys[j]] : 0);
      if (x < 0 || y < 0 || x >= SW || y >= SH) continue;
      let q = Math.floor(k[j] * I * STEPS + thr[j]);
      if (q > STEPS) q = STEPS;
      dst[y * SW + x] = table[j * S + (q > 0 ? q : 0)];
    }
  }
}

/** Local coordinates ↔ sprite and frame coordinates, for one knight. */
class Space {
  constructor(
    readonly fx: number,
    readonly fy: number,
    readonly flip: boolean,
  ) {}
  X(lx: number): number {
    return AX + (this.flip ? -lx : lx);
  }
  Y(ly: number): number {
    return AY + ly;
  }
  /** Sprite column of the pixel at local (lx): a pixel's mirror is one to the left of its coordinate's. */
  PX(lx: number): number {
    return Math.floor(this.flip ? AX - lx - 1 : AX + lx);
  }
  /** Local → frame. */
  F(lx: number, ly: number): [number, number] {
    return [this.fx + (this.flip ? -lx : lx), this.fy + ly];
  }
  /** Frame → local. */
  L(x: number, y: number): [number, number] {
    return [this.flip ? this.fx - x : x - this.fx, y - this.fy];
  }
  /** Point the materials at this knight. */
  aim(fz: number): void {
    ctx.ox = this.fx - AX;
    ctx.oy = this.fy - AY;
    ctx.fz = fz;
  }
}

/** Paints a knight at rest, part by part, into layers. */
class Builder {
  /** Everything painted so far, so a new part can ink its join with what it overlaps. */
  private all = new Uint32Array(SW * SH);
  private base = new Uint32Array(SW * SH);
  private to = new Uint32Array(SW * SH);
  private k = new Float32Array(SW * SH);

  constructor(readonly sp: Space) {}

  /** Finish the current layer and start the next. */
  cut(): Layer {
    const layer = new Layer(this.base, this.k, this.to);
    this.base.fill(0);
    this.to.fill(0);
    this.k.fill(0);
    return layer;
  }

  part(f: Form, mat: Material, crease = 0.5): void {
    const { all, base, to, k } = this;
    const m = f.mask;
    const marks: number[] = [];
    if (crease > 0) {
      const lies = (x: number, y: number) => !m.has(x, y) && x >= 0 && y >= 0 && x < SW && y < SH && all[y * SW + x] !== 0;
      m.forEach((x, y) => {
        if (x < 0 || y < 0 || x >= SW || y >= SH || !m.isEdge(x, y)) return;
        if (lies(x - 1, y) || lies(x + 1, y) || lies(x, y - 1) || lies(x, y + 1)) marks.push(y * SW + x);
      });
    }
    each(f, (s) => {
      if (s.x < 0 || s.y < 0 || s.x >= SW || s.y >= SH) return;
      const i = s.y * SW + s.x;
      lit.k = 0;
      lit.to = 0;
      const c = mat(s);
      all[i] = base[i] = c;
      k[i] = lit.k;
      to[i] = lit.to;
    });
    for (const i of marks) {
      all[i] = base[i] = mix(base[i], P.ink, crease);
      if (to[i]) to[i] = mix(to[i], P.ink, crease * 0.6);
    }
  }

  ball(lx: number, ly: number, rx: number, ry: number, mat: Material, rot = 0, rz?: number, crease?: number): void {
    this.part(ball(this.sp.X(lx), this.sp.Y(ly), rx, ry, this.sp.flip ? -rot : rot, rz), mat, crease);
  }

  pipe(pts: readonly StrokePt[], mat: Material, crease?: number): void {
    this.part(pipe(pts.map(([x, y, r]) => [this.sp.X(x), this.sp.Y(y), r] as const)), mat, crease);
  }

  /** A flat shape puffed up from its outline: capes, visors. */
  poly(pts: readonly Pt[], depth: number, mat: Material, crease?: number): void {
    this.part(blob(Mask.poly(pts.map(([x, y]) => [this.sp.X(x), this.sp.Y(y)] as const)), depth), mat, crease);
  }

  /** Blend a colour over a pixel of the current layer (rivets, slits, highlights). */
  tint(lx: number, ly: number, c: Color, a = 1): void {
    const x = this.sp.PX(Math.round(lx));
    const y = AY + Math.round(ly);
    if (x < 0 || y < 0 || x >= SW || y >= SH) return;
    const i = y * SW + x;
    if (!this.base[i]) return;
    this.all[i] = this.base[i] = mix(this.base[i], c, a);
    if (this.to[i]) this.to[i] = mix(this.to[i], c, a * 0.7);
  }

  line(x0: number, y0: number, x1: number, y1: number, c: Color, a = 1): void {
    const n = Math.max(1, Math.ceil(Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0))));
    for (let i = 0; i <= n; i++) this.tint(lerp(x0, x1, i / n), lerp(y0, y1, i / n), c, a);
  }
}

/** The scratch sprite a knight is assembled in each frame. */
class Stage {
  readonly px = new Uint32Array(SW * SH);
  private stamp = new Uint8Array(SW * SH);
  private marks = new Uint32Array(SW * SH);
  private I = 1;

  constructor(readonly sp: Space) {}

  begin(I: number, fz: number): void {
    this.px.fill(0);
    this.I = I;
    this.sp.aim(fz);
  }

  /** Paint a form straight in, lit by the fire as it burns this frame, and ink its join with what's under it. */
  private fresh(at: Form['at'], x0: number, y0: number, x1: number, y1: number, inside: (x: number, y: number) => boolean, mat: Material): void {
    const { px, stamp, I } = this;
    x0 = Math.max(1, Math.floor(x0));
    y0 = Math.max(1, Math.floor(y0));
    x1 = Math.min(SW - 2, Math.ceil(x1));
    y1 = Math.min(SH - 2, Math.ceil(y1));
    scan({ at }, x0, y0, x1, y1, SW, SH, inside, (s) => {
      const i = s.y * SW + s.x;
      lit.k = 0;
      const c = mat(s);
      const q = Math.min(1, Math.floor(lit.k * I * STEPS + bayer(s.x, s.y)) / STEPS);
      px[i] = q > 0 ? mix(night(c), lit.to, q) : night(c);
      stamp[i] = 1;
    });
    for (let y = y0; y <= y1; y++)
      for (let x = x0; x <= x1; x++) {
        const i = y * SW + x;
        if (!stamp[i]) continue;
        if ((!stamp[i - 1] && px[i - 1]) || (!stamp[i + 1] && px[i + 1]) || (!stamp[i - SW] && px[i - SW]) || (!stamp[i + SW] && px[i + SW])) px[i] = mix(px[i], P.ink, 0.5);
      }
    for (let y = y0; y <= y1; y++) stamp.fill(0, y * SW + x0, y * SW + x1 + 1);
  }

  ball(lx: number, ly: number, rx: number, ry: number, mat: Material): void {
    const cx = this.sp.X(lx);
    const cy = this.sp.Y(ly);
    const f = ball(cx, cy, rx, ry);
    this.fresh(f.at, cx - rx, cy - ry, cx + rx, cy + ry, (x, y) => ((x + 0.5 - cx) / rx) ** 2 + ((y + 0.5 - cy) / ry) ** 2 <= 1.02, mat);
  }

  /** A single tapered segment. */
  limb(x0: number, y0: number, r0: number, x1: number, y1: number, r1: number, mat: Material): void {
    const ax = this.sp.X(x0);
    const ay = this.sp.Y(y0);
    const bx = this.sp.X(x1);
    const by = this.sp.Y(y1);
    const f = pipe([
      [ax, ay, r0],
      [bx, by, r1],
    ]);
    const r = Math.max(r0, r1) + 1;
    const dx = bx - ax;
    const dy = by - ay;
    const l2 = dx * dx + dy * dy || 1e-6;
    this.fresh(f.at, Math.min(ax, bx) - r, Math.min(ay, by) - r, Math.max(ax, bx) + r, Math.max(ay, by) + r, (x, y) => {
      const k = Math.max(0, Math.min(1, ((x + 0.5 - ax) * dx + (y + 0.5 - ay) * dy) / l2));
      const qx = ax + dx * k - x - 0.5;
      const qy = ay + dy * k - y - 0.5;
      const rr = r0 + (r1 - r0) * k + 0.2;
      return qx * qx + qy * qy <= rr * rr;
    }, mat);
  }

  set(lx: number, ly: number, c: Color): void {
    const x = this.sp.PX(Math.round(lx));
    const y = AY + Math.round(ly);
    if (x >= 0 && y >= 0 && x < SW && y < SH) this.px[y * SW + x] = c;
  }

  tint(lx: number, ly: number, c: Color, a: number): void {
    const x = this.sp.PX(Math.round(lx));
    const y = AY + Math.round(ly);
    if (x < 0 || y < 0 || x >= SW || y >= SH) return;
    const i = y * SW + x;
    if (this.px[i]) this.px[i] = mix(this.px[i], c, a);
  }

  /**
   * Ink the silhouette, catch the fire on every edge that faces one of
   * `rims` (direction and strength), and set the knight down in the frame.
   */
  finish(out: PixelBuffer, rims: ReadonlyArray<readonly [number, number, number]>): void {
    const { px, marks } = this;
    // Firelit edges first, reading only the silhouette.
    for (const [rx, ry, k] of rims) {
      const dx = this.sp.flip ? -rx : rx;
      const step = ry * SW + dx;
      for (let y = 2; y < SH - 2; y++)
        for (let x = 2; x < SW - 2; x++) {
          const i = y * SW + x;
          if (px[i] && !px[i + step]) px[i] = mix(px[i], HOT_METAL, k);
        }
    }
    // Then the outline: every empty pixel touching paint takes a darkened copy of it.
    let n = 0;
    for (let y = 1; y < SH - 1; y++)
      for (let x = 1; x < SW - 1; x++) {
        const i = y * SW + x;
        if (px[i]) continue;
        const c = px[i - 1] || px[i + 1] || px[i - SW] || px[i + SW];
        if (c) {
          marks[n++] = i;
          marks[n++] = mix(c, P.ink, 0.72);
        }
      }
    for (let j = 0; j < n; j += 2) px[marks[j]] = marks[j + 1];

    const ox = this.sp.fx - AX;
    const oy = this.sp.fy - AY;
    const d = out.data;
    for (let y = 0; y < SH; y++) {
      const fy = y + oy;
      if (fy < 0 || fy >= out.h) continue;
      for (let x = 0; x < SW; x++) {
        const c = px[y * SW + x];
        const fx = x + ox;
        if (c && fx >= 0 && fx < out.w) d[fy * out.w + fx] = c;
      }
    }
  }
}

/** Two-bone IK: where the elbow goes, and where the hand actually ends up if the target is out of reach. */
function reach(sx: number, sy: number, gx: number, gy: number, l1: number, l2: number, bend: number): [number, number, number, number] {
  let dx = gx - sx;
  let dy = gy - sy;
  let d = Math.hypot(dx, dy) || 1e-3;
  const max = l1 + l2 - 0.5;
  if (d > max) {
    dx *= max / d;
    dy *= max / d;
    d = max;
  }
  const a = (l1 * l1 - l2 * l2 + d * d) / (2 * d);
  const h = Math.sqrt(Math.max(0, l1 * l1 - a * a));
  return [sx + (dx * a) / d - (bend * h * dy) / d, sy + (dy * a) / d + (bend * h * dx) / d, sx + dx, sy + dy];
}

function rotate(x: number, y: number, px: number, py: number, a: number): [number, number] {
  const c = Math.cos(a);
  const s = Math.sin(a);
  return [px + (x - px) * c - (y - py) * s, py + (x - px) * s + (y - py) * c];
}

/* ────────────────────────────────────────────────────────────────────────
 * What a knight is doing at a given moment.
 * ──────────────────────────────────────────────────────────────────────── */

export type Marsh = 'none' | 'raw' | 'fire' | 'char';

export interface Plan {
  /** Stick tip in frame coordinates (where the marshmallow sits). */
  tip: [number, number];
  /** How cooked, 0 white … 1 deep gold. */
  toast: number;
  marsh: Marsh;
  /** Upper-body lean in radians, + toward the fire. */
  lean: number;
  /** Head: nod in px (+ down), and for the back knight a turn (−1 left … 1 right). */
  nod: number;
  turn: number;
  /** Mouth open (eating, blowing), 0..1. */
  mouth: number;
  /** Eyes: 0 happy-shut, 1 wide. */
  eyes: number;
}

interface Livery {
  cape: readonly Color[];
  /** The showy plate: pauldron, couter, poleyn. */
  trim: Material;
  plume: readonly Color[] | null;
  /** Raised visor with the face showing, or a closed houndskull. */
  open: boolean;
}

const STICK_DARK = night(P.stick);

/** Draw a toasting stick from the hand to its tip, with whatever is on the end of it. */
function drawStick(out: PixelBuffer, t: number, hx: number, hy: number, pl: Plan, I: number, count = 1, seed = 0): void {
  const [tx, ty] = pl.tip;
  const dx = tx - hx;
  const dy = ty - hy;
  const len = Math.hypot(dx, dy) || 1;
  const ux = dx / len;
  const uy = dy / len;
  // The stick runs a little past the last marshmallow, and pokes out behind the fist.
  const n = Math.ceil(len + 4 + 7);
  for (let i = 0; i <= n; i++) {
    const a = i - 7;
    // A green twig is never straight.
    const bow = Math.sin((a / len) * Math.PI) * 1.6 + Math.sin(a * 0.35 + seed) * 0.35;
    const x = Math.round(hx + ux * a - uy * bow);
    const y = Math.round(hy + uy * a + ux * bow);
    const near = clamp(1.2 - Math.hypot(x - FIRE.x, y - FIRE.y) / 110) * I;
    const c = mix(STICK_DARK, P.stickLit, near);
    out.set(x, y, c);
    if (a < len * 0.6) out.set(x, y + 1, mix(c, P.ink, 0.35));
  }
  // A lopped side shoot.
  const kx = Math.round(hx + ux * len * 0.42);
  const ky = Math.round(hy + uy * len * 0.42);
  out.set(kx - Math.round(uy * 2), ky + Math.round(ux * 2) - 1, STICK_DARK);
  out.set(kx - Math.round(uy * 3), ky + Math.round(ux * 3) - 2, STICK_DARK);
  if (pl.marsh === 'none') return;
  for (let j = count - 1; j >= 0; j--) {
    const mx = tx - ux * j * 9;
    const my = ty - uy * j * 9;
    const glow = clamp(1.25 - Math.hypot(mx - FIRE.x, my - FIRE.y) / 95) * I;
    // Out of the firelight a marshmallow is just a pale thing in the dark.
    const seen = clamp(0.25 + glow * 1.4);
    const turn = cyc(t, 8, rand(seed, j) + j * 0.3);
    marsh((x, y, c) => out.set(x, y, mix(night(c), c, seen)), mx, my, {
      toast: clamp(pl.toast - j * 0.12),
      char: pl.marsh === 'char',
      glow,
      face: turn < 0.5 ? 0 : mx < FIRE.x ? 1 : -1,
    });
    if (pl.marsh === 'fire' && j === 0) drawFlame(out, t, Math.round(mx), Math.round(my) - 4);
    if (pl.marsh === 'char' && j === 0 && cyc(t, 64) < 0.5) out.set(Math.round(mx) - 1, Math.round(my), HEAT[5]);
  }
}

/** A marshmallow alight: a little stepped flame, twelve frames a second. */
function drawFlame(out: PixelBuffer, t: number, x: number, y: number): void {
  const f = Math.floor(cyc(t, 96) * 4);
  const h = [9, 12, 10, 13][f];
  for (let j = 0; j < h; j++) {
    const w = Math.max(0, Math.round((1 - j / h) * 3.4));
    const sway = Math.round(Math.sin(j * 0.9 + f * 1.3) * 0.9);
    for (let i = -w; i <= w; i++) {
      const core = Math.abs(i) < w * 0.5 && j < h * 0.6;
      out.set(x + i + sway, y - j, core ? HEAT[9] : j > h * 0.6 ? HEAT[5] : HEAT[7]);
    }
  }
}

/* ────────────────────────────────────────────────────────────────────────
 * The seated knight, in profile. Authored facing right; the knight on the
 * far side of the fire is the same man mirrored, in different colours.
 * ──────────────────────────────────────────────────────────────────────── */

/** The hips: what the upper body leans about. */
const HIP: XY = [-6, -15];

export class Sitter {
  private sp: Space;
  private stage: Stage;
  private cape: Layer;
  private lower: Layer;
  private upper: Layer;
  private head: Layer;
  private pauldron: Layer;
  /** Shoulder and head centre at rest, local. */
  private shoulder: XY;
  private skull: XY;
  private shear = new Int16Array(SH);

  constructor(
    x: number,
    y: number,
    flip: boolean,
    private readonly livery: Livery,
    readonly plan: (t: number) => Plan,
    /** How far he slouches at rest, radians (+ toward the fire). */
    slouch: number,
  ) {
    this.sp = new Space(x, y, flip);
    this.stage = new Stage(this.sp);
    this.sp.aim(46);
    const g = new Builder(this.sp);
    const lv = livery;
    const R = (px: number, py: number) => rotate(px, py, HIP[0], HIP[1], slouch);
    this.shoulder = R(-8, -66);
    this.skull = R(1, -98);
    const [shx, shy] = this.shoulder;
    const [hx, hy] = this.skull;

    // ── Cape, pooled on the grass behind him. ──
    const [c0x, c0y] = R(-13, -74);
    const [c1x, c1y] = R(-1, -79);
    g.poly(
      [
        [c0x, c0y],
        [c1x, c1y],
        [4, -40],
        [0, -8],
        [-18, 1],
        [-44, 2],
        [-50, -3],
        [-34, -22],
        [-24, -50],
      ],
      7,
      cloth(lv.cape, -0.04, 3.5, (s) => Math.sin(s.x * 0.42 + s.y * 0.13) * 0.07),
    );
    this.cape = g.cut();

    // ── Sword, lying back along the ground. ──
    g.pipe(
      [
        [-14, -19, 2.6],
        [-52, -5, 2.1],
      ],
      HIDE_DARK,
    );
    g.ball(-53, -5, 3, 2.6, GILT, -0.35);
    g.pipe(
      [
        [-9, -23, 1.8],
        [-1, -31, 1.6],
      ],
      HIDE,
    );
    g.pipe(
      [
        [-13, -27, 1.5],
        [-6, -19, 1.5],
      ],
      GILT,
    );
    g.ball(0, -32, 2.6, 2.6, GILT);

    // ── Far leg, drawn up beside the near one. ──
    g.pipe(
      [
        [-2, -15, 10],
        [23, -32, 8.5],
      ],
      STEEL_DARK,
    );
    g.pipe(
      [
        [24, -32, 7.8],
        [45, -9, 6.4],
      ],
      STEEL_DARK,
    );
    g.pipe(
      [
        [46, -8, 6.4],
        [48, -4, 6],
        [62, -4, 5],
      ],
      HIDE_DARK,
    );

    // ── Mail at the hips, fauld, belt and pouch. ──
    g.ball(-5, -22, 19, 13, MAILLE);
    const [bx0, by0] = R(-22, -31);
    const [bx1, by1] = R(15, -30);
    g.pipe(
      [
        [bx0, by0 + 5, 4.5],
        [bx1, by1 + 5, 4.5],
      ],
      lames(STEEL_DARK, 9, 'u'),
    );
    g.pipe(
      [
        [bx0, by0, 2.6],
        [bx1, by1, 2.6],
      ],
      HIDE,
    );
    g.ball((bx0 + bx1) / 2 + 9, (by0 + by1) / 2, 2.6, 2.6, GILT);
    g.ball(bx0 + 7, by0 + 7, 6, 7, HIDE);
    g.tint(bx0 + 7, by0 + 5, GILT_SKY[4]);

    // ── Near leg: cuisse, greave, boot, and the knee cop over the joint. ──
    g.pipe(
      [
        [-1, -14, 11.5],
        [29, -40, 9.6],
      ],
      lames(STEEL, 70, 'u', 0.3),
    );
    g.pipe(
      [
        [31, -38, 8.4],
        [43, -11, 6.8],
      ],
      STEEL,
    );
    g.pipe(
      [
        [44, -10, 6.9],
        [46, -5, 6.6],
        [61, -5, 5.4],
      ],
      HIDE,
    );
    g.line(42, 1, 66, 1, P.ink, 0.6);
    g.ball(30, -42, 10, 10, lv.trim);
    g.ball(26, -35, 5.5, 4, lv.trim, 0.6);
    g.tint(30, -43, GILT_SKY[5]);
    this.lower = g.cut();

    // ── The plackart over the stomach, the globose breast above it, and the neck. ──
    const [qx, qy] = R(-4, -39);
    g.ball(qx, qy, 16, 12.5, lames(STEEL, 6.5, 'v', 0.3), slouch, 11);
    const [tx, ty] = R(-3, -57);
    g.ball(tx, ty, 18.5, 17.5, STEEL, slouch, 13);
    g.ball(tx + 1, ty + 14, 3, 2.4, GILT);
    const [nx, ny] = R(-4, -82);
    g.ball(nx - 4, ny + 1, 11, 7.5, MAILLE);
    g.ball(nx + 3, ny + 5, 11.5, 6, STEEL, slouch);
    this.upper = g.cut();

    // ── Head. ──
    if (lv.plume)
      g.pipe(
        [
          [hx - 2, hy - 18, 3],
          [hx - 14, hy - 24, 5],
          [hx - 27, hy - 18, 4.2],
          [hx - 33, hy - 6, 1.6],
        ],
        cloth(lv.plume, 0.06),
      );
    g.ball(hx, hy, 19.5, 19, STEEL, 0, 15);
    // A raised comb along the crown.
    for (let i = 0; i <= 30; i++) {
      const a = Math.PI * (1.08 + (0.74 * i) / 30);
      g.tint(hx + Math.cos(a) * 16.5 - 1, hy + Math.sin(a) * 17.5 + 1, 0xffffffff, 0.55);
      g.tint(hx + Math.cos(a) * 15.5 - 1, hy + Math.sin(a) * 16.5 + 2, P.ink, 0.28);
    }
    if (lv.open) {
      // The face in the opening; its features are drawn fresh each frame.
      g.ball(hx + 10, hy + 3, 9.5, 11, SKIN, 0, 7);
      g.tint(hx + 9, hy + 6, P.blush, 0.55);
      g.tint(hx + 10, hy + 6, P.blush, 0.55);
      g.tint(hx + 10, hy + 7, P.blush, 0.4);
      g.tint(hx + 19, hy + 3, P.skin);
      g.tint(hx + 19, hy + 4, mix(P.skin, P.skinShade, 0.5));
      g.tint(hx + 18, hy + 5, P.skinShade);
      // Bevor under the chin; the visor swung up over the brow.
      g.ball(hx + 8, hy + 14, 12.5, 6.5, STEEL, -0.12);
      g.poly(
        [
          [hx - 2, hy - 8],
          [hx + 6, hy - 19],
          [hx + 20, hy - 22],
          [hx + 27, hy - 17],
          [hx + 19, hy - 9],
          [hx + 8, hy - 6],
        ],
        4,
        STEEL,
      );
      g.line(hx + 9, hy - 16, hx + 21, hy - 18, P.visor, 0.85);
      g.tint(hx + 11, hy - 12, P.visor);
      g.tint(hx + 15, hy - 13, P.visor);
      g.tint(hx + 19, hy - 14, P.visor);
    } else {
      // A houndskull: the long-snouted visor, shut.
      g.pipe(
        [
          [hx + 6, hy + 2, 12],
          [hx + 20, hy + 5, 7],
          [hx + 27, hy + 7, 3.4],
        ],
        STEEL,
      );
      g.line(hx + 6, hy - 3, hx + 19, hy - 1, P.visor);
      g.line(hx + 7, hy - 2, hx + 18, hy, P.visor, 0.6);
      for (const [dx, dy] of [[14, 6], [17, 5], [20, 7], [16, 9], [13, 10], [19, 10]] as const) g.tint(hx + dx, hy + dy, P.visor);
    }
    // The pivot the visor swings on.
    g.ball(hx + 1, hy + 1, 2.6, 2.6, GILT);
    this.head = g.cut();

    // ── The pauldron: four lames, biggest on top. ──
    g.ball(shx - 2, shy - 4, 16, 13.5, lames(lv.trim, 6.5, 'v', 0.1), slouch + 0.25, 11, 0);
    g.ball(shx + 4, shy - 13, 4, 3, GILT);
    this.pauldron = g.cut();
  }

  draw(out: PixelBuffer, t: number, I: number): void {
    const pl = this.plan(t);
    const { sp, stage: g, shear } = this;
    const lv = this.livery;
    const flip = sp.flip ? -1 : 1;
    const bob = Math.round(osc(t, 8, sp.fx / 97) * 0.6);
    // Leaning is a shear: each row of him slides a little further than the one below.
    const slide = (ly: number) => Math.round(pl.lean * Math.max(0, HIP[1] - ly));
    for (let y = 0; y < SH; y++) shear[y] = flip * slide(y - AY);

    const shx = this.shoulder[0] + slide(this.shoulder[1]);
    const shy = this.shoulder[1] + bob;
    const hdx = slide(this.skull[1]) + Math.round(pl.nod * 0.55);
    const hdy = bob + Math.round(pl.nod);

    // The hands stay in front of his chest, below the chin, and follow the stick a little as it swings.
    const [tlx, tly] = sp.L(pl.tip[0], pl.tip[1]);
    const px = shx + 25;
    const py = shy + 15;
    const tl = Math.hypot(tlx - px, tly - py) || 1;
    const follow = Math.min(8, tl * 0.12);
    const [ex, ey, gx, gy] = reach(shx, shy + 4, px + ((tlx - px) / tl) * follow, py + ((tly - py) / tl) * follow, 23, 23, 1);

    // The stick goes behind him; his fists close over it.
    const [hfx, hfy] = sp.F(gx, gy);
    drawStick(out, t, hfx, hfy, pl, I, 1, sp.fx);

    g.begin(I, 46);
    this.cape.blit(g.px, I, 0, 0, shear);
    this.lower.blit(g.px, I, 0, 0);
    this.upper.blit(g.px, I, 0, bob, shear);
    this.head.blit(g.px, I, flip * hdx, hdy);

    if (lv.open) {
      // Eyes shut in bliss, or wide when the oven belches; a mouth that smiles, chews or blows.
      const hx = Math.round(this.skull[0]) + hdx;
      const hy = Math.round(this.skull[1]) + hdy;
      const ink = mix(P.ink, P.skinShade, 0.15);
      if (pl.eyes > 0.5) {
        g.set(hx + 13, hy, P.marshWarm);
        g.set(hx + 14, hy, ink);
        g.set(hx + 13, hy + 1, ink);
        g.set(hx + 14, hy + 1, ink);
        for (const [dx, dy] of [[12, -3], [13, -4], [14, -4]] as const) g.set(hx + dx, hy + dy, ink);
      } else {
        for (const [dx, dy] of [[11, 1], [12, 0], [13, 0], [14, 1]] as const) g.set(hx + dx, hy + dy, ink);
        g.tint(hx + 12, hy - 3, ink, 0.6);
        g.tint(hx + 13, hy - 3, ink, 0.6);
      }
      if (pl.mouth > 0.5) {
        g.set(hx + 15, hy + 8, ink);
        g.set(hx + 16, hy + 8, ink);
        g.set(hx + 15, hy + 9, mix(ink, P.poppy, 0.5));
        g.set(hx + 16, hy + 9, mix(ink, P.poppy, 0.5));
      } else for (const [dx, dy] of [[13, 7], [14, 8], [15, 8], [16, 7]] as const) g.set(hx + dx, hy + dy, ink);
    }

    // ── Arms: the far hand, then the near arm over everything, and the pauldron on top. ──
    g.ball(gx + 6, gy + 2, 6, 5.4, HIDE_DARK);
    g.limb(shx, shy + 4, 8.4, ex, ey, 7.2, STEEL);
    g.limb(ex, ey, 7, gx, gy, 5.6, STEEL);
    g.ball(ex, ey, 7.8, 7.8, lv.trim);
    g.set(ex, ey, GILT_SKY[5]);
    g.ball(gx, gy, 6.4, 6, HIDE);
    g.tint(gx + 2, gy - 1, P.ink, 0.35);
    g.tint(gx + 2, gy + 2, P.ink, 0.35);
    this.pauldron.blit(g.px, I, flip * slide(this.shoulder[1]), bob);

    g.finish(out, [[1, -1, clamp(0.36 + 0.42 * I)]]);
  }
}

/* ────────────────────────────────────────────────────────────────────────
 * The Rückenfigur: the knight with his back to us, square in front of the
 * fire, looking at what we are looking at. Friedrich's wanderer, with a
 * marshmallow.
 * ──────────────────────────────────────────────────────────────────────── */

export class Wanderer {
  private sp: Space;
  private stage: Stage;
  private body: Layer;
  private head: Layer;

  constructor(
    x: number,
    y: number,
    readonly plan: (t: number) => Plan,
  ) {
    this.sp = new Space(x, y, false);
    this.stage = new Stage(this.sp);
    this.sp.aim(-70);
    const g = new Builder(this.sp);

    // ── Seated on his heels: boots out to either side. ──
    g.pipe(
      [
        [-26, -8, 7],
        [-41, -3, 6],
      ],
      HIDE_DARK,
    );
    g.line(-47, 3, -30, 3, P.ink, 0.6);
    g.pipe(
      [
        [25, -7, 7],
        [39, -3, 6],
      ],
      HIDE,
    );
    g.ball(0, -10, 33, 11, STEEL_DARK);

    // ── The left arm, crooked forward round the stick; most of it is hidden. ──
    g.pipe(
      [
        [-25, -64, 8],
        [-37, -47, 7],
      ],
      lames(STEEL, 50, 'u', 0.2),
    );
    g.pipe(
      [
        [-37, -47, 7],
        [-24, -40, 6],
      ],
      STEEL_DARK,
    );

    // ── Mail skirt, and a blue cloak slung from the right shoulder. ──
    g.ball(0, -24, 25, 14, MAILLE);
    g.poly(
      [
        [8, -78],
        [30, -72],
        [40, -44],
        [46, -8],
        [34, 2],
        [16, -2],
        [12, -30],
      ],
      7,
      cloth(CLOAK_BLUE, -0.02, 3.5, (s) => Math.sin(s.x * 0.5 - s.y * 0.1) * 0.08),
    );

    // ── Backplate, waist lames, belt and the sword at his left hip. ──
    g.ball(-3, -53, 22, 27, STEEL, 0, 14);
    for (let y = -74; y <= -34; y++) {
      g.tint(-4, y, P.ink, 0.3);
      g.tint(-5, y, 0xffffffff, 0.3);
    }
    g.pipe(
      [
        [-24, -30, 4.8],
        [18, -30, 4.8],
      ],
      lames(STEEL_DARK, 9, 'u'),
    );
    g.pipe(
      [
        [-25, -35, 2.7],
        [20, -35, 2.7],
      ],
      HIDE,
    );
    g.ball(-4, -35, 2.8, 2.8, GILT);
    g.pipe(
      [
        [-25, -33, 2.8],
        [-47, -5, 2.2],
      ],
      HIDE_DARK,
    );
    g.ball(-48, -4, 3, 2.6, GILT, 1);
    g.pipe(
      [
        [-30, -34, 1.6],
        [-20, -38, 1.6],
      ],
      GILT,
    );
    g.pipe(
      [
        [-24, -38, 1.8],
        [-21, -45, 1.6],
      ],
      GILT,
    );
    g.ball(-20, -47, 2.6, 2.6, GILT);

    // ── Mail at the neck. ──
    g.ball(-1, -82, 15, 8, MAILLE);

    // ── The right arm, resting on his thigh. ──
    g.pipe(
      [
        [26, -64, 8],
        [36, -45, 7.2],
      ],
      lames(STEEL, 50, 'u', 0.2),
    );
    g.pipe(
      [
        [36, -45, 7],
        [27, -29, 5.8],
      ],
      STEEL,
    );
    g.ball(36, -45, 7.8, 7.8, STEEL_BRIGHT);
    g.ball(26, -27, 6.4, 5.8, HIDE);

    // ── Pauldrons, broad as a barn door. ──
    g.ball(-25, -70, 14.5, 12.5, lames(STEEL_BRIGHT, 6.5, 'v', 0.1), -0.25, 10);
    g.ball(25, -70, 14.5, 12.5, lames(STEEL_BRIGHT, 6.5, 'v', 0.1), 0.25, 10);
    this.body = g.cut();

    // ── The helm: a plain rounded skull with a rolled, riveted rim. ──
    g.ball(-1, -99, 17.5, 19, STEEL, 0, 15, 0);
    for (let x = -15; x <= 15; x++) {
      const y = -99 + 13 + Math.sqrt(Math.max(0, 1 - (x / 17.5) ** 2)) * 4;
      g.tint(-1 + x, y, P.ink, 0.4);
      if ((x + 15) % 5 === 2) g.tint(-1 + x, y - 2, GILT_SKY[4], 0.9);
    }
    this.head = g.cut();
  }

  draw(out: PixelBuffer, t: number, I: number): void {
    const pl = this.plan(t);
    const { sp, stage: g } = this;
    const bob = Math.round(osc(t, 8, 0.4) * 0.6);

    // The stick rises from the hands hidden in front of him, past his left shoulder.
    const [hfx, hfy] = sp.F(-10, -58);
    drawStick(out, t, hfx, hfy, pl, I, 1, 7);

    g.begin(I, -70);
    this.body.blit(g.px, I, 0, 0);
    const hdx = Math.round(pl.turn * 2);
    const hdy = bob + Math.round(pl.nod);
    this.head.blit(g.px, I, hdx, hdy);
    // The comb down the back of the helm slides round as he turns his head.
    const hx = -1 + hdx;
    const hy = -99 + hdy;
    for (let y = -17; y <= 12; y++) {
      const bulge = Math.sqrt(Math.max(0, 1 - (y / 19) ** 2));
      const x = Math.round(hx + pl.turn * (2 + bulge * 5));
      g.tint(x, hy + y, 0xffffffff, 0.3);
      g.tint(x + 1, hy + y, P.ink, 0.22);
    }
    // When he looks round, the edge of the visor shows.
    if (Math.abs(pl.turn) > 0.35) {
      const sd = Math.sign(pl.turn);
      for (let i = 0; i <= 8; i++) g.tint(hx + sd * (15 - Math.round(i * 0.4)), hy - 2 + i, P.visor, 0.7);
    }

    // The fire is beyond him: it finds every edge.
    const k = clamp(0.5 + 0.4 * I);
    g.finish(out, [
      [0, -1, k],
      [-1, 0, k * 0.7],
      [1, 0, k * 0.7],
    ]);
  }
}

/* ────────────────────────────────────────────────────────────────────────
 * Choreography. Each plan is a pure function of loop time.
 * ──────────────────────────────────────────────────────────────────────── */

/** Interpolate between waypoints by an eased keyframe track of indices. */
function path(keys: ReadonlyArray<readonly [number, number]>, pts: readonly XY[], t: number): [number, number] {
  const f = track(keys, t);
  const i = Math.min(pts.length - 2, Math.floor(f));
  const k = f - i;
  return [lerp(pts[i][0], pts[i + 1][0], k), lerp(pts[i][1], pts[i + 1][1], k)];
}

/** A lazy wobble round a resting point: the stick is being turned. */
function turning(t: number, at: XY, seed: number): [number, number] {
  return [at[0] + osc(t, 8, seed) * 1.4, at[1] + osc(t, 6, seed + 0.3) * 1];
}

/** Everyone jumps when the oven belches: a quick recoil that settles. */
function startle(t: number, amount: number): number {
  const d = since(t, HICCUP + 0.1);
  return d < 3 ? amount * Math.exp(-d * 1.5) * Math.min(1, d / 0.12) : 0;
}

/* The knight on the left toasts one, eats it, and takes another from the pile. */
const EAT = { pull: 5, blow: 6.6, bite: 8, chew: 8.2, done: 11, stab: 12.6, back: 14.6 } as const;

export function eaterPlan(t: number): Plan {
  const rest = turning(t, TIPS.left, 0.1);
  const mouthAt: XY = [KNIGHTS.left.x + 31, KNIGHTS.left.y - 87];
  const pile: XY = [KNIGHTS.left.x + 62, KNIGHTS.left.y + 22];
  const tip = path(
    [
      [0, 0],
      [EAT.pull, 0],
      [EAT.blow, 1],
      [EAT.done, 1],
      [EAT.stab, 2],
      [EAT.stab + 0.3, 2],
      [EAT.back, 3],
      [32, 3],
    ],
    [rest, mouthAt, pile, rest, rest],
    t,
  );
  const jump = startle(t, 1);
  tip[1] -= jump * 9;
  const eating = t > EAT.blow && t < EAT.done;
  const has = t < EAT.bite || t >= EAT.stab;
  // A fresh one goes on at the stab and toasts for the rest of the loop and round into the next.
  const cooking = since(t, EAT.back);
  const blowing = t > EAT.blow && t < EAT.bite && fract((t - EAT.blow) * 1.6) < 0.5;
  const chewing = t >= EAT.chew && t < EAT.done && fract((t - EAT.chew) * 2.4) < 0.5;
  return {
    tip,
    toast: t >= EAT.stab && t < EAT.back ? 0 : clamp(cooking / (32 - EAT.back + EAT.pull)) * 0.95,
    marsh: has ? 'raw' : 'none',
    lean: -jump * 0.16 + (eating ? 0.05 : 0) + smoothstep(EAT.done, EAT.stab, t) * smoothstep(EAT.back, EAT.stab, t) * 0.22,
    nod: (chewing ? 1 : 0) + (t > EAT.done && t < EAT.back ? bump((t - EAT.done) / (EAT.back - EAT.done)) * 3 : 0),
    turn: 0,
    mouth: blowing || chewing || jump > 0.3 ? 1 : 0,
    eyes: jump > 0.12 || (t > EAT.done && t < EAT.back) ? 1 : 0,
  };
}

/*
 * The knight on the right is warm, fed and nodding off. His marshmallow sinks
 * into the coals and catches; the belch wakes him; he waves it out, regards
 * the cinder, and starts again.
 */
const DOZE = { catch: 18.4, out: 24.6, look: 25.4, sigh: 27.6, stab: 29.4, back: 31.4 } as const;

export function dozerPlan(t: number): Plan {
  const rest = turning(t, TIPS.right, 0.6);
  // Nodding off: the head sinks, jerks up, sinks further.
  const sink = track(
    [
      [0, 0],
      [5.2, 0.55],
      [5.6, 0.1],
      [11.4, 0.8],
      [11.9, 0.25],
      [HICCUP, 1],
      [HICCUP + 0.25, 0],
      [32, 0],
    ],
    t,
  );
  const awake = since(t, HICCUP + 0.1);
  const jump = startle(t, 1);
  const sunk: XY = [rest[0] - 6, rest[1] + 24];
  const face: XY = [KNIGHTS.right.x - 62, KNIGHTS.right.y - 92];
  const pile: XY = [KNIGHTS.right.x - 84, KNIGHTS.right.y + 12];
  let tip: [number, number];
  if (t < HICCUP + 0.1) tip = [lerp(rest[0], sunk[0], sink), lerp(rest[1], sunk[1], sink)];
  else {
    tip = path(
      [
        [HICCUP + 0.1, 0],
        [HICCUP + 0.5, 1],
        [DOZE.out, 1],
        [DOZE.look, 2],
        [DOZE.sigh, 2],
        [DOZE.stab, 3],
        [DOZE.stab + 0.3, 3],
        [DOZE.back, 4],
        [32, 4],
      ],
      [sunk, [rest[0] + 60, rest[1] - 44], face, pile, [TIPS.right[0], TIPS.right[1]], [TIPS.right[0], TIPS.right[1]]],
      t,
    );
    // Flapping it about to put it out.
    if (t < DOZE.out) {
      const k = smoothstep(HICCUP + 0.4, HICCUP + 0.9, t) * smoothstep(DOZE.out, DOZE.out - 0.8, t);
      tip[0] += Math.sin(awake * 13) * 11 * k;
      tip[1] += Math.cos(awake * 26) * 5 * k;
    }
  }
  // Blend the last waypoint back onto the wobbling rest point so the seam is clean.
  if (t > DOZE.back - 0.6) {
    const k = smoothstep(DOZE.back - 0.6, 32, t);
    tip[0] = lerp(tip[0], rest[0], k);
    tip[1] = lerp(tip[1], rest[1], k);
  }
  const marshState: Marsh = t >= DOZE.catch && t < DOZE.out ? 'fire' : t >= DOZE.out && t < DOZE.stab ? 'char' : 'raw';
  return {
    tip,
    toast: t >= DOZE.stab && t < DOZE.back ? 0 : clamp(since(t, DOZE.back) / (32 - DOZE.back + DOZE.catch)),
    marsh: marshState,
    lean: sink * 0.1 - jump * 0.2 + (t > DOZE.sigh && t < DOZE.back ? bump((t - DOZE.sigh) / (DOZE.back - DOZE.sigh)) * 0.14 : 0),
    nod: sink * 7 + (t > DOZE.look && t < DOZE.stab ? smoothstep(DOZE.sigh - 0.6, DOZE.sigh, t) * smoothstep(DOZE.stab, DOZE.stab - 0.5, t) * 4 : 0),
    turn: 0,
    mouth: 0,
    eyes: 0,
  };
}

/* The one in the middle just watches the fire, and occasionally his friends. */
export function wandererPlan(t: number): Plan {
  const tip = turning(t, TIPS.back, 0.35);
  tip[1] -= startle(t, 1) * 6;
  // He looks left at the eating, and right at the commotion.
  const turn = track(
    [
      [0, 0],
      [6.4, 0],
      [7.4, -1],
      [10.2, -1],
      [11.4, 0],
      [HICCUP + 0.5, 0],
      [HICCUP + 1.3, 1],
      [26.4, 1],
      [28, 0],
      [32, 0],
    ],
    t,
  );
  return { tip, toast: 0.55 + 0.1 * osc(t, 1), marsh: 'raw', lean: 0, nod: -startle(t, 1) * 2, turn, mouth: 0, eyes: 0 };
}

/** The puff when the burning marshmallow is finally blown out. */
export function drawKnightFx(out: PixelBuffer, t: number): void {
  const d = since(t, DOZE.out);
  if (d < 2.2) {
    const tip = dozerPlan(t).tip;
    const one = { ...clock, cyc: (_t: number, _n: number, off = 0) => clamp(d / 2.2 + off * 0.12) };
    drawSmoke(out, one, t, tip[0], tip[1] - 6, { puffs: 4, cycles: 1, rise: 30, drift: 8, r0: 2, r1: 6, color: night(P.smoke), alpha: 0.65, seed: 5 });
  }
}

export function makeKnights(): { eater: Sitter; dozer: Sitter; wanderer: Wanderer } {
  return {
    eater: new Sitter(KNIGHTS.left.x, KNIGHTS.left.y, false, { cape: CLOAK, trim: ENAMEL, plume: null, open: true }, eaterPlan, -0.1),
    dozer: new Sitter(KNIGHTS.right.x, KNIGHTS.right.y, true, { cape: CLOAK_OCHRE, trim: GILT, plume: CORAL, open: false }, dozerPlan, 0.3),
    wanderer: new Wanderer(KNIGHTS.back.x, KNIGHTS.back.y, wandererPlan),
  };
}

