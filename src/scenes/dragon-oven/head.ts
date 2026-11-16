import type { PixelBuffer } from '../../engine/buffer';
import { mix } from '../../engine/color';
import { curve, Mask, outline, type Pt, type StrokePt } from '../../engine/mask';
import { bump, lerp, smoothstep, track } from '../../engine/math';
import { rand } from '../../engine/rng';
import { drawSmoke } from '../../fx/smoke';
import { inTorso, LitLayer } from './dragon';
import { Glow } from './glow';
import { HEAD, NECK_ROOT, W } from './layout';
import { P, PLATE, RAMPS, SCALE } from './palette';
import { scaleAt } from './shade';
import { breath, BREATHS, clock, cyc, OFFER, since } from './timing';

export interface HeadPose {
  /** Skull centre. */
  x: number;
  y: number;
  /** 0 shut … 1 wide. */
  jaw: number;
  /** 0..1 along the neck from head to chest: where the swallowed marshmallow is; <0 for none. */
  gulp: number;
  /** 0 open, 1 shut, 2 contented (closed, smiling). */
  lid: number;
}

interface Rendered {
  layer: LitLayer;
  glow: Glow;
  /** Where the eye and nostril ended up (frame coords). */
  eye: { x: number; y: number };
  nostril: { x: number; y: number };
}

/** Head scale. */
const HS = 1.32;

const HORN = [mix(RAMPS.horn.lo, P.ink, 0.3), RAMPS.horn.lo, RAMPS.horn.mid, RAMPS.horn.hi] as const;

/** Rotate local point p about pivot c by angle a. */
function rot(p: Pt, c: Pt, a: number): Pt {
  const s = Math.sin(a);
  const k = Math.cos(a);
  const dx = p[0] - c[0];
  const dy = p[1] - c[1];
  return [c[0] + dx * k - dy * s, c[1] + dx * s + dy * k];
}

/**
 * The dragon's neck and head. Shading the head through the distance field
 * is too slow to repeat every frame, but the head only ever takes a few dozen
 * distinct poses (positions are whole pixels, the jaw a handful of steps),
 * so each pose is painted once on first use and kept.
 */
export class Head {
  private cache = new Map<string, Rendered>();

  /** Where the head is and what it's doing at loop time t. */
  pose(t: number): HeadPose {
    const b = breath(t);
    const tt = clock.wrap(t);
    // Lean down to the offered marshmallow, then back up to chew.
    const down = track(
      [
        [0, 0],
        [OFFER.reach + 0.8, 0],
        [OFFER.reach + 3.2, 1],
        [OFFER.snap + 0.2, 1],
        [OFFER.snap + 1.9, 0.12],
        [OFFER.gulp + 1.4, 0],
        [32, 0],
      ],
      tt,
    );
    const idleX = Math.sin(cyc(t, 2) * Math.PI * 2) * 1.5;
    // At full stretch the mouth meets the offered marshmallow.
    const x = lerp(HEAD.x + idleX, HEAD.x + 37, down);
    const y = lerp(HEAD.y - b * 2, HEAD.y + 49, down);
    // Jaw: opens as it nears the marshmallow, snaps shut, then chews.
    let jaw = smoothstep(OFFER.snap - 1.6, OFFER.snap - 0.5, tt) * (1 - smoothstep(OFFER.snap - 0.08, OFFER.snap + 0.02, tt));
    const chew = since(t, OFFER.snap + 0.3);
    if (chew < 1.6) jaw = Math.max(jaw, 0.3 * bump((chew * 2.5) % 1));
    // The lump in the throat runs down the neck before the belly roars.
    const g = since(t, OFFER.gulp - 0.5);
    const gulp = g < 1.3 ? g / 1.3 : -1;
    const happy = since(t, OFFER.flare + 0.3);
    let lid = happy < 3.2 ? 2 : 0;
    if (lid === 0 && blink(t)) lid = 1;
    return { x: Math.round(x), y: Math.round(y), jaw: Math.round(jaw * 4) / 4, gulp: gulp < 0 ? -1 : Math.round(gulp * 8) / 8, lid };
  }

