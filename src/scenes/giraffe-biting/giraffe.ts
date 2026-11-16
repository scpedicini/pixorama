/**
 * The giraffe: a sprite rebuilt every frame from a pre-shaded body plus
 * tubes (legs, neck, tail) and a head drawn in its own rotating frame. The
 * reticulated coat is a Voronoi net, wrapped around each tube so the patches
 * ride, turn and stretch with the neck.
 */
import { PixelBuffer } from '../../engine/buffer';
import { type Color, mix, TRANSPARENT } from '../../engine/color';
import { Mask } from '../../engine/mask';
import { clamp, lerp, smoothstep } from '../../engine/math';
import { rand } from '../../engine/rng';
import { forNormals, lambert, norm3, tone, type Vec3 } from '../../engine/shade';
import { voronoi } from './cells';
import { GBOX, GY, H, NECK_BASE, SHADOW, W } from './layout';
import { CLOUD_T, CREAM, P, PATCH } from './palette';
import { HEAD_SCALE as HS, MOUTH, type Pose, pose, tailSwing } from './story';
import { cubic, joints, type TubeSample, TubeRaster } from './tube';

/** Toward the sun: right, up, and out of the picture. */
const L: Vec3 = norm3([0.62, -0.52, 0.58]);
const REST_NECK = 112;

/** Coat code: 0 cream net, 1 patch rim, 2..5 patch body (tone variants). */
class Coat {
  readonly data: Uint8Array;
  constructor(
    readonly w: number,
    readonly h: number,
    cell: number,
    line: number,
    seed: number,
  ) {
    this.data = new Uint8Array(w * h);
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        const c = voronoi(x / cell, y / cell, seed, 0.75);
        const px = c.e * cell;
        this.data[y * w + x] = px < line / 2 ? 0 : px < line / 2 + 1 ? 1 : 2 + (c.id % 4);
      }
  }
  at(x: number, y: number): number {
    const i = Math.max(0, Math.min(this.w - 1, Math.round(x)));
    const j = Math.max(0, Math.min(this.h - 1, Math.round(y)));
    return this.data[j * this.w + i];
  }
}

/** Colour for a coat code under light `v` (0..1). */
function coat(code: number, v: number, x: number, y: number): Color {
  if (code === 0) return tone(CREAM, 0.12 + v * 0.88, x, y, 3);
  const k = code === 1 ? -0.1 : (code - 3.5) * 0.05;
  return tone(PATCH, 0.08 + v * 0.86 + k, x, y, 3);
}

export interface Mouth {
  x: number;
  y: number;
  /** Open enough to catch water. */
  open: boolean;
  /** The front of the lower lip, where spills fall from. */
  chinX: number;
  chinY: number;
}

export class Giraffe {
  readonly sprite = new PixelBuffer(GBOX.w, GBOX.h);
  private body = new PixelBuffer(GBOX.w, GBOX.h);
  private raster = new TubeRaster(GBOX.x, GBOX.y, GBOX.w, GBOX.h);
  private neckTex = new Coat(170, 52, 7.5, 1.6, 31);
  private legTex = new Coat(110, 26, 4.2, 1.3, 32);
  private headTex = new Coat(48, 32, 3.6, 1.1, 33);
  private shade = new Uint8Array(W * H);
  private shadeList: number[] = [];
  /** Filled in by `build`. */
  mouth: Mouth = { x: 0, y: 0, open: false, chinX: 0, chinY: 0 };
  /** Neck spine of the current frame (base → head), for the cloud collar. */
  neck: TubeSample[] = [];
  pose!: Pose;

  constructor() {
    this.paintBody();
  }

  /** Bounding box of this frame's pixels, in sprite space. */
  private bx0 = 0;
  private by0 = 0;
  private bx1 = 0;
  private by1 = 0;
  /** Body and legs, painted once per tiptoe height. */
  private stance = new Map<number, { buf: PixelBuffer; box: [number, number, number, number] }>();

  private put(x: number, y: number, c: Color): void {
    x -= GBOX.x;
    y -= GBOX.y;
    if (x < 0 || y < 0 || x >= GBOX.w || y >= GBOX.h) return;
    this.sprite.data[y * GBOX.w + x] = c;
    if (x < this.bx0) this.bx0 = x;
    if (x > this.bx1) this.bx1 = x;
    if (y < this.by0) this.by0 = y;
    if (y > this.by1) this.by1 = y;
  }

