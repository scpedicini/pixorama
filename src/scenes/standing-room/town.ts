/*
 * The town: a few small buildings in the naive manner (frontal, a little
 * wonky, every roof tile drawn) but set out by the same camera as everything
 * else, so they sit properly among the crowd. Each is painted once into two
 * sprites, the far walls and the near face, which the scene slots into the
 * crowd's far-to-near draw order so people can stand beside a wall as well as
 * in front of it.
 */
import { PixelBuffer } from '../../engine/buffer';
import { type Color, hex, mix } from '../../engine/color';
import { Mask, outline, paint, type Pt } from '../../engine/mask';
import { clamp, lerp, TAU } from '../../engine/math';
import { rand } from '../../engine/rng';
import { drawSmoke } from '../../fx/smoke';
import { bakeFrames, type Frames, shove } from './crowd';
import { type Baked, bake, beginFigure, blitBaked, blob, C0, drawFigure, legLength, line, makeLook, pose, quad, stamp } from './figure';
import { BALLOON, type BuildingSpec, BUILDINGS, CAM_H, H, PERSON, project, SIGN, TREES, W, Z0 } from './layout';
import { P, T, type Tone, tone } from './palette';
import { clock, cyc, osc } from './timing';

interface Crop {
  buf: PixelBuffer;
  x: number;
  y: number;
}

function crop(src: PixelBuffer, tint: Color = 0, k = 0): Crop {
  let xa = src.w;
  let xb = -1;
  let ya = src.h;
  let yb = -1;
  for (let y = 0; y < src.h; y++)
    for (let x = 0; x < src.w; x++)
      if (src.data[y * src.w + x] !== 0) {
        if (x < xa) xa = x;
        if (x > xb) xb = x;
        if (y < ya) ya = y;
        if (y > yb) yb = y;
      }
  if (xb < 0) return { buf: new PixelBuffer(1, 1), x: 0, y: 0 };
  const buf = new PixelBuffer(xb - xa + 1, yb - ya + 1);
  for (let y = ya; y <= yb; y++)
    for (let x = xa; x <= xb; x++) {
      const c = src.data[y * src.w + x];
      buf.data[(y - ya) * buf.w + (x - xa)] = c !== 0 && k > 0 ? mix(c, tint, k) : c;
    }
  return { buf, x: xa, y: ya };
}

type P3 = readonly [number, number, number];

function scr(p: P3): Pt {
  const q = project(p[0], p[1], p[2]);
  return [q.x, q.y];
}

function poly(b: PixelBuffer, pts: readonly P3[], c: Color, edge: Color | false = P.ink): Pt[] {
  const s = pts.map(scr);
  paint(b, Mask.poly(s), c, { ink: false });
  if (edge !== false) for (let i = 0; i < s.length; i++) b.line(s[i][0], s[i][1], s[(i + 1) % s.length][0], s[(i + 1) % s.length][1], edge);
  return s;
}

const mid3 = (a: P3, b: P3, k: number): P3 => [lerp(a[0], b[0], k), lerp(a[1], b[1], k), lerp(a[2], b[2], k)];

/** Rows of tiles across a roof slope: A→B is the eave, D→C the ridge. */
function tiles(b: PixelBuffer, A: P3, B: P3, C: P3, D: P3, c: Color): void {
  const a = scr(A);
  const d = scr(D);
  const bb = scr(B);
  const rows = Math.max(2, Math.round(Math.hypot(a[0] - d[0], a[1] - d[1]) / 3.6));
  const cols = Math.max(2, Math.round(Math.hypot(a[0] - bb[0], a[1] - bb[1]) / 4.5));
  for (let j = 1; j < rows; j++) {
    const p = scr(mid3(A, D, j / rows));
    const q = scr(mid3(B, C, j / rows));
    b.line(p[0], p[1], q[0], q[1], c);
  }
  for (let j = 0; j < rows; j++)
    for (let i = 0; i < cols; i++) {
      const u = (i + (j & 1 ? 0.5 : 0)) / cols;
      if (u <= 0.02 || u >= 0.98) continue;
      const p = scr(mid3(mid3(A, B, u), mid3(D, C, u), j / rows));
      const q = scr(mid3(mid3(A, B, u), mid3(D, C, u), (j + 0.55) / rows));
      b.line(p[0], p[1], q[0], q[1], c);
    }
}