  draw(out: PixelBuffer, t: number, strength: number): void {
    const p = this.pose(t);
    const r = this.render(p);
    out.blit(r.layer.buf, r.layer.ox, r.layer.oy);
    r.glow.apply(out, strength);
    this.drawEye(out, t, r, p);
  }

  /** The eye: amber, slit-pupilled, with a glint that brightens when the belly roars. */
  private drawEye(out: PixelBuffer, t: number, r: Rendered, p: HeadPose): void {
    const { x, y } = r.eye;
    const lid = P.ink;
    if (p.lid === 2) {
      // Contented: a closed, upturned crescent.
      out.set(x - 2, y + 1, lid);
      out.set(x - 1, y, lid);
      out.set(x, y, lid);
      out.set(x + 1, y, lid);
      out.set(x + 2, y + 1, lid);
      return;
    }
    if (p.lid === 1) {
      for (let i = -2; i <= 2; i++) out.set(x + i, y + 1, lid);
      return;
    }
    const pulse = 0.5 + 0.5 * breath(t);
    const iris = mix(P.eye, P.eyeHot, 0.25 * pulse);
    for (let i = -2; i <= 2; i++) {
      out.set(x + i, y, iris);
      if (Math.abs(i) < 2) out.set(x + i, y + 1, mix(iris, P.fire3, 0.4));
      if (Math.abs(i) < 2) out.set(x + i, y - 1, mix(iris, P.eyeHot, 0.3));
    }
    // The slit looks down and a little forward, at the knights.
    out.set(x - 1, y, P.pupil);
    out.set(x - 1, y + 1, P.pupil);
    out.set(x - 1, y - 1, mix(P.pupil, iris, 0.4));
    out.set(x + 1, y - 1, P.eyeHot);
    // Heavy upper lid line.
    for (let i = -3; i <= 2; i++) out.set(x + i, y - 2, lid);
  }

  /** Smoke curling from the nostrils on every out-breath. */
  drawBreath(out: PixelBuffer, t: number): void {
    const p = this.pose(t);
    const r = this.render(p);
    const ph = cyc(t, BREATHS);
    const exhale = smoothstep(0.55, 0.7, ph) * (1 - smoothstep(0.92, 1, ph));
    const content = since(t, OFFER.flare + 0.6) < 3 ? 1 : 0;
    const a = Math.max(exhale * 0.45, content * 0.6);
    if (a <= 0.02) return;
    drawSmoke(out, clock, t, r.nostril.x - 2, r.nostril.y - 1, { puffs: 7, cycles: 16, rise: 22, drift: -14, r0: 0.8, r1: 4, color: P.smoke, alpha: a, seed: 4 });
  }

  render(p: HeadPose): Rendered {
    const key = `${p.x},${p.y},${p.jaw},${p.gulp}`;
    const hit = this.cache.get(key);
    if (hit) return hit;
    const r = this.paint(p);
    this.cache.set(key, r);
    return r;
  }