  /** Torso, shoulders and haunches: shaded once from their distance field. */
  private paintBody(): void {
    const parts: Mask[] = [
      Mask.ellipse(401, 230, 23, 22),
      Mask.ellipse(410, 214, 14, 10, -0.45),
      Mask.poly([
        [404, 203],
        [468, 220],
        [470, 244],
        [404, 244],
      ]),
      Mask.ellipse(433, 235, 34, 18, 0.12),
      Mask.ellipse(466, 234, 20, 15, 0.12),
      Mask.ellipse(390, 246, 9, 13),
      Mask.ellipse(471, 247, 13, 15, -0.2),
      Mask.ellipse(482, 231, 5, 6),
    ];
    let m = parts[0];
    for (const p of parts.slice(1)) m = m.union(p);
    forNormals(m, 13, (n) => {
      const lam = lambert(n, L);
      const v = 0.18 + 0.82 * lam;
      // The belly and the backs of the legs are pale, with a sparse net.
      const belly = smoothstep(242, 254, n.y + (n.x - 430) * 0.08) * (1 - smoothstep(452, 462, n.x));
      const c = voronoi(n.x / 10.5, n.y / 10.5, 34, 0.75);
      const px = c.e * 10.5;
      let code = px < 0.9 ? 0 : px < 1.9 ? 1 : 2 + (c.id % 4);
      if (belly > 0.5 && (code > 0 || rand(n.x, n.y) < belly)) code = rand(c.id, 2) < 0.7 - belly * 0.6 ? code : 0;
      this.body.set(n.x - GBOX.x, n.y - GBOX.y, coat(code, v, n.x, n.y));
    });
  }

  build(t: number): void {
    const p = pose(t);
    this.pose = p;
    const lift = p.lift;
    const st = this.standing(lift);
    this.sprite.data.set(st.buf.data);
    [this.bx0, this.by0, this.bx1, this.by1] = st.box;
    this.tail(t, lift);

    // ── Neck: from the withers to the back of the skull ──
    const b: [number, number] = [NECK_BASE.x, NECK_BASE.y + lift];
    const j: [number, number] = [p.jx, p.jy];
    const len = Math.hypot(j[0] - b[0], j[1] - b[1]);
    // Near the head the neck rises into the skull from below and behind.
    let ax = b[0] - j[0];
    let ay = b[1] - j[1];
    const al = Math.hypot(ax, ay) || 1;
    const bow = 0.32;
    [ax, ay] = [(ax * Math.cos(bow) - ay * Math.sin(bow)) / al, (ax * Math.sin(bow) + ay * Math.cos(bow)) / al];
    const p1: [number, number] = [b[0] - 0.16 * len * 0.4, b[1] - len * 0.4];
    const p2: [number, number] = [j[0] + ax * len * 0.32, j[1] + ay * len * 0.32];
    const gulps = p.gulps;
    const spine = cubic(b, p1, p2, j, (k) => {
      let r = lerp(13.5, 5.2, k ** 0.6);
      for (const g of gulps) {
        const d = (k - (1 - g)) / 0.05;
        if (Math.abs(d) < 1) r += 2.4 * (1 - d * d);
      }
      return r;
    });
    this.neck = spine;
    this.mane(spine);
    const total = spine[spine.length - 1].u || 1;
    this.raster.draw(spine, (q) => {
      const s = spine[q.i];
      const nx = -s.ty * q.s;
      const ny = s.tx * q.s;
      const nz = Math.sqrt(Math.max(0, 1 - q.s * q.s));
      const lam = Math.max(0, nx * L[0] + ny * L[1] + nz * L[2]);
      const ta = Math.asin(q.s) * s.r;
      const code = this.neckTex.at((q.u / total) * REST_NECK + 4, ta + 26);
      this.put(q.x, q.y, coat(code, 0.16 + 0.84 * lam, q.x, q.y));
    });

    this.head(p, t);

    this.ink();
  }

  private marks = new Int32Array(GBOX.w * GBOX.h);
  private markC = new Uint32Array(GBOX.w * GBOX.h);

