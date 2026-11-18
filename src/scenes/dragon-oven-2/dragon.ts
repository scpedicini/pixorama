import { type Color, mix } from '../../engine/color';
import { bayer } from '../../engine/dither';
import { curve, Mask, type StrokePt } from '../../engine/mask';
import { clamp, fract, smoothstep } from '../../engine/math';
import { noise2 } from '../../engine/rng';
import { ball, blob, only, pipe, type Sample } from './forms';
import { Hearth } from './hearth';
import { Canvas, daylight, type Firelight, type Material, matte, scaly, tone } from './light';
import { BELLY, floorY, H, SHOULDER, W } from './layout';
import { BELLY as BELLY_TONES, CLAW, CORAL, GREEN, HORN, JAW, MOSS, P, PAD, TEAL } from './palette';

/** How far (px) the top of the belly rises on a full breath. */
const HEAVE = 3;
/** The most breath the body is ever given (a full breath plus the hiccup), and the lift that makes. */
const MAX_BREATH = 2;
const MAX_LIFT = HEAVE * MAX_BREATH + 1;

/** How much of the heave reaches a given spot: all of it on the dome, none at the ground. */
export function heaveAt(x: number, y: number): number {
  const across = 0.55 + 0.45 * Math.exp(-(((x - 400) / 170) ** 2));
  const up = clamp((floorY(x) - 12 - y) / 150);
  return HEAVE * across * up * up * (3 - 2 * up);
}

/** The line of the lips: a long, contented smile, curling up at the back. */
function mouthY(x: number): number {
  return 109 - 0.0022 * (x - 228) ** 2 - (x > 250 ? 0.014 * (x - 250) ** 2 : 0);
}

/** Below this line the head is the pale underside of the jaw. */
function jawLine(x: number): number {
  return x >= 142 ? mouthY(x) : 93 + (142 - x) * 0.55;
}

/** Green hide: mostly leaf green, drifting to teal and moss in patches, a different ramp scale by scale. */
function hide(id: number, s: Sample): readonly Color[] {
  const patch = noise2(s.x / 46, s.y / 46, 31) + ((id % 5) - 2) * 0.05;
  return patch > 0.6 ? MOSS : patch < 0.4 ? TEAL : GREEN;
}

/** As `hide`, but scales that sit on a sky-facing edge blush coral, like the reference's crests. */
function crested(id: number, s: Sample): readonly Color[] {
  if (s.k < 0.14 && s.ny < -0.25 && (id & 3) !== 0 && (s.x < 104 || s.x > 300)) return CORAL;
  if (s.k < 0.3 && s.ny < -0.1 && id % 7 === 0 && (s.x < 104 || s.x > 300)) return CORAL;
  return hide(id, s);
}

/**
 * The dragon, asleep on its side with its stomach open to the night.
 * It is painted once as a set of solid forms; each frame the firelight is
 * laid back over a copy and the whole animal is eased upward by its breath.
 */
export class Dragon {
  readonly cv = new Canvas(W, H);
  /** The tail, which curls round in front of the knights. */
  readonly fore = new Canvas(W, H);
  readonly hearth = new Hearth();
  private light!: Firelight;
  private scratch = new Uint32Array(W * H);
  private heave = new Float32Array(W * H);
  /** Every frame pixel the dragon can reach at any point in a breath. */
  private reach: Int32Array;

  constructor() {
    this.paintFarHorn();
    this.paintBody();
    this.paintThigh();
    this.paintFeet();
    this.hearth.paint(this.cv);
    this.paintArm();
    this.paintHead();
    this.paintPaw();
    this.cv.outline(0.62);
    this.hearth.finish(this.cv);
    this.paintTail();
    this.fore.outline(0.62);

    const d = this.cv.buf.data;
    const reach: number[] = [];
    for (let y = 0; y < H; y++)
      for (let x = 0; x < W; x++) {
        const i = y * W + x;
        this.heave[i] = heaveAt(x, y);
        // A pixel shows the dragon if there is dragon at it, or within a full heave below it.
        for (let k = 0; k <= MAX_LIFT && y + k < H; k++)
          if (d[i + k * W]) {
            reach.push(i);
            break;
          }
      }
    this.reach = Int32Array.from(reach);
    this.light = this.cv.seal();
    this.fore.seal();
  }