interface Built {
  spec: BuildingSpec;
  back: Crop;
  front: Crop;
  zBack: number;
  zFront: number;
  /** Ridge-sitters: screen anchor and depth. */
  perch: Array<{ x: number; y: number; s: number; Z: number }>;
  chimney?: Pt;
  apex: Pt;
  /** The mill's hub, with the sail length in pixels. */
  hub?: { x: number; y: number; r: number };
  /** The tower's clock. */
  clock?: { x: number; y: number; r: number };
}

function build(spec: BuildingSpec, scratchA: PixelBuffer, scratchB: PixelBuffer): Built {
  const { X, Z, w, d, wall, roof } = spec;
  const wallT = tone(spec.wallC);
  const roofT = tone(spec.roofC);
  const trimT = tone(spec.trimC);
  const mill = spec.kind === 'mill';
  const tower = spec.kind === 'tower';
  const taper = mill ? 0.62 : 1;
  const x0 = X - w / 2;
  const x1 = X + w / 2;
  const zf = Z - d / 2;
  const zb = Z + d / 2;
  const top = wall + roof;
  // Top corners (tapered for the mill).
  const tx0 = X - (w / 2) * taper;
  const tx1 = X + (w / 2) * taper;
  const tzf = Z - (d / 2) * taper;
  const tzb = Z + (d / 2) * taper;
  const e = mill || tower ? 0.004 : 0.014; // eaves
  // Which side wall can the lens see? The one facing the middle of the disc.
  const sideX = X > 0.03 ? x0 : X < -0.03 ? x1 : null;
  const sideTop = sideX === x0 ? tx0 : tx1;
  const sideLit = sideX === x0;
  const sideC = sideLit ? wallT.hi : wallT.lo;

  // ── Far part: the side wall (and its gable) ──
  const A = scratchA;
  A.clear();
  if (sideX !== null) {
    poly(A, [[sideX, 0, zf], [sideX, 0, zb], [sideTop, wall, tzb], [sideTop, wall, tzf]], sideC);
    if (spec.ridge === 'x' && !tower) poly(A, [[sideTop, wall, tzf], [sideTop, wall, tzb], [sideTop, top, Z]], sideC);
    // A side window.
    if (!mill && d > 0.15) {
      const y0 = wall * 0.42;
      const y1 = Math.min(wall * 0.8, y0 + 0.05);
      poly(A, [[sideX, y0, Z - 0.03], [sideX, y0, Z + 0.03], [sideX, y1, Z + 0.03], [sideX, y1, Z - 0.03]], sideLit ? P.window : mix(P.window, P.ochreLo, 0.5));
    }
    if (tower) poly(A, [[sideTop, wall, tzf - e], [sideTop, wall, tzb + e], [X, top, Z]], sideLit ? roofT.hi : roofT.lo);
  }

  // ── Near part: the face, the roof, the trimmings ──
  const B = scratchB;
  B.clear();
  const face = poly(B, [[x0, 0, zf], [x1, 0, zf], [tx1, wall, tzf], [tx0, wall, tzf]], wallT.mid);
  // Brickwork, where the plaster has gone.
  const fw = face[1][0] - face[0][0];
  const fh = face[0][1] - face[3][1];
  for (let i = 0; i < Math.round((fw * fh) / 70); i++) {
    const bx = Math.round(face[0][0] + 2 + rand(i, spec.X * 1000, 1) * (fw - 6) * (mill ? 0.7 : 1) + (mill ? fw * 0.12 : 0));
    const by = Math.round(face[3][1] + 3 + rand(i, spec.X * 1000, 2) * (fh - 6));
    B.set(bx, by, wallT.lo);
    B.set(bx + 1, by, wallT.lo);
  }

  const perch: Built['perch'] = [];
  let chimney: Pt | undefined;
  let apex: Pt = scr([X, top, Z]);
  let hub: Built['hub'];
  let clockAt: Built['clock'];

  const windowAt = (cx: number, y0: number, ww: number, wh: number, shutters: boolean) => {
    poly(B, [[cx - ww / 2, y0, zf], [cx + ww / 2, y0, zf], [cx + ww / 2, y0 + wh, zf], [cx - ww / 2, y0 + wh, zf]], P.window);
    const a = scr([cx, y0, zf]);
    const b2 = scr([cx, y0 + wh, zf]);
    B.line(a[0], a[1], b2[0], b2[1], P.ink);
    const l = scr([cx - ww / 2, y0 + wh / 2, zf]);
    const r = scr([cx + ww / 2, y0 + wh / 2, zf]);
    if (r[0] - l[0] >= 6) B.line(l[0], l[1], r[0], r[1], P.ink);
    if (shutters) {
      poly(B, [[cx - ww / 2 - ww * 0.4, y0, zf], [cx - ww / 2, y0, zf], [cx - ww / 2, y0 + wh, zf], [cx - ww / 2 - ww * 0.4, y0 + wh, zf]], trimT.mid);
      poly(B, [[cx + ww / 2, y0, zf], [cx + ww / 2 + ww * 0.4, y0, zf], [cx + ww / 2 + ww * 0.4, y0 + wh, zf], [cx + ww / 2, y0 + wh, zf]], trimT.mid);
    }
    // A flower box.
    const f0 = scr([cx - ww / 2, y0, zf]);
    const f1 = scr([cx + ww / 2, y0, zf]);
    if (f1[0] - f0[0] >= 5 && shutters) for (let x = Math.round(f0[0]); x <= f1[0]; x++) B.set(x, f0[1] + 1, (x & 1) === 0 ? P.red : P.grass);
  };
  const doorAt = (cx: number, dw: number, dh: number, c: Color) => {
    poly(B, [[cx - dw / 2, 0, zf], [cx + dw / 2, 0, zf], [cx + dw / 2, dh, zf], [cx - dw / 2, dh, zf]], c);
    const k = scr([cx + dw * 0.25, dh * 0.5, zf]);
    B.set(k[0], k[1], P.gilt);
  };

  if (tower) {
    // Belfry, clock, and a spire with a vane.
    poly(B, [[X - w * 0.2, wall * 0.5, zf], [X + w * 0.2, wall * 0.5, zf], [X + w * 0.2, wall * 0.66, zf], [X - w * 0.2, wall * 0.66, zf]], hex('#2a2440'));
    doorAt(X, w * 0.42, 0.07, trimT.lo);
    const c = project(X, wall * 0.83, zf);
    clockAt = { x: Math.round(c.x), y: Math.round(c.y), r: Math.max(3, Math.round(w * 0.33 * c.s)) };
    paint(B, Mask.ellipse(clockAt.x + 0.5, clockAt.y + 0.5, clockAt.r + 1, clockAt.r + 1), P.ink, { ink: false });
    paint(B, Mask.ellipse(clockAt.x + 0.5, clockAt.y + 0.5, clockAt.r, clockAt.r), P.chalk, { ink: false });
    poly(B, [[tx0 - e, wall, tzf - e], [tx1 + e, wall, tzf - e], [X, top, Z]], roofT.mid);
    tiles(B, [tx0 - e, wall, tzf - e], [tx1 + e, wall, tzf - e], [X, top, Z], [X, top, Z], roofT.lo);
    const v = scr([X, top, Z]);
    const v2 = scr([X, top + 0.07, Z]);
    B.line(v[0], v[1], v2[0], v2[1], P.gilt);
    B.line(v[0] - 2, v2[1] + 3, v[0] + 2, v2[1] + 3, P.gilt);
    apex = v;
  } else if (mill) {
    doorAt(X, w * 0.34, 0.07, trimT.mid);
    windowAt(X, wall * 0.5, w * 0.2, 0.035, false);
    // The cap.
    poly(B, [[tx0 - 0.012, wall, tzf], [tx1 + 0.012, wall, tzf], [X, top, tzf]], roofT.mid);
    const h = project(X, wall * 0.88, zf);
    hub = { x: h.x, y: h.y, r: 0.2 * h.s };
  } else {
    const floors = wall > 0.2 ? 2 : 1;
    const fhgt = wall / floors;
    for (let f = 0; f < floors; f++) {
      const y0 = f * fhgt + fhgt * 0.38;
      const wh = Math.min(0.05, fhgt * 0.42);
      const ww = Math.min(0.045, w * 0.2);
      if (f === 0) {
        const dx = spec.ridge === 'x' ? X - w * 0.08 : X;
        doorAt(dx, Math.min(0.045, w * 0.24), Math.min(0.075, wall * 0.72), trimT.lo);
        if (w > 0.2) {
          windowAt(X - w * 0.33, y0, ww, wh, true);
          windowAt(X + w * 0.33, y0, ww, wh, true);
        } else windowAt(X + w * 0.28, y0, ww * 0.8, wh, false);
        if (w <= 0.2) windowAt(X - w * 0.28, y0, ww * 0.8, wh, false);
      } else {
        windowAt(X - w * 0.24, y0, ww, wh, w > 0.16);
        windowAt(X + w * 0.24, y0, ww, wh, w > 0.16);
      }
    }
    if (spec.ridge === 'z') {
      // Gable to the front; the slopes run away from the lens.
      const slope = (xe: number, lit: boolean) => {
        const sgn = xe < X ? -1 : 1;
        const Aq: P3 = [xe + sgn * e, wall - e * 0.6, zf - e];
        const Bq: P3 = [xe + sgn * e, wall - e * 0.6, zb];
        const Cq: P3 = [X, top, zb];
        const Dq: P3 = [X, top, zf - e];
        poly(B, [Aq, Bq, Cq, Dq], lit ? roofT.hi : roofT.lo);
        tiles(B, Aq, Bq, Cq, Dq, lit ? roofT.mid : mix(roofT.lo, P.ink, 0.35));
      };
      // A slope shows if the lens is on its side of the ridge plane.
      const sees = (sgn: number) => -sgn * X * roof + (CAM_H - top) * (w / 2) > 0;
      if (X >= 0) {
        if (sees(1)) slope(x1, false);
        if (sees(-1)) slope(x0, true);
      } else {
        if (sees(-1)) slope(x0, true);
        if (sees(1)) slope(x1, false);
      }
      poly(B, [[x0 - e, wall - e * 0.6, zf - e], [x1 + e, wall - e * 0.6, zf - e], [X, top, zf - e]], wallT.mid);
      // An attic window in the gable.
      const g = project(X, wall + roof * 0.32, zf - e);
      const gr = Math.max(1.5, w * 0.09 * g.s);
      paint(B, Mask.ellipse(g.x, g.y, gr + 1, gr + 1), P.ink, { ink: false });
      paint(B, Mask.ellipse(g.x, g.y, gr, gr), spec.id === 'nave' ? P.starBlue : P.window, { ink: false });
      if (spec.id === 'nave') {
        B.line(g.x - gr, g.y, g.x + gr, g.y, P.ink);
        B.line(g.x, g.y - gr, g.x, g.y + gr, P.ink);
      }
      // Bargeboards in the trim colour.
      const l = scr([x0 - e, wall - e * 0.6, zf - e]);
      const r = scr([x1 + e, wall - e * 0.6, zf - e]);
      const a = scr([X, top, zf - e]);
      B.line(l[0], l[1] - 1, a[0], a[1] + 1, trimT.mid);
      B.line(r[0], r[1] - 1, a[0], a[1] + 1, trimT.mid);
      B.line(l[0], l[1], a[0], a[1], P.ink);
      B.line(r[0], r[1], a[0], a[1], P.ink);
      for (const f of spec.sitters) {
        const q = project(X, top, lerp(zf, zb, f));
        perch.push({ x: q.x, y: q.y + 1, s: q.s, Z: lerp(zf, zb, f) });
      }
      if (spec.chimney !== undefined) {
        const cz = lerp(zf, zb, 0.55);
        const cxw = X + (X >= 0 ? -1 : 1) * w * 0.26;
        chimney = stack(B, cxw, wall + roof * 0.3, top + 0.045, cz, trimT);
      }
    } else {
      // Ridge across; one broad slope faces the lens.
      const Aq: P3 = [x0 - e, wall - e * 0.6, zf - e];
      const Bq: P3 = [x1 + e, wall - e * 0.6, zf - e];
      const Cq: P3 = [x1 + e, top, Z];
      const Dq: P3 = [x0 - e, top, Z];
      if (spec.chimney !== undefined) chimney = stack(B, lerp(x0, x1, spec.chimney), wall + roof * 0.6, top + 0.05, Z + d * 0.1, trimT);
      poly(B, [Aq, Bq, Cq, Dq], roofT.mid);
      tiles(B, Aq, Bq, Cq, Dq, roofT.lo);
      const dl = scr(Dq);
      const dr = scr(Cq);
      B.line(dl[0], dl[1], dr[0], dr[1], P.ink);
      B.line(dl[0], dl[1] + 1, dr[0], dr[1] + 1, roofT.hi);
      for (const f of spec.sitters) {
        const q = project(lerp(x0, x1, f), top, Z);
        perch.push({ x: q.x, y: q.y + 1, s: q.s, Z });
      }
    }
  }
  // A grounding line where the wall meets the turf.
  B.line(face[0][0], face[0][1], face[1][0], face[1][1], mix(wallT.lo, P.ink, 0.5));

  const haze = clamp((Z - 1.6) / 1.9) * 0.16;
  return { spec, back: crop(A, P.haze, haze), front: crop(B, P.haze, haze), zBack: zb, zFront: zf, perch, chimney, apex, hub, clock: clockAt };
}