  /**
   * Ink the silhouette, and lay the solarised edge (a hard line of sun down
   * the right and along the top of every form), in one pass over the box.
   */
  private ink(): void {
    const { w, h, data } = this.sprite;
    const x0 = Math.max(0, this.bx0 - 1);
    const x1 = Math.min(w - 1, this.bx1 + 1);
    const y0 = Math.max(0, this.by0 - 1);
    const y1 = Math.min(h - 1, this.by1 + 1);
    let n = 0;
    for (let y = y0; y <= y1; y++)
      for (let x = x0; x <= x1; x++) {
        const i = y * w + x;
        const c = data[i];
        const l = x > 0 ? data[i - 1] : 0;
        const r = x < w - 1 ? data[i + 1] : 0;
        const u = y > 0 ? data[i - w] : 0;
        const d = y < h - 1 ? data[i + w] : 0;
        if (c === TRANSPARENT) {
          const nb = l || r || u || d;
          if (nb) {
            this.marks[n] = i;
            this.markC[n++] = mix(nb, P.ink, 0.7);
          }
        } else if (r === TRANSPARENT || u === TRANSPARENT) {
          this.marks[n] = i;
          this.markC[n++] = mix(c, P.sun, r === TRANSPARENT ? 0.5 : 0.28);
        }
      }
    for (let k = 0; k < n; k++) data[this.marks[k]] = this.markC[k];
    this.bx0 = x0;
    this.by0 = y0;
    this.bx1 = x1;
    this.by1 = y1;
  }

  /** Legs and body for one tiptoe height, rendered on first use. */
  private standing(lift: number): { buf: PixelBuffer; box: [number, number, number, number] } {
    const hit = this.stance.get(lift);
    if (hit) return hit;
    this.sprite.clear();
    this.bx0 = GBOX.w;
    this.by0 = GBOX.h;
    this.bx1 = 0;
    this.by1 = 0;
    // Far legs, darker, behind the body; then the body; then the near legs.
    this.leg([[404, 238 + lift], [405, 282], [406, 307], [406, 314]], true, 6);
    this.leg([[456, 238 + lift], [459, 279], [455, 307], [455, 314]], true, 6.5);
    const { data } = this.body;
    for (let y = 0; y < GBOX.h; y++)
      for (let x = 0; x < GBOX.w; x++) {
        const c = data[y * GBOX.w + x];
        if (c) this.put(x + GBOX.x, y + GBOX.y + lift, c);
      }
    this.leg([[388, 238 + lift], [385, 283], [386, 309], [385, 316]], false, 7);
    this.leg([[468, 238 + lift], [474, 279], [469, 309], [468, 316]], false, 7.5);
    const made = { buf: new PixelBuffer(GBOX.w, GBOX.h, this.sprite.data.slice()), box: [this.bx0, this.by0, this.bx1, this.by1] as [number, number, number, number] };
    this.stance.set(lift, made);
    return made;
  }

  private leg(pts: Array<[number, number]>, far: boolean, r0: number): void {
    const s = joints(pts, (k) => (k < 0.45 ? lerp(r0, 2.6, k / 0.45) : k < 0.88 ? lerp(2.6, 2.1, (k - 0.45) / 0.43) : 2.7));
    const total = s[s.length - 1].u;
    const knee = total * 0.48;
    this.raster.draw(s, (q) => {
      const sm = s[q.i];
      const nx = -sm.ty * q.s;
      const ny = sm.tx * q.s;
      const nz = Math.sqrt(Math.max(0, 1 - q.s * q.s));
      let v = 0.16 + 0.84 * Math.max(0, nx * L[0] + ny * L[1] + nz * L[2]);
      if (far) v *= 0.62;
      // Patches shrink down the leg and give out below the knee.
      let code = this.legTex.at(q.u, Math.asin(q.s) * sm.r + 13);
      if (q.u > knee && (q.u > knee + 10 || rand(q.x, q.y, 5) < (q.u - knee) / 10)) code = 0;
      let c = coat(code, v, q.x, q.y);
      if (q.u > total - 3.2) c = tone([P.hoof, mix(P.hoof, P.ink, 0.4), mix(P.hoof, CREAM[1], 0.35)], v, q.x, q.y);
      if (far) c = mix(c, P.shadow, 0.12);
      this.put(q.x, q.y, c);
    });
  }

