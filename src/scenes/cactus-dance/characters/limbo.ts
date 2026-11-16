import type { PixelBuffer } from '../../../engine/buffer';
import { mix, type Ramp } from '../../../engine/color';
import { clamp, lerp, smoothstep, TAU, track } from '../../../engine/math';
import { Sprite } from '../../../engine/pen';
import { AXIS_U } from '../layout';
import { P, RAMPS, ribOf } from '../palette';
import { beats } from '../timing';
import { blinking, column, face, shadow, SUNWARD, tube } from './kit';

/** Bar height for each of the four passes in a loop: lower every time, then back up. */
const BAR = [30, 24, 19, 15];
const PASS = 16; // beats per pass
const REACH = 43; // the dancer walks from −REACH to +REACH along the ground axis
const TORSO = 25;
/**
 * Half the bar, as a screen vector. The bar recedes steeply into the scene so
 * it crosses the dancer's path (which runs nearly left–right) at a clear angle.
 */
const HALF_BAR = { x: 8, y: -22 };

export interface LimboState {
  /** Position along the walk axis; > 0 is behind the bar. */
  s: number;
  dir: number;
  /** Lean back from upright, radians. */
  lean: number;
  bend: number;
  bar: number;
  /** 0..1 celebration (arms up, the holders bounce). */
  cheer: number;
  step: number;
  shimmy: number;
}

/**
 * Limbo! Two small cacti hold a bamboo pole; a lanky cholla leans back and
 * shimmies under it, the bar lower each time. He goes over and back twice a
 * loop, so he ends where he began.
 */
export class Limbo {
  private dancer = new Sprite(80, 70, 40, 62);
  private holder = new Sprite(40, 46, 20, 40);

  constructor(
    readonly x: number,
    readonly y: number,
  ) {}

  state(t: number): LimboState {
    const B = beats(t);
    const pass = Math.floor(B / PASS) % 4;
    const b = B - Math.floor(B / PASS) * PASS;
    const dir = pass & 1 ? -1 : 1;
    const bar = lerp(BAR[(pass + 3) % 4], BAR[pass], smoothstep(0.2, 1.8, b));
    // Distance along the direction of travel.
    const q = track(
      [[0, -REACH], [2, -REACH], [5, -10], [11.5, 34], [13, 39], [14.5, REACH], [16, REACH]],
      b,
    );
    const hipH = (bend: number) => 13 - 8 * bend;
    const bend = clamp(smoothstep(-22, -8, q) * (1 - smoothstep(32, 40, q)));
    // Just enough lean to pass under this bar, plus a little showmanship.
    const need = Math.acos(clamp((bar - 3 - 4.5 - hipH(1)) / TORSO, -1, 1)) + 0.08;
    const lean = need * bend;
    const walking = (b > 2 && b < 5) || (b > 11.5 && b < 14.5);
    const under = b > 5 && b < 11.5;
    return {
      s: dir * q,
      dir,
      lean,
      bend,
      bar,
      cheer: smoothstep(12.5, 13.2, b) * (1 - smoothstep(15.6, 16, b)),
      step: walking ? Math.sin(TAU * b) : under ? Math.sin(TAU * b * 0.5) * 0.4 : 0,
      shimmy: under ? Math.sin(TAU * b * 2) : 0,
    };
  }

  /** Ground point of the dancer. */
  private feet(st: LimboState) {
    return { x: this.x + AXIS_U.x * st.s, y: this.y + AXIS_U.y * st.s };
  }

  /** The bar's ends (screen space) and the holders' feet. */
  private rig(st: LimboState, t: number) {
    const jiggle = st.cheer * Math.abs(Math.sin(Math.PI * beats(t) * 2)) * 1.5;
    const end = (k: number) => ({ x: this.x + HALF_BAR.x * k, y: this.y + HALF_BAR.y * k - st.bar + jiggle });
    const foot = (k: number) => ({ x: this.x + HALF_BAR.x * k, y: this.y + HALF_BAR.y * k });
    return { back: end(1), front: end(-1), backFoot: foot(1.6), frontFoot: foot(-1.6) };
  }

  drawShadows(out: PixelBuffer, t: number): void {
    const st = this.state(t);
    const f = this.feet(st);
    shadow(out, f.x - st.dir * st.bend * 8, f.y + 1, 9 + st.bend * 8, 3, 0.8);
    const r = this.rig(st, t);
    shadow(out, r.backFoot.x, r.backFoot.y + 1, 7, 2.5, 0.8);
    shadow(out, r.frontFoot.x, r.frontFoot.y + 1, 7, 2.5, 0.8);
  }