  /** Is this pixel dragon whatever the breath? (So nothing behind it need be drawn.) */
  hides(i: number): boolean {
    const d = this.cv.buf.data;
    for (let k = 0; k <= MAX_LIFT; k++) if (i + k * W >= d.length || !d[i + k * W]) return false;
    return true;
  }

  /**
   * Composite the dragon into `out`: the daylit painting, the firelight at
   * strength `I`, the burning hearth, then the whole lifted by `b` breaths.
   */
  draw(out: Uint32Array, t: number, b: number, I: number): void {
    const s = this.scratch;
    s.set(this.cv.buf.data);
    this.light.apply(s, I);
    this.hearth.draw(s, t);
    this.hearth.drawBelch(s, W, t);
    const hv = this.heave;
    const reach = this.reach;
    const n = reach.length;
    const lim = s.length;
    b = b < 0 ? 0 : b > MAX_BREATH ? MAX_BREATH : b;
    for (let q = 0; q < n; q++) {
      const i = reach[q];
      const j = i + ((hv[i] * b + 0.5) | 0) * W;
      if (j < lim) {
        const c = s[j];
        if (c !== 0) out[i] = c;
      }
    }
  }

  /* ───────────────────────────── body ───────────────────────────── */

  private paintBody(): void {
    const cv = this.cv;
    const onFloor = (x: number, y: number) => y < floorY(x) + 1;

    // The belly: one great pale dome, banded like a crocodile's.
    const belly = only(ball(BELLY.x, BELLY.y, BELLY.rx, BELLY.ry), onFloor);
    const bands: Material = (s) => {
      let v = daylight(s);
      const bu = fract(s.u / 41 + 0.36);
      // Each band is a soft roll: lit on its sunward flank, creased where it meets the next.
      v += 0.085 * Math.sin(Math.PI * bu) - 0.05 + 0.07 * (0.5 - bu);
      if (bu < 0.045 || bu > 0.965) v -= 0.17;
      // Faint growth lines across each band.
      const ring = fract(s.v / 17 + Math.floor(s.u / 41 + 0.36) * 0.37);
      if (ring < 0.07) v -= 0.045;
      // It tucks under itself where it meets the grass.
      v -= 0.34 * smoothstep(floorY(s.x) - 30, floorY(s.x), s.y);
      return tone(BELLY_TONES, v * 1.06, s.x, s.y, 2.6);
    };
    cv.shade(belly, bands, 1);

    // Back fins along the far-left silhouette, tucked behind the shoulder.
    for (let i = 0; i < 9; i++) {
      const ph = Math.PI * (0.8 + i * 0.075);
      const bx = SHOULDER.x + Math.cos(ph) * (SHOULDER.rx - 3);
      const by = SHOULDER.y + Math.sin(ph) * (SHOULDER.ry - 3);
      this.fin(cv, bx, by, ph + 0.5, 15 + (i % 3) * 3, 9);
    }

    // The shoulder and neck: scaled, rolling away to the left.
    const shoulder = only(ball(SHOULDER.x, SHOULDER.y, SHOULDER.rx, SHOULDER.ry), onFloor);
    const scales = scaly({ sw: 13, sh: 9, pick: crested, rot: 0.25 });
    cv.shade(
      shoulder,
      (s) => {
        // The scales give out raggedly where the hide turns to belly.
        const seam = (s.x - (SHOULDER.x + 56)) / 22 + (noise2(s.x / 16, s.y / 16, 4) - 0.5) * 0.7;
        if (seam > 0.5) return bands(s);
        return scales(s);
      },
      0.8,
    );
    // Under the shoulder, where it meets the grass.
    shoulder.mask.forEach((x, y) => {
      const k = smoothstep(floorY(x) - 22, floorY(x), y) * 0.5;
      if (k > bayer(x, y) * 0.9) cv.put(x, y, mix(cv.buf.get(x, y), P.shade, k * 0.6), 0);
    });
  }