  /** The tail swings like a metronome, tuft and all. */
  private tail(t: number, lift: number): void {
    const sw = tailSwing(t);
    const bx = 485;
    const by = 226 + lift;
    const tip: [number, number] = [bx + 4 + sw * 9, by + 42 - Math.abs(sw) * 3];
    const s = cubic([bx, by], [bx + 5, by + 10], [bx + 4 + sw * 4, by + 26], tip, (k) => lerp(2, 1.1, k), 2);
    this.raster.draw(s, (q) => this.put(q.x, q.y, q.s > 0.2 ? CREAM[1] : PATCH[2]));
    const d = s[s.length - 1];
    const tuft = Mask.ellipse(tip[0] + d.tx * 3, tip[1] + d.ty * 3, 2.4, 5, Math.atan2(d.ty, d.tx) - Math.PI / 2);
    tuft.forEach((x, y) => this.put(x, y, (x + y) % 3 === 0 ? mix(P.tuft, P.mane, 0.5) : P.tuft));
  }

  /** Short, upright mane down the back of the neck. */
  private mane(spine: TubeSample[]): void {
    const pts: Array<[number, number]> = [];
    for (let i = Math.floor(spine.length * 0.06); i < spine.length - 4; i++) {
      const s = spine[i];
      pts.push([s.x - s.ty * (s.r - 0.6), s.y + s.tx * (s.r - 0.6)]);
    }
    if (pts.length < 2) return;
    const m = joints(pts, () => 2.2);
    this.raster.draw(m, (q) => {
      const stripe = Math.floor(q.u / 2.2) % 2 === 0;
      this.put(q.x, q.y, q.s > 0.3 ? (stripe ? P.maneLo : P.mane) : stripe ? P.mane : mix(P.mane, CREAM[2], 0.3));
    });
  }