  /** Draw the whole game in depth order: back holder, bar/dancer, front holder. */
  draw(out: PixelBuffer, t: number): void {
    const st = this.state(t);
    const r = this.rig(st, t);
    this.drawHolder(out, t, r.backFoot.x, r.backFoot.y, r.back, RAMPS.saguaroBlue, 1, false);
    // Seen from above, the bar always sits over whatever passes beneath it.
    this.drawDancer(out, t, st);
    this.drawBar(out, r);
    this.drawHolder(out, t, r.frontFoot.x, r.frontFoot.y, r.front, RAMPS.ball, -1, true);
  }

  private drawBar(out: PixelBuffer, r: ReturnType<Limbo['rig']>): void {
    const { back: a, front: b } = r;
    out.line(a.x, a.y, b.x, b.y, RAMPS.straw.hi);
    out.line(a.x, a.y + 1, b.x, b.y + 1, RAMPS.straw.lo);
    // Bamboo nodes.
    for (const k of [0.2, 0.45, 0.7, 0.9]) {
      const x = Math.round(lerp(a.x, b.x, k));
      const y = Math.round(lerp(a.y, b.y, k));
      out.set(x, y, RAMPS.straw.lo);
      out.set(x, y + 1, mix(RAMPS.straw.lo, P.ink, 0.4));
    }
  }

  private drawHolder(out: PixelBuffer, t: number, fx: number, fy: number, end: { x: number; y: number }, ramp: Ramp, seed: number, flower: boolean): void {
    const st = this.state(t);
    const b = beats(t);
    const hop = st.cheer * Math.abs(Math.sin(Math.PI * b * 2)) * 2 + Math.abs(Math.sin(Math.PI * b)) * 0.6;
    const pen = this.holder.begin(false);
    const hipY = -6 - hop;
    tube(pen, [[-2, hipY, 2.2], [-2.5, -1 - hop * 0.5, 2]], ramp);
    tube(pen, [[2, hipY, 2.2], [2.5, -1 - hop * 0.5, 2]], ramp);
    const topY = hipY - 13;
    column(pen, { x0: 0, y0: hipY + 1, x1: 0, y1: topY, r: 5.5, ramp, ribs: 6 });
    // The near arm reaches the bar end; the other waves when they cheer.
    const hx = end.x - fx;
    const hy = end.y - fy;
    const s = Math.sign(hx) || 1;
    tube(pen, [[s * 4, topY + 7, 2.1], [s * 7, (topY + 7 + hy) / 2 + 2, 2], [hx, hy + 1, 1.9]], ramp);
    const wave = st.cheer * Math.sin(TAU * b * 2) * 3;
    tube(pen, [[-s * 4, topY + 7, 2.1], [-s * 8, topY + 6, 2], [-s * (8 + wave * 0.3), topY - 2 - st.cheer * 4 + wave * 0.2 + (1 - st.cheer) * 9, 1.9]], ramp);
    face(pen, s * 0.8, topY + 1, { mouth: 0.2 + st.cheer * 0.8, happy: st.cheer > 0.5, blink: blinking(t, 60 + seed), span: 4, blush: true });
    if (flower) {
      pen.ellipse(-2, topY - 4.5, 1.8, 1.5, { lo: P.tuna, mid: P.flower, hi: P.flowerHi }, { ...SUNWARD, ink: false });
      pen.px(-2, Math.round(topY - 4.5), P.bloomYellow);
    }
    this.holder.finish({ ink: P.ink, rimColor: P.sunHalo, rimDir: [1, 0], rimK: 0.25 });
    this.holder.drawTo(out, fx, fy);
  }