/** A chimney stack standing up out of a roof; returns the top, for the smoke. */
function stack(b: PixelBuffer, x: number, y0: number, y1: number, z: number, t: Tone): Pt {
  const hw = 0.016;
  poly(b, [[x - hw, y0, z], [x + hw, y0, z], [x + hw, y1, z], [x - hw, y1, z]], t.mid);
  poly(b, [[x - hw - 0.005, y1 - 0.012, z], [x + hw + 0.005, y1 - 0.012, z], [x + hw + 0.005, y1, z], [x - hw - 0.005, y1, z]], t.lo);
  const q = project(x, y1, z);
  return [q.x, q.y - 1];
}

export interface Drawable {
  z: number;
  draw(out: PixelBuffer, t: number): void;
}

// A five-by-seven hand for the sign-painter.
const GLYPHS: Record<string, number[]> = {
  F: [0b11111, 0b10000, 0b10000, 0b11110, 0b10000, 0b10000, 0b10000],
  U: [0b10001, 0b10001, 0b10001, 0b10001, 0b10001, 0b10001, 0b01110],
  L: [0b10000, 0b10000, 0b10000, 0b10000, 0b10000, 0b10000, 0b11111],
};

export class Town {
  private built: Built[];
  private roofFolk = new Map<Built, Array<{ x: number; y: number; f: Frames; seed: number }>>();
  private trees: Array<{ z: number; back: Crop; front: Crop; folk: Array<{ x: number; y: number; f: Frames; seed: number }> }> = [];
  private hugger: Baked;
  private balloonist = makeLook(424242);
  private passenger = makeLook(424243);