  /**
   * The head, drawn in its own frame: x runs along the muzzle, y toward the
   * jaw. Parts are ellipsoids; each pixel takes the one it is deepest inside.
   */
  private head(p: Pose, t: number): void {
    const dx = Math.cos(p.ang);
    const dy = Math.sin(p.ang);
    // "Down" in head space (toward the jaw). It faces left, so that's d turned clockwise.
    const Nx = dy;
    const Ny = -dx;
    const S = (lx: number, ly: number): [number, number] => [p.jx + HS * (lx * dx + ly * Nx), p.jy + HS * (lx * dy + ly * Ny)];
    const jawA = p.jaw * 0.62;
    const hinge = [11, 3.4];
    const cj = Math.cos(jawA);
    const sj = Math.sin(jawA);
    // Rotate a jaw point (closed pose) open about the hinge.
    const openJaw = (x: number, y: number): [number, number] => {
      const ux = x - hinge[0];
      const uy = y - hinge[1];
      return [hinge[0] + ux * cj - uy * sj, hinge[1] + ux * sj + uy * cj];
    };
    const MOUTH_LINE = 3.3;
    type Part = { cx: number; cy: number; rx: number; ry: number; kind: 0 | 1 | 2 };
    // kind: 0 coat, 1 pale muzzle, 2 lower jaw (pale)
    const upper: Part[] = [
      { cx: 5.5, cy: -1.2, rx: 8.6, ry: 6.9, kind: 0 },
      { cx: 9.5, cy: 2.2, rx: 6.4, ry: 5, kind: 0 },
      { cx: 15.5, cy: 0.6, rx: 7.4, ry: 4.6, kind: 1 },
      { cx: 21.4, cy: 0.2, rx: 4.6, ry: 4.4, kind: 1 },
    ];
    const jawPart: Part = { cx: 17.5, cy: 3.9, rx: 7.2, ry: 2.3, kind: 2 };

    // Far ear and far ossicone sit behind the skull.
    const earA = lerp(166, 232, p.ear) * (Math.PI / 180);
    const ear = (ox: number, oy: number, far: boolean) => {
      const [bx, by] = S(-0.5 + ox, -3.8 + oy);
      const ex = Math.cos(earA);
      const ey = Math.sin(earA);
      const [tx, ty] = S(-0.5 + ox + ex * 8, -3.8 + oy + ey * 8);
      const m = Mask.capsule(bx, by, tx, ty, 2.5 * HS, 0.7 * HS);
      const [ix, iy] = S(-0.5 + ox + ex * 4.5, -3.8 + oy + ey * 4.5 + 0.6);
      m.forEach((x, y) => {
        const inner = Math.hypot(x + 0.5 - ix, y + 0.5 - iy) < 1.8 * HS;
        let c = inner ? mix(CREAM[2], P.mouth, 0.25) : CREAM[3];
        if (far) c = mix(c, P.shadow, 0.3);
        this.put(x, y, c);
      });
    };
    const ossicone = (ox: number, far: boolean) => {
      const [bx, by] = S(2 + ox, -5.5);
      const [tx, ty] = S(-0.8 + ox, -12);
      Mask.capsule(bx, by, tx, ty, 1.7 * HS, 1.2 * HS).forEach((x, y) => this.put(x, y, far ? mix(CREAM[1], P.shadow, 0.3) : x - tx > 0 ? CREAM[3] : CREAM[1]));
      Mask.ellipse(tx, ty, 1.8 * HS, 1.8 * HS).forEach((x, y) => this.put(x, y, far ? mix(P.tuft, P.shadow, 0.2) : P.tuft));
    };
    ear(2.5, -1.2, true);
    ossicone(2.6, true);

    // Mouth interior first, so lips and jaw sit over it.
    if (p.jaw > 0.04) {
      const [h0, h1] = S(hinge[0], hinge[1]);
      const [a0, a1] = S(25.2, MOUTH_LINE - 0.2);
      const jt = openJaw(24.6, 2.4);
      const [b0, b1] = S(jt[0], jt[1]);
      Mask.poly([
        [h0, h1],
        [a0, a1],
        [b0, b1],
      ]).forEach((x, y) => this.put(x, y, P.mouth));
      // The dark tongue lying in the jaw.
      const tj = openJaw(19, 2.9);
      const [g0, g1] = S(tj[0], tj[1]);
      const ta = Math.atan2(Math.cos(jawA) * dy + Math.sin(jawA) * Ny, Math.cos(jawA) * dx + Math.sin(jawA) * Nx);
      Mask.ellipse(g0, g1, 2.6 * HS, 1.6 * HS, ta).forEach((x, y) => this.put(x, y, P.tongue));
    }

    // Upper head and jaw, per pixel.
    // Only the box the head can reach: from the skull back to the nose tip.
    const [tipX, tipY] = S(27, 1);
    const R = Math.ceil(11 * HS);
    const x0 = Math.floor(Math.min(p.jx, tipX) - R);
    const x1 = Math.ceil(Math.max(p.jx, tipX) + R);
    const y0 = Math.floor(Math.min(p.jy, tipY) - R);
    const y1 = Math.ceil(Math.max(p.jy, tipY) + R);
    for (let y = y0; y <= y1; y++)
      for (let x = x0; x <= x1; x++) {
        const vx = x + 0.5 - p.jx;
        const vy = y + 0.5 - p.jy;
        const lx = (vx * dx + vy * dy) / HS;
        const ly = (vx * Nx + vy * Ny) / HS;
        let best = 0;
        let part: Part | null = null;
        let gx = 0;
        let gy = 0;
        let jawHit = false;
        if (!(lx > hinge[0] - 1 && ly > MOUTH_LINE))
          for (const q of upper) {
            const ux = (lx - q.cx) / q.rx;
            const uy = (ly - q.cy) / q.ry;
            const k = 1 - ux * ux - uy * uy;
            if (k > 0 && k * Math.min(q.rx, q.ry) > best) {
              best = k * Math.min(q.rx, q.ry);
              part = q;
              gx = ux;
              gy = uy;
            }
          }
        // The lower jaw, in its own rotated frame.
        const jx = hinge[0] + (lx - hinge[0]) * cj + (ly - hinge[1]) * sj;
        const jy = hinge[1] - (lx - hinge[0]) * sj + (ly - hinge[1]) * cj;
        if (jy >= MOUTH_LINE - 0.6 || jx < hinge[0]) {
          const ux = (jx - jawPart.cx) / jawPart.rx;
          const uy = (jy - jawPart.cy) / jawPart.ry;
          const k = 1 - ux * ux - uy * uy;
          if (k > 0 && (part === null || jy > MOUTH_LINE)) {
            part = jawPart;
            gx = ux;
            gy = uy;
            jawHit = true;
          }
        }
        if (!part) continue;
        // Normal from the ellipsoid, carried back to screen space.
        const nz = Math.sqrt(Math.max(0, 1 - gx * gx - gy * gy));
        const sx = gx * dx + gy * Nx;
        const sy = gx * dy + gy * Ny;
        const v = 0.2 + 0.8 * Math.max(0, sx * L[0] + sy * L[1] + nz * L[2]);
        let c: Color;
        if (part.kind === 0) {
          const nearEye = (lx - 8.4) ** 2 + (ly + 2.6) ** 2 < 10;
          const code = lx < 13 && !nearEye ? this.headTex.at(lx + 14, ly + 16) : 0;
          c = coat(code === 1 ? 2 : code, v, x, y);
          // Paler around the eye and down the face.
          if (code === 0) c = tone(CREAM, 0.2 + v * 0.8, x, y, 3);
        } else {
          c = tone(CREAM, 0.1 + v * 0.85, x, y, 3);
          if (lx > 19 && ly < 1.5 && part.kind === 1) c = mix(c, PATCH[3], 0.25);
        }
        if (jawHit) c = mix(c, CREAM[1], 0.15);
        this.put(x, y, c);
      }

    // Ink lines: the lip seam when shut, the nostril.
    if (p.jaw < 0.08)
      for (let k = 16; k <= 24.5; k += 0.5) {
        const [x, y] = S(k, MOUTH_LINE - 0.2);
        this.put(Math.floor(x), Math.floor(y), mix(CREAM[0], PATCH[1], 0.4));
      }
    const [nsx, nsy] = S(23.3, -1.2);
    this.put(Math.floor(nsx), Math.floor(nsy), P.nose);
    const [ns2x, ns2y] = S(22.4, -1.6);
    this.put(Math.floor(ns2x), Math.floor(ns2y), P.nose);
    // Lower incisors show when it opens wide.
    if (p.jaw > 0.45) {
      const ta = openJaw(23.6, 2.3);
      const tb = openJaw(22.4, 2.3);
      for (const q of [ta, tb]) {
        const [x, y] = S(q[0], q[1]);
        this.put(Math.floor(x), Math.floor(y), P.tooth);
      }
    }

    ossicone(0, false);
    ear(0, 0, false);
    this.eye(p, S);
    this.tongue(p, S, openJaw, t);
    if (p.fluff > 0) {
      const [cx, cy] = S(25.5, 2.4);
      const r = (2 + 2.6 * p.fluff) * HS;
      Mask.ellipse(cx, cy, r, r * 0.85).forEach((x, y) => {
        const k = clamp(0.55 + ((x - cx) * 0.6 - (y - cy) * 0.8) / (r * 1.6));
        this.put(x, y, tone(CLOUD_T, 0.3 + k * 0.7, x, y, 3));
      });
    }

    // Where water goes in: between the jaws, near the front.
    const [mx, my] = S(MOUTH.x, MOUTH.y);
    const [cx, cy] = S(...openJaw(24.5, 4.5));
    this.mouth = { x: mx, y: my, open: p.jaw > 0.3, chinX: cx, chinY: cy };
  }