  private drawDancer(out: PixelBuffer, t: number, st: LimboState): void {
    const pen = this.dancer.begin(st.dir < 0);
    const f = this.feet(st);
    const ramp = RAMPS.saguaroYoung;
    const bend = st.bend;
    const hipH = 13 - 8 * bend + Math.abs(st.step) * 0.6;
    const hipX = st.shimmy * 0.8;
    const hip = { x: hipX, y: -hipH };

    // Legs: knees driven forward as the hips drop.
    const legs = [
      { knee: [lerp(1.5, 11, bend), lerp(-7, -12, bend)], foot: [lerp(2, 12, bend) + st.step * 3, -Math.max(0, st.step) * 2.5] },
      { knee: [lerp(-1, 7, bend), lerp(-7, -11, bend)], foot: [lerp(-2, 5, bend) - st.step * 3, -Math.max(0, -st.step) * 2.5] },
    ];
    for (const l of legs.reverse())
      tube(pen, [[hip.x, hip.y, 2.8], [l.knee[0] + hipX * 0.5, l.knee[1], 2.6], [l.foot[0], l.foot[1] - 1, 2.6]], ramp);

    // Torso: a capsule from the hips, tipped back by the lean.
    const ux = -Math.sin(st.lean);
    const uy = -Math.cos(st.lean);
    const nx = Math.cos(st.lean);
    const ny = -Math.sin(st.lean);
    const top = { x: hip.x + ux * TORSO, y: hip.y + uy * TORSO };
    const R = 4.6;
    // Back arm, flung out for balance.
    const shoulder = { x: hip.x + ux * TORSO * 0.62, y: hip.y + uy * TORSO * 0.62 };
    const wave = st.shimmy * 2 + st.cheer * Math.sin(TAU * beats(t) * 2) * 2;
    const armUp = st.cheer;
    const backHand = { x: shoulder.x - nx * 4 - 10 + wave * 0.3, y: lerp(shoulder.y - ny * 4 + 5, top.y - 10, armUp) + wave };
    tube(pen, [[shoulder.x, shoulder.y, 2.2], [lerp(shoulder.x, backHand.x, 0.5), lerp(shoulder.y, backHand.y, 0.5) - 2, 2.1], [backHand.x, backHand.y, 2]], ramp);

    if (st.lean < 0.35) {
      column(pen, { x0: hip.x, y0: hip.y + 2, x1: top.x, y1: top.y + R * 0.9, r: R, ramp, ribs: 6 });
    } else {
      pen.limb(hip.x, hip.y, top.x, top.y, R, R, ramp, SUNWARD);
      // Ribs along the trunk.
      for (const o of [-2, 1, 3]) {
        const ax = hip.x + nx * o;
        const ay = hip.y + ny * o;
        pen.line(ax + ux * 2, ay + uy * 2, ax + ux * (TORSO - 2), ay + uy * (TORSO - 2), ribOf(o > 1 ? ramp.hi : ramp.mid));
      }
    }
    // Headband.
    const hbx = top.x - ux * 3;
    const hby = top.y - uy * 3;
    for (let k = -4; k <= 4; k++) pen.px(Math.round(hbx + nx * k), Math.round(hby + ny * k), k > 1 ? RAMPS.band.hi : RAMPS.band.mid);
    pen.px(Math.round(hbx - nx * 5 - ux), Math.round(hby - ny * 5 - uy + 1), RAMPS.band.lo);
    pen.px(Math.round(hbx - nx * 6 - ux), Math.round(hby - ny * 6 - uy + 2), RAMPS.band.lo);

    // Face on the forward side of the head, turning skyward as he leans.
    const fcx = top.x - ux * 6 + nx * 2.2;
    const fcy = top.y - uy * 6 + ny * 2.2;
    face(pen, fcx, fcy, { mouth: 0.4 + st.bend * 0.6, happy: st.cheer > 0.5, blink: blinking(t, 66), span: 3, blush: true });

    // Front arm.
    const frontHand = { x: shoulder.x + nx * 3 + 9 - wave * 0.3, y: lerp(shoulder.y + 3, top.y - 12, armUp) - wave };
    tube(pen, [[shoulder.x + nx * 2, shoulder.y + ny * 2, 2.2], [lerp(shoulder.x, frontHand.x, 0.5) + 1, lerp(shoulder.y, frontHand.y, 0.5) + 1, 2.1], [frontHand.x, frontHand.y, 2]], ramp);

    this.dancer.finish({ ink: P.ink, rimColor: P.sunHalo, rimDir: [1, 0], rimK: 0.25 });
    this.dancer.drawTo(out, f.x, f.y);
  }

  /** Where to emit a burst of notes when he makes it under: the dancer's head. */
  emitter(t: number): { x: number; y: number; k: number } {
    const st = this.state(t);
    const f = this.feet(st);
    return { x: f.x, y: f.y - 45, k: st.cheer };
  }
}