  constructor() {
    const a = new PixelBuffer(W, H);
    const b = new PixelBuffer(W, H);
    this.built = BUILDINGS.map((s) => build(s, a, b));
    let seed = 90000;
    for (const bl of this.built) {
      const folk = [];
      for (const p of bl.perch) {
        seed++;
        const look = makeLook(seed);
        const h = Math.max(6, Math.round(PERSON * look.tall * p.s));
        folk.push({ x: p.x, y: p.y, seed, f: bakeFrames(h, look, seed, p.Z, false, 0.8) });
      }
      this.roofFolk.set(bl, folk);
    }
    for (const t of TREES) this.trees.push(this.plantTree(t, a, seed++));

    // Somebody has shinned up the spire and is not coming down.
    const tw = this.built.find((x) => x.spec.kind === 'tower')!;
    const s = project(tw.spec.X, 0, tw.spec.Z).s;
    const hh = Math.round(PERSON * s);
    beginFigure();
    drawFigure(C0, C0, hh, makeLook(31337), pose({ aL: 1.1, aR: 1.1, eL: 1.5, eR: 1.5, lL: 0.5, lR: 0.5, kL: 1.3, kR: 1.3, mouth: 2, eyes: 1, tilt: 0.2 }));
    this.hugger = bake(0, legLength(hh) * 0.5, 0.9, P.haze, 0.08);
  }