  /** A leaf-shaped fin: coral, lit along its upper edge. */
  private fin(cv: Canvas, bx: number, by: number, ang: number, len: number, wid: number, ramp: readonly Color[] = CORAL): void {
    const dx = Math.cos(ang);
    const dy = Math.sin(ang);
    const px = -dy;
    const py = dx;
    const m = Mask.poly([
      [bx + px * wid * 0.5, by + py * wid * 0.5],
      [bx + dx * len * 0.45 + px * wid * 0.42, by + dy * len * 0.45 + py * wid * 0.42],
      [bx + dx * len, by + dy * len],
      [bx + dx * len * 0.5 - px * wid * 0.3, by + dy * len * 0.5 - py * wid * 0.3],
      [bx - px * wid * 0.5, by - py * wid * 0.5],
    ]);
    cv.flat(m, (x, y) => {
      const along = ((x - bx) * dx + (y - by) * dy) / len;
      const across = ((x - bx) * px + (y - by) * py) / wid;
      // Lit on whichever face looks up at the sky.
      const up = across * (py < 0 ? 1 : -1);
      const rib = fract(along * 3.2 + across * 0.8) < 0.16 ? -0.12 : 0;
      return tone(ramp, 0.5 + up * 0.5 + along * 0.14 + rib, x, y, 4);
    });
  }

  private paintThigh(): void {
    const cv = this.cv;
    // The hind leg flopped over the top of the belly.
    for (let i = 0; i < 5; i++) this.fin(cv, 520 + i * 26, 64 - Math.sin((i / 4) * Math.PI) * 6, -1.25 + i * 0.07, 15, 11);
    const thigh = ball(578, 122, 108, 64, 0.1);
    cv.shadow(thigh.mask, 7, 13, 0.5, 5);
    cv.shade(thigh, scaly({ sw: 17, sh: 12, pick: crested, rot: 0.5 }), 0.7);
    cv.crease(thigh.mask, 0.45);
  }

  private paintFeet(): void {
    const cv = this.cv;
    const small = scaly({ sw: 8, sh: 6, pick: hide, rot: 0.3 });
    const pad = matte(PAD, 2.6, 1.05, 0.04);

    // The upper hind foot, dangling over the belly, sole toward us.
    const ankle = pipe([
      [616, 124, 26],
      [590, 150, 21],
    ]);
    cv.shadow(ankle.mask, 6, 10, 0.45, 4);
    cv.shade(ankle, small, 0.6);
    cv.crease(ankle.mask, 0.4);
    const sole = ball(577, 152, 29, 32, -0.4);
    cv.shadow(sole.mask, 6, 10, 0.5, 4);
    cv.shade(sole, pad, 1);
    cv.crease(sole.mask, 0.4);
    // The big pad in the middle of the sole.
    const heart = ball(582, 160, 15, 16, -0.4, 7);
    cv.shade(heart, matte(PAD, 2.6, 0.95, 0.1), 1);
    cv.crease(heart.mask, 0.28, PAD[0]);
    const toes: Array<[number, number, number, number]> = [
      [552, 141, 10, -2.6],
      [561, 126, 10, -2.2],
      [577, 117, 9.5, -1.8],
      [595, 117, 8.5, -1.35],
    ];
    for (const [x, y, r, a] of toes) {
      this.claw(cv, x + Math.cos(a) * (r - 2), y + Math.sin(a) * (r - 2), a, 13, 3.6, 0.9);
      const toe = ball(x, y, r, r * 0.92, 0, r * 0.7);
      cv.shade(toe, pad, 1);
      cv.crease(toe.mask, 0.34, PAD[0]);
    }

    // The lower hind foot, resting on the grass.
    const shin = pipe([
      [656, 258, 32],
      [606, 266, 25],
    ]);
    cv.shadow(shin.mask, 5, 8, 0.4, 4);
    cv.shade(shin, scaly({ sw: 10, sh: 7, pick: hide, rot: 1.2 }), 0.5);
    cv.crease(shin.mask, 0.4);
    const sole2 = ball(588, 267, 25, 25, 0);
    cv.shade(sole2, pad, 0.8);
    cv.crease(sole2.mask, 0.4);
    const toes2: Array<[number, number, number, number]> = [
      [566, 247, 9, -2.5],
      [558, 261, 9, 3.1],
      [559, 276, 9, 2.85],
      [569, 288, 8, 2.5],
    ];
    for (const [x, y, r, a] of toes2) {
      this.claw(cv, x + Math.cos(a) * (r - 2), y + Math.sin(a) * (r - 2), a, 9, 3, -0.7);
      const toe = ball(x, y, r, r * 0.92, 0, r * 0.7);
      cv.shade(toe, pad, 0.8);
      cv.crease(toe.mask, 0.34, PAD[0]);
    }
  }