  /** Big dark eye with very long lashes (Man Ray's "Larmes" lashes). */
  private eye(p: Pose, S: (lx: number, ly: number) => [number, number]): void {
    const [ex, ey] = S(8.4, -2.6);
    const x = Math.round(ex);
    const y = Math.round(ey);
    const put = (i: number, j: number, c: Color) => this.put(x + i, y + j, c);
    const lash = (i: number, j: number, up: boolean) => {
      // Each lash: two pixels sweeping back and away from the lid.
      const s = up ? -1 : 1;
      put(i, j + s, P.lash);
      put(i + 1, j + 2 * s, P.lash);
    };
    if (p.lid >= 0.95) {
      if (p.happy) {
        put(-2, 0, P.ink);
        put(-1, -1, P.ink);
        put(0, -1, P.ink);
        put(1, -1, P.ink);
        put(2, 0, P.ink);
        lash(-2, -1, true);
        lash(0, -2, true);
        lash(2, -1, true);
      } else {
        for (let i = -2; i <= 2; i++) put(i, 0, P.ink);
        lash(-1, 0, false);
        lash(1, 0, false);
      }
      return;
    }
    // Almond eye: dark iris filling it, a white catchlight that follows the gaze.
    for (let i = -2; i <= 2; i++) put(i, 0, P.eye);
    for (let i = -1; i <= 1; i++) put(i, -1, P.eye);
    for (let i = -1; i <= 1; i++) put(i, 1, P.eye);
    put(-3, 0, mix(P.eye, CREAM[2], 0.5));
    const gx = Math.round(clamp(p.lookX, -1, 1));
    const gy = p.lookY < -0.4 ? -1 : 0;
    put(gx, gy, P.eyeHi);
    put(gx - 1, gy + 1, mix(P.eye, P.eyeHi, 0.3));
    // Heavy lids when drowsy with thirst.
    if (p.lid > 0.3) for (let i = -1; i <= 1; i++) put(i, -1, mix(CREAM[2], PATCH[3], 0.5));
    if (p.lid > 0.5) for (let i = -2; i <= 2; i++) put(i, 0, i === gx ? P.eye : mix(P.eye, CREAM[1], 0.15));
    const top = p.lid > 0.3 ? -1 : -2;
    for (let i = -2; i <= 2; i++) put(i, top, P.ink);
    lash(-2, top, true);
    lash(0, top, true);
    lash(2, top, true);
  }