  private plantTree(t: { X: number; Z: number; h: number; r: number }, scratch: PixelBuffer, seed: number) {
    const base = project(t.X, 0, t.Z);
    const s = base.s;
    const top = project(t.X, t.h, t.Z);
    const R = t.r * s;
    const leaf = tone('#3f9a4a');
    const bark = tone('#7a5234');
    const ramp = { lo: leaf.lo, mid: leaf.mid, hi: leaf.hi };
    scratch.clear();
    paint(scratch, Mask.rect(base.x - 0.015 * s, top.y, 0.03 * s, base.y - top.y + 1), { lo: bark.lo, mid: bark.mid, hi: bark.hi }, { ink: false });
    const clumps: Array<[number, number, number]> = [[0, 0, 1], [-0.75, 0.3, 0.7], [0.75, 0.25, 0.72], [-0.35, -0.6, 0.72], [0.4, -0.55, 0.7]];
    for (const [dx, dy, k] of clumps) paint(scratch, Mask.ellipse(top.x + dx * R, top.y + dy * R, R * k, R * k * 0.9), ramp, { shadow: 3 });
    for (let i = 0; i < 9; i++) scratch.set(top.x + (rand(seed, i, 1) - 0.5) * R * 2, top.y + (rand(seed, i, 2) - 0.6) * R * 1.4, P.red); // apples
    outline(scratch, P.ink, 0.92);
    const back = crop(scratch);
    // People up in the branches, and a clump of leaves over their legs.
    const folk = [];
    scratch.clear();
    for (let i = 0; i < 3; i++) {
      const fx = top.x + (i - 1) * R * 0.72;
      const fy = top.y + (i === 1 ? -R * 0.45 : R * 0.1);
      const look = makeLook(seed * 31 + i);
      const h = Math.max(6, Math.round(PERSON * look.tall * s));
      folk.push({ x: fx, y: fy + h * 0.35, seed: seed * 31 + i, f: bakeFrames(h, look, seed * 31 + i, t.Z, false, 0.7) });
      paint(scratch, Mask.ellipse(fx, fy + h * 0.3, R * 0.42, R * 0.3), ramp, {});
    }
    outline(scratch, P.ink, 0.6);
    return { z: t.Z, back, front: crop(scratch), folk };
  }