  /** A hooked claw from (x, y), heading off at `ang` and curling by `hook`. */
  private claw(cv: Canvas, x: number, y: number, ang: number, len: number, r: number, hook: number): Mask {
    const mx = x + Math.cos(ang) * len * 0.6;
    const my = y + Math.sin(ang) * len * 0.6;
    const ex = x + Math.cos(ang + hook) * len;
    const ey = y + Math.sin(ang + hook) * len;
    const f = pipe(curve(x, y, mx, my, ex, ey, r, 0.7, 6));
    cv.shade(f, matte(CLAW, 4, 1.25, 0.04), 0.8);
    return f.mask;
  }

  /* ───────────────────────────── limbs ───────────────────────────── */

  /** The near forearm, folded up under the chin. */
  private paintArm(): void {
    const cv = this.cv;
    const arm = pipe([
      [156, 258, 24],
      [164, 210, 20],
      [171, 176, 15],
    ]);
    cv.shadow(arm.mask, 6, 8, 0.42, 4);
    cv.shade(arm, scaly({ sw: 9, sh: 7, pick: hide, rot: 0.15 }), 0.6);
    cv.crease(arm.mask, 0.45);
    for (const [x, y, a] of [
      [184, 152, -0.35],
      [187, 160, 0.0],
      [185, 168, 0.35],
    ] as const)
      this.claw(cv, x, y, a, 12, 3.2, 0.9);
    const hand = ball(176, 161, 14, 12, -0.2);
    cv.shade(hand, scaly({ sw: 6, sh: 5, pick: hide, rot: -1.2 }), 0.6);
    cv.crease(hand.mask, 0.4);
  }

  /** The other hand, hung over the top of the belly, just above the warmth. */
  private paintPaw(): void {
    const cv = this.cv;
    const fingers: Array<[number, number, number, number]> = [
      [281, 94, 277, 108],
      [294, 97, 292, 113],
      [307, 97, 308, 113],
      [320, 94, 323, 107],
    ];
    const hand = ball(300, 88, 28, 11, 0.03, 16);
    cv.shadow(hand.mask, 5, 9, 0.45, 4);
    const skin = scaly({ sw: 6.5, sh: 5.5, pick: hide });
    for (const [x0, y0, x1, y1] of fingers) {
      const f = pipe([
        [x0, y0, 7],
        [x1, y1, 5.4],
      ]);
      cv.shadow(f.mask, 4, 7, 0.4, 3);
      cv.shade(f, skin, 1);
      cv.crease(f.mask, 0.4);
    }
    cv.shade(hand, scaly({ sw: 7, sh: 6, pick: hide }), 0.8);
    cv.crease(hand.mask, 0.4);
    fingers.forEach(([x0, y0, x1, y1], i) => {
      const a = Math.atan2(y1 - y0, x1 - x0);
      this.claw(cv, x1 + Math.cos(a) * 3, y1 + Math.sin(a) * 3, a, 15, 3, i < 2 ? 0.2 : -0.2);
    });
  }