  private tongue(p: Pose, S: (lx: number, ly: number) => [number, number], openJaw: (x: number, y: number) => [number, number], t: number): void {
    const draw = (pts: Array<[number, number]>, r0: number, r1: number) => {
      const s = joints(pts, (k) => lerp(r0, r1, k) * HS);
      this.raster.draw(s, (q) => this.put(q.x, q.y, q.s < -0.2 ? P.tongueHi : P.tongue));
    };
    if (p.lick >= 0) {
      // Out over the lips and up round the nose.
      const k = p.lick;
      const a = lerp(1.4, -2.2, smoothstep(0.1, 0.8, k));
      const reach = 4.8 * Math.sin(Math.PI * clamp(k * 1.15));
      const [sx, sy] = S(...openJaw(22.5, 3.2));
      const [tx, ty] = S(22.5 + Math.cos(a) * (2 + reach), 0.6 + Math.sin(a) * (2 + reach));
      const [mx, my] = S(25 + reach * 0.4, 1.5);
      draw([[sx, sy], [mx, my], [tx, ty]], 1.4, 0.9);
      return;
    }
    if (p.tongue > 0.05) {
      // Panting: hangs out of the side of the mouth and flops with each breath.
      const [sx, sy] = S(...openJaw(21.5, 3.4));
      const flop = Math.sin(t * Math.PI * 2 * 1.5) * 0.6;
      const l = 4.5 * p.tongue * HS;
      draw(
        [
          [sx, sy],
          [sx - 1.5, sy + l * 0.6],
          [sx - 1 + flop, sy + l],
        ],
        1.5,
        1.1,
      );
    }
  }

  /** Screen y of the top of the giraffe's back at column x (for things that ride on it). */
  backY(x: number): number {
    const { w, data } = this.sprite;
    const i = Math.round(x) - GBOX.x;
    for (let j = 185 - GBOX.y; j < 240 - GBOX.y; j++) if (data[j * w + i] !== TRANSPARENT) return j + GBOX.y;
    return 210;
  }

  /** Cast the sprite onto the ground as a hard, flat silhouette (a rayograph). */
  drawShadow(out: PixelBuffer): void {
    const { w, data } = this.sprite;
    const list = this.shadeList;
    for (let j = this.by0; j <= this.by1; j++) {
      const y = j + GBOX.y;
      const ht = GY - y;
      if (ht < -1) continue;
      const ty = Math.round(GY + Math.max(0, ht) * SHADOW.dy);
      if (ty < 0 || ty >= H) continue;
      const shift = ht * SHADOW.dx;
      for (let i = this.bx0; i <= this.bx1; i++) {
        if (data[j * w + i] === TRANSPARENT) continue;
        const tx = Math.round(i + GBOX.x + shift);
        if (tx < 0 || tx >= W) continue;
        const k = ty * W + tx;
        if (this.shade[k]) continue;
        this.shade[k] = 1;
        list.push(k);
      }
    }
    for (const k of list) {
      out.data[k] = mix(out.data[k], P.shadow, 0.5);
      this.shade[k] = 0;
    }
    list.length = 0;
  }

  drawTo(out: PixelBuffer): void {
    const { w, data } = this.sprite;
    for (let j = this.by0; j <= this.by1; j++) {
      const y = j + GBOX.y;
      if (y < 0 || y >= H) continue;
      for (let i = this.bx0; i <= this.bx1; i++) {
        const c = data[j * w + i];
        if (c !== TRANSPARENT) out.data[y * W + i + GBOX.x] = c;
      }
    }
  }
}