  /** Everything the town adds to the far-to-near draw list. */
  drawables(): Drawable[] {
    const list: Drawable[] = [];
    let chimneys = 0;
    for (const bl of this.built) {
      const smokeSeed = bl.chimney ? ++chimneys : 0;
      list.push({ z: bl.zBack, draw: (out) => out.blit(bl.back.buf, bl.back.x, bl.back.y) });
      list.push({
        z: bl.zFront,
        draw: (out, t) => {
          out.blit(bl.front.buf, bl.front.x, bl.front.y);
          if (bl.hub) this.sails(out, bl.hub, t);
          if (bl.clock) this.hands(out, bl.clock, t);
          if (bl.spec.kind === 'tower') blitBaked(out, this.hugger, bl.apex[0] + Math.round(osc(t, 6) * 0.8), bl.apex[1] + 15);
          // Whoever is up on the ridge, and the smoke from the chimney.
          for (const p of this.roofFolk.get(bl)!) this.perched(out, p, t);
          if (bl.chimney) drawSmoke(out, clock, t, bl.chimney[0], bl.chimney[1], { puffs: 6, cycles: 6, rise: 30, drift: 12, r0: 1.2, r1: 5.5, color: P.smoke, alpha: 0.8, seed: smokeSeed });
        },
      });
    }
    for (const tr of this.trees)
      list.push({
        z: tr.z,
        draw: (out, t) => {
          out.blit(tr.back.buf, tr.back.x, tr.back.y);
          for (const p of tr.folk) this.perched(out, p, t);
          const sway = Math.round(osc(t, 8, tr.z) * 0.6);
          out.blit(tr.front.buf, tr.front.x + sway, tr.front.y);
        },
      });
    list.push({ z: SIGN.Z, draw: (out, t) => this.sign(out, t) });
    list.push({ z: BALLOON.Z, draw: (out, t) => this.balloon(out, t) });
    return list;
  }