  /* ───────────────────────────── head ───────────────────────────── */

  private horn(cv: Canvas, pts: StrokePt[], lift: number): void {
    const f = pipe(pts);
    cv.shade(
      f,
      (s) => {
        // Growth rings: each a small swelling, creased behind.
        const ring = fract(s.u / 6.5);
        const v = daylight(s) + lift + 0.1 * Math.sin(ring * Math.PI) - (ring < 0.16 ? 0.16 : 0) - 0.04;
        return tone(HORN, v * 1.08, s.x, s.y, 4);
      },
      0,
    );
  }

  private paintFarHorn(): void {
    this.horn(this.cv, curve(180, 50, 152, 44, 131, 19, 8, 1.2, 12), -0.1);
  }

  private paintHead(): void {
    const cv = this.cv;
    const all = Mask.ellipse(150, 88, 53, 43)
      .union(Mask.capsule(172, 87, 246, 92, 31, 21))
      .union(Mask.ellipse(253, 79, 12, 10))
      .union(Mask.ellipse(180, 60, 25, 11, 0.16))
      .union(Mask.capsule(138, 112, 246, 108, 23, 13));
    const head = blob(all, 40);

    // Its shadow on the shoulder and belly it is pillowed on.
    cv.shadow(all, 9, 17, 0.6, 7);

    // Fins behind the cheek and down the back of the skull.
    for (let i = 0; i < 6; i++) {
      const ph = Math.PI * (0.78 + i * 0.13);
      this.fin(cv, 150 + Math.cos(ph) * 49, 88 + Math.sin(ph) * 39, ph + 0.35, 17 + (i % 2) * 4, 11);
    }

    const upper = only(head, (x, y) => y + 0.5 <= jawLine(x + 0.5));
    const lower = only(head, (x, y) => y + 0.5 > jawLine(x + 0.5));

    // The pale underside of the jaw, in broad soft plates.
    cv.shade(
      lower,
      (s) => {
        // In the shade of the snout, but full of light bounced up off the belly.
        let v = daylight(s) * 0.62 + 0.3;
        const plate = fract((s.x - s.y * 0.5) / 17);
        v += 0.03 * Math.sin(plate * Math.PI) - (plate < 0.07 ? 0.07 : 0);
        // The upper lip overhangs it.
        v -= 0.16 * smoothstep(4, 0, s.y - jawLine(s.x));
        return tone(JAW, v, s.x, s.y, 2.6);
      },
      0.5,
    );

    // The face: scales that sweep back from the nose, coral over the crown, pink at the nostril.
    const face = scaly({
      sw: 9.5,
      sh: 7,
      rot: 0.9,
      pick: (id, s) => {
        if (s.x > 238 && s.y < 92 && (s.x - 238) / 14 + (88 - s.y) / 30 > 0.6 + ((id % 5) - 2) * 0.12) return PAD;
        if (s.k < 0.2 && s.ny < -0.3 && s.x < 236 && (id & 3) !== 1) return CORAL;
        // A brow of coral plates over the eye.
        if (s.x > 157 && s.x < 206 && s.y > 61 && s.y < 74 + (s.x - 176) * 0.1) return CORAL;
        return hide(id, s);
      },
    });
    cv.shade(upper, face, 0.5);

    // The closed eye: a lid swelling over it, and one long lash line smiling downward.
    const lid = ball(176, 82, 12.5, 8, 0.08, 7);
    cv.shadow(lid.mask, 2, 3, 0.3, 2);
    cv.shade(lid, matte(JAW, 3, 1.0, 0.16), 0.3);
    for (let i = 0; i <= 30; i++) {
      const a = Math.PI * (0.02 + 0.96 * (i / 30));
      const x = Math.round(176 - Math.cos(a) * 12.5);
      const y = Math.round(82.5 + Math.sin(a) * 7.5);
      cv.put(x, y, mix(GREEN[0], P.ink, 0.6), 0);
      if (i > 5 && i < 25) cv.put(x, y + 1, mix(GREEN[0], P.ink, 0.35), 0);
    }
    // Three lashes at its outer corner.
    for (const [x, y] of [[163, 86], [162, 87], [165, 89], [164, 90], [168, 91], [168, 92]] as const) cv.put(x, y, mix(GREEN[0], P.ink, 0.5), 0);
    // The mouth: the lip line, a dimple where it curls, and two teeth that didn't tuck in.
    for (const tx of [236, 247]) {
      const ty = mouthY(tx);
      cv.flat(Mask.poly([[tx - 2.5, ty], [tx + 2.5, ty], [tx + 0.5, ty + 5.5]]), (x) => (x < tx ? P.marsh : mix(P.marsh, P.marshShade, 0.7)), 0.2);
    }
    for (let x = 143; x <= 268; x++) {
      const y = Math.round(mouthY(x + 0.5));
      if (!all.has(x, y)) continue;
      cv.put(x, y, mix(GREEN[0], P.ink, 0.5), 0);
      cv.put(x, y - 1, mix(cv.buf.get(x, y - 1), GREEN[1], 0.5), 0.1);
    }
    for (const [x, y] of [[142, 92], [141, 91], [140, 90], [140, 89], [141, 88]] as const) cv.put(x, y, mix(GREEN[0], P.ink, 0.5), 0);
    cv.put(139, 87, mix(cv.buf.get(139, 87), GREEN[0], 0.5), 0);

    // The nostril.
    cv.flat(Mask.ellipse(256, 78, 3.2, 2.2, 0.5), mix(PAD[0], P.ink, 0.5));
    cv.put(254, 75, PAD[5], 0);
    cv.put(255, 75, PAD[5], 0);

    // The near horn, sweeping back from the crown.
    const near = curve(132, 60, 86, 66, 46, 28, 10, 1.4, 16);
    cv.shadow(Mask.stroke(near), 3, 6, 0.5, 2);
    this.horn(cv, near, 0.03);
    cv.crease(Mask.stroke(near), 0.5);
  }