  private paint(p: HeadPose): Rendered {
    const ox = Math.min(p.x - 76, 130);
    const oy = p.y - 64;
    const L = new LitLayer(Math.max(NECK_ROOT.x + 40, p.x + 70) - ox, NECK_ROOT.y + 40 - oy, ox, oy);
    // The head is authored at 1:1 and drawn a third larger.
    const X = (x: number) => p.x + x * HS;
    const Y = (y: number) => p.y + y * HS;
    const pt = (q: Pt): Pt => [X(q[0]), Y(q[1])];
    const poly = (pts: readonly Pt[]) => Mask.poly(pts.map(pt));

    // ── Neck: a thick curve from the chest to the back of the skull. ──
    const nx = p.x + 18;
    const ny = p.y + 10;
    const cx = (NECK_ROOT.x + nx) / 2 + 6;
    const cy = Math.min(NECK_ROOT.y, ny) - 16;
    const spine: StrokePt[] = curve(NECK_ROOT.x, NECK_ROOT.y, cx, cy, nx, ny, 27, 19, 14);
    if (p.gulp >= 0) {
      // A bulge rides down the throat.
      const at = Math.round((1 - p.gulp) * (spine.length - 1));
      for (let i = 0; i < spine.length; i++) {
        const k = Math.max(0, 1 - Math.abs(i - at) / 1.6);
        spine[i] = [spine[i][0], spine[i][1] + k * 2, spine[i][2] + k * 3.5];
      }
    }
    // Spines along the top of the neck, then the neck itself over their roots.
    for (let i = 2; i < spine.length - 1; i += 2) {
      const [sx, sy, sr] = spine[i];
      const [px, py] = spine[i - 1];
      const a = Math.atan2(sy - py, sx - px) + Math.PI / 2;
      const bx = sx + Math.cos(a) * sr * 0.85;
      const by = sy + Math.sin(a) * sr * 0.85;
      const tx = bx + Math.cos(a) * 9 + 3;
      const ty = by + Math.sin(a) * 9;
      L.flat(Mask.poly([[bx - 4, by], [bx + 4, by + 1], [tx, ty]]), (qx) => (qx < tx ? mix(SCALE[4], P.sky3, 0.2) : SCALE[1]));
    }
    const neck = Mask.stroke(spine);
    L.shade(neck, {
      ramp: SCALE,
      depth: 14,
      ambient: 0.18,
      warmth: 1.3,
      rim: 0.5,
      rampAt: (_x, _y, n) => (n.ny > 0.25 && n.nx < 0.5 ? PLATE : SCALE),
      pattern: (x, y, n) => {
        // The throat (underside, facing down toward the coals) is plated.
        if (n.ny > 0.25 && n.nx < 0.5) {
          const s = Math.round((x * 0.55 + y * 0.84) / 4.2);
          return (x * 0.55 + y * 0.84) / 4.2 - s > 0.32 ? -1.4 : 0.4;
        }
        return scaleAt(x, y, 6, 4);
      },
    });
    // ── Far horn, behind the skull. ──
    L.shade(Mask.stroke(curve(X(-4), Y(-12), X(-2), Y(-38), X(20), Y(-38), 4 * HS, 1.2, 10)), { ramp: HORN, depth: 2, scales: null, ambient: 0.2, warmth: 0.8, rim: 0.3 });

    // ── Cheek frill: three spines with skin between, swept back. ──
    const frill: Pt[] = [[8, 2], [34, -10], [26, 0], [38, 6], [26, 10], [32, 20], [6, 14]];
    L.shade(poly(frill), {
      ramp: SCALE,
      depth: 3,
      ambient: 0.2,
      warmth: 1.2,
      pattern: (x, y) => {
        const lx = x - X(8);
        const ly = y - Y(6);
        const a = Math.atan2(ly, lx);
        return Math.abs(Math.sin(a * 5)) < 0.25 ? 0.9 : -0.3;
      },
    });

    // ── Skull and upper snout. ──
    const skull = Mask.ellipse(X(0), Y(0), 20 * HS, 16 * HS).union(
      poly([
        [-4, -12],
        [-28, -7],
        [-43, -2],
        [-50, 4],
        [-48, 9],
        [-30, 11],
        [-2, 12],
      ]),
    );
    L.shade(skull, { ramp: SCALE, depth: 9, scales: [4, 3], ambient: 0.2, warmth: 1.2, rim: 0.6 });

    // ── Mouth and lower jaw, hinged under the ear. ──
    const hinge: Pt = [6, 8];
    const ang = -p.jaw * 0.34;
    const jawLocal: Pt[] = [
      [6, 4],
      [-28, 9],
      [-44, 10],
      [-46, 13],
      [-30, 18],
      [-4, 19],
      [10, 12],
    ];
    const jawPts = jawLocal.map((q) => rot(q, hinge, ang));
    if (p.jaw > 0) {
      const lip = rot([-44, 11], hinge, ang);
      L.flat(poly([[4, 8], [-46, 9], lip, [-28, lip[1] - 2], [2, 14]]), (_x, y) => (y > Y(10) + p.jaw * 6 ? P.tongue : P.mouth), 0);
      // Teeth along both jaws.
      for (let i = 0; i < 5; i++) {
        const tx = -42 + i * 7;
        L.flat(Mask.rect(X(tx), Y(10), 1, 2), P.teeth, 0.4);
        const b = rot([tx + 2, 11], hinge, ang);
        L.flat(Mask.rect(X(b[0]), Y(b[1]) - 2, 1, 2), P.teeth, 0.4);
      }
    }
    const jaw = poly(jawPts);
    L.shade(jaw, {
      ramp: PLATE,
      depth: 5,
      ambient: 0.18,
      warmth: 1.5,
      rim: 0,
      pattern: (x, y) => ((x + y * 0.3) % 5 < 1 ? -1 : 0),
    });
    L.crease(jaw, 0.5);
    // A fang over the lip when shut.
    if (p.jaw === 0) {
      L.flat(Mask.rect(X(-36), Y(11), 1, 3), P.teeth, 0.5);
      L.flat(Mask.rect(X(-24), Y(12), 1, 2), P.teeth, 0.5);
    }
    // ── Brow ridge, nose horn, nostril. ──
    const brow = Mask.stroke([
      [X(6), Y(-12), 4.5 * HS],
      [X(-8), Y(-10), 4.5 * HS],
      [X(-22), Y(-7), 3 * HS],
    ]);
    L.shade(brow, { ramp: SCALE, depth: 4, scales: [3, 2], ambient: 0.25, warmth: 0.9, rim: 0.8 });
    L.crease(brow, 0.45);
    L.shade(poly([[-36, -5], [-43, -2], [-42, -11]]), { ramp: HORN, depth: 2, ambient: 0.3, rim: 0.4 });
    L.flat(Mask.ellipse(X(-45), Y(2), 2, 1.4), P.ink, 0.1);
    // Eye socket: a dark almond the eye is drawn into each frame.
    L.flat(Mask.ellipse(X(-14), Y(-3), 4.5, 2.6), P.ink, 0);

    // ── Near horn: a ram's spiral, ringed like a snail shell. ──
    const horn: StrokePt[] = [
      [X(2), Y(-11), 6 * HS],
      [X(10), Y(-26), 5.2 * HS],
      [X(24), Y(-32), 4.4 * HS],
      [X(36), Y(-26), 3.6 * HS],
      [X(38), Y(-14), 3 * HS],
      [X(32), Y(-7), 2.4 * HS],
      [X(25), Y(-10), 1.8 * HS],
      [X(26), Y(-16), 1.1 * HS],
    ];
    const hm = Mask.stroke(horn);
    L.shade(hm, {
      ramp: HORN,
      depth: 3,
      ambient: 0.25,
      warmth: 0.9,
      rim: 0.5,
      pattern: (x, y) => {
        // Growth rings: nearest spine segment, banded along its length.
        let best = Infinity;
        let s = 0;
        for (let i = 0; i < horn.length; i++) {
          const d = Math.hypot(x - horn[i][0], y - horn[i][1]);
          if (d < best) {
            best = d;
            s = i;
          }
        }
        return (s * 3 + Math.floor((x + y) / 3)) % 3 === 0 ? -1 : 0.2;
      },
    });
    L.crease(hm, 0.4);

    outline(L.buf, P.ink, 0.86);
    // Let the neck grow out of the chest: no seam where its root sinks into the body.
    for (let y = 0; y < L.h; y++)
      for (let x = 0; x < L.w; x++) {
        const fx = x + ox;
        const fy = y + oy;
        const d = Math.hypot(fx - NECK_ROOT.x, fy - NECK_ROOT.y);
        if (d < 30 && inTorso(fx + 0.5, fy + 0.5) && inTorso(fx - 2.5, fy + 0.5) && inTorso(fx + 0.5, fy - 2.5)) L.buf.data[y * L.w + x] = 0;
      }
    const glow = new Glow(L.glow, L.buf.data, P.glow, 'add', W, L.w, L.ox, L.oy);
    return { layer: L, glow, eye: { x: X(-14), y: Y(-3) }, nostril: { x: X(-46), y: Y(2) } };
  }
}

/** Slow blinks at hashed moments. */
function blink(t: number): boolean {
  const tt = clock.wrap(t);
  for (let i = 0; i < 5; i++) {
    const at = ((i + 0.2 + rand(i, 31) * 0.6) / 5) * clock.seconds;
    const d = tt - at;
    if (d >= 0 && d < 0.22) return true;
  }
  return false;
}