  private perched(out: PixelBuffer, p: { x: number; y: number; f: Frames; seed: number }, t: number): void {
    const whim = rand(p.seed, Math.floor(cyc(t, 1, rand(p.seed, 1)) * 16), 2);
    const f = whim < 0.45 ? p.f.up : whim > 0.72 ? p.f.chat : p.f.idle;
    const wob = Math.round(Math.sin(TAU * (cyc(t, 12) + rand(p.seed, 3))) * 0.7);
    blitBaked(out, f, p.x + wob, p.y);
  }

  private sails(out: PixelBuffer, hub: { x: number; y: number; r: number }, t: number): void {
    const th = TAU * cyc(t, 3);
    beginFigure();
    for (let i = 0; i < 4; i++) {
      const a = th + (i * TAU) / 4;
      const ux = Math.cos(a);
      const uy = Math.sin(a);
      const vx = -uy;
      const vy = ux;
      const at = (along: number, across: number): [number, number] => [C0 + (ux * along + vx * across) * hub.r, C0 + (uy * along + vy * across) * hub.r];
      quad([at(0.24, 0.02), at(1, 0.02), at(1, 0.26), at(0.24, 0.2)], i & 1 ? P.paper : P.paperLo);
      for (const k of [0.43, 0.62, 0.81]) {
        const [p0x, p0y] = at(k, 0.02);
        const [p1x, p1y] = at(k, 0.24);
        line(p0x, p0y, p1x, p1y, P.reliefDeep);
      }
      const [tx, ty] = at(1, 0);
      line(C0, C0, tx, ty, P.hullLo);
    }
    blob(C0, C0, 1.6, T.black);
    stamp(out, hub.x, hub.y, 0.85);
  }

  private hands(out: PixelBuffer, c: { x: number; y: number; r: number }, t: number): void {
    // Time is running away with itself: twelve hours a loop.
    const m = TAU * cyc(t, 12);
    const h = TAU * cyc(t, 1);
    out.line(c.x, c.y, c.x + Math.sin(m) * (c.r - 1), c.y - Math.cos(m) * (c.r - 1), P.ink);
    out.line(c.x, c.y, c.x + Math.sin(h) * (c.r - 2.5), c.y - Math.cos(h) * (c.r - 2.5), P.red);
  }