  /* ───────────────────────────── tail ───────────────────────────── */

  /** The tail comes round from behind and lies across the bottom-right corner, nearest the lens. */
  private paintTail(): void {
    const cv = this.fore;
    const spine: StrokePt[] = [
      [676, 286, 30],
      [628, 326, 31],
      [566, 352, 28],
      [498, 372, 22],
      [440, 388, 15],
    ];
    const tail = pipe(spine);
    const scales = scaly({ sw: 12, sh: 9, pick: hide, rot: 0.9, lift: 0.02 });
    cv.shade(
      tail,
      (s) => {
        // Belly-side up: pale bands on the inside of the curl, scales outside, a coral keel between.
        const side = s.v + Math.sin(s.u / 7) * 1.5;
        if (side > 6) return scales(s);
        if (side > -3) {
          const scute = fract(s.u / 15);
          return tone(CORAL, daylight(s) + 0.06 + 0.12 * Math.sin(scute * Math.PI) - (scute < 0.12 ? 0.22 : 0), s.x, s.y, 4);
        }
        const band = fract(s.u / 13);
        return tone(BELLY_TONES, daylight(s) * 1.05 + 0.08 * Math.sin(band * Math.PI) - (band < 0.1 ? 0.16 : 0) - 0.03, s.x, s.y, 3);
      },
      0,
    );
  }
}