  /** The sign somebody hammered in at the front, while there was still room to swing a hammer. */
  private sign(out: PixelBuffer, t: number): void {
    const r = Math.hypot(SIGN.X, SIGN.Z - Z0);
    const a = Math.atan2(SIGN.Z - Z0, SIGN.X);
    const lean = Math.round((shove(t, r, a) / 0.011) * 1.6);
    const base = project(SIGN.X, 0, SIGN.Z);
    const s = base.s;
    const bw = 31;
    const bh = 13;
    const topY = Math.round(base.y - 0.16 * s);
    const x0 = Math.round(base.x - bw / 2) + lean;
    // Post.
    for (let y = topY + bh; y <= base.y; y++) {
      const k = (base.y - y) / (base.y - topY - bh);
      const px = Math.round(base.x + lean * k);
      out.set(px - 2, y, P.ink);
      out.set(px - 1, y, P.soilHi);
      out.set(px, y, P.soil);
      out.set(px + 1, y, P.ink);
    }
    out.fillRect(x0 - 1, topY - 1, bw + 2, bh + 2, P.ink);
    out.fillRect(x0, topY, bw, bh, P.relief);
    out.fillRect(x0, topY + bh - 2, bw, 2, P.reliefLo);
    out.fillRect(x0 + bw - 1, topY, 1, bh, P.reliefLo);
    out.fillRect(x0, topY, bw, 1, P.reliefHi);
    let gx = x0 + 4;
    for (const ch of 'FULL') {
      const g = GLYPHS[ch];
      for (let row = 0; row < 7; row++) for (let col = 0; col < 5; col++) if (g[row] & (1 << (4 - col))) out.set(gx + col, topY + 3 + row, P.red);
      gx += 6;
    }
  }

  /** The balloon seller has found the only way out that goes up. He is not alone. */
  private balloon(out: PixelBuffer, t: number): void {
    const lift = 0.15 + 0.012 * osc(t, 4);
    const q = project(BALLOON.X + 0.01 * osc(t, 2), lift, BALLOON.Z);
    const h = Math.round(PERSON * 1.04 * q.s);
    const leg = legLength(h);
    const sway = 0.12 * osc(t, 4, 0.2);
    beginFigure();
    // Balloons first, so the strings and the man sit over them.
    const fistX = C0 + 3;
    const cols = [T.balloonR, T.balloonY, T.balloonB, T.balloonR, T.balloonB];
    const pos: Array<[number, number]> = [];
    for (let i = 0; i < 5; i++) {
      const bx = C0 + 3 + (i - 2) * h * 0.42 + Math.sin(TAU * cyc(t, 6, i * 0.17)) * 1.5;
      const by = C0 - h * (1.9 + (i & 1 ? 0.45 : 0) + (i === 2 ? 0.3 : 0)) + Math.cos(TAU * cyc(t, 4, i * 0.3)) * 1.2;
      pos.push([bx, by]);
    }
    for (let i = 0; i < 5; i++) line(fistX, C0 - h * 0.86, pos[i][0], pos[i][1] + h * 0.3, P.chalk);
    for (let i = 0; i < 5; i++) {
      blob(pos[i][0], pos[i][1], h * 0.3, cols[i]);
      line(pos[i][0] - h * 0.1, pos[i][1] - h * 0.14, pos[i][0] - h * 0.1, pos[i][1] - h * 0.1, P.chalk);
    }
    drawFigure(C0, C0 - leg, h, this.balloonist, pose({ rot: sway, aL: 0.5 + 0.3 * osc(t, 8), eL: 0.6, aR: 3.0, eR: 0.1, lL: 0.25 + 0.2 * osc(t, 12), lR: 0.2, kL: 0.4, kR: 0.5 + 0.3 * osc(t, 12, 0.3), mouth: 1, eyes: 1, gaze: -1 }));
    // The passenger has him by the ankle.
    const ax = C0 + Math.sin(sway) * leg * 0.2;
    const ay = C0 + 1;
    const rot = -sway * 1.6 + 0.1 * osc(t, 8, 0.4);
    const h2 = Math.round(h * 0.95);
    const reach = h2 * (0.28 - 0.065 + 0.3 * 1.5 * 0.99);
    drawFigure(ax - Math.sin(rot) * reach, ay + Math.cos(rot) * reach, h2, this.passenger, pose({ rot, aL: 3.0, aR: 3.0, eL: 0.05, eR: 0.05, lL: 0.3 + 0.3 * osc(t, 16), lR: 0.3 - 0.3 * osc(t, 16), kL: 0.7, kR: 0.4, mouth: 2, eyes: 1, stretch: 1.5 }));
    stamp(out, q.x, q.y);
  }
}
