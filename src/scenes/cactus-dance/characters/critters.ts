import type { PixelBuffer } from '../../../engine/buffer';
import { mix, type Ramp } from '../../../engine/color';
import { clamp, TAU, track } from '../../../engine/math';
import { Sprite } from '../../../engine/pen';
import { rand } from '../../../engine/rng';
import { dot } from '../halftone';
import { CLIFF, frontY, H, W } from '../layout';
import { P, RAMPS } from '../palette';
import { beats, cyc, local, LOOP, wrapTime } from '../timing';
import { blinking, column, face, shadow, SUNWARD, tube } from './kit';

export type PlantKind = 'mini' | 'barrel' | 'bunny' | 'bloom';

/** A little cactus with no face: pre-painted once, then just copied each frame. */
export class Plant {
  private s = new Sprite(26, 30, 13, 26);

  constructor(
    readonly x: number,
    readonly y: number,
    kind: PlantKind,
    seed: number,
  ) {
    const pen = this.s.begin(rand(seed, 1) < 0.5);
    const ramp = [RAMPS.saguaro, RAMPS.saguaroBlue, RAMPS.saguaroYoung, RAMPS.ball][Math.floor(rand(seed, 2) * 4)];
    const h = 7 + Math.floor(rand(seed, 3) * 6);
    if (kind === 'mini') {
      tube(pen, [[2, -h * 0.5, 1.6], [5, -h * 0.5, 1.6], [5, -h * 0.5 - 4, 1.5]], ramp);
      if (rand(seed, 4) < 0.6) tube(pen, [[-2, -h * 0.35, 1.6], [-5, -h * 0.35, 1.6], [-5, -h * 0.35 - 3, 1.5]], ramp);
      column(pen, { x0: 0, y0: 0, x1: 0, y1: -h, r: 2.8, ramp, ribs: 4, areole: false });
    } else if (kind === 'barrel') {
      column(pen, { x0: 0, y0: -3, x1: 0, y1: -5, r: 4.2, ramp: RAMPS.golden, ribs: 7, areole: P.bloomYellow, roundBottom: true });
    } else if (kind === 'bunny') {
      pen.ellipse(0, -4, 4, 4.5, RAMPS.pear, SUNWARD);
      pen.ellipse(-3, -10, 2, 3, RAMPS.pear, SUNWARD, -0.3);
      pen.ellipse(3, -10, 2, 3, RAMPS.pear, SUNWARD, 0.3);
      for (const [ax, ay] of [[-1, -5], [2, -3], [0, -2], [-3, -10], [3, -11]] as const) pen.px(ax, ay, P.areole);
    } else {
      column(pen, { x0: 0, y0: -2, x1: 0, y1: -4, r: 3.6, ramp, ribs: 6, roundBottom: true });
      pen.ellipse(0, -8.5, 2.4, 1.6, { lo: P.tuna, mid: P.flower, hi: P.flowerHi }, SUNWARD);
      pen.px(0, -9, P.bloomYellow);
    }
    this.s.finish({ ink: P.ink, rimColor: P.sunHalo, rimDir: [1, 0], rimK: 0.25 });
  }

  draw(out: PixelBuffer): void {
    this.s.drawTo(out, this.x, this.y);
  }
}

/**
 * Baby cacti that bob along with the band: squash on the beat, stretch on
 * the off-beat, and every so often a little hop and a sung note.
 */
export class Baby {
  private s = new Sprite(30, 34, 15, 30);
  constructor(
    readonly x: number,
    readonly y: number,
    private ramp: Ramp,
    private seed: number,
    private h = 9,
  ) {}

  drawShadow(out: PixelBuffer): void {
    shadow(out, this.x, this.y + 1, 6, 2, 0.7);
  }

  draw(out: PixelBuffer, t: number): void {
    const b = beats(t) + rand(this.seed, 9) * 0.25;
    const p = b - Math.floor(b);
    // Every fourth bar this one hops instead of bobbing.
    const hopBar = Math.floor(b / 4) % 4 === Math.floor(rand(this.seed, 5) * 4);
    const hop = hopBar ? Math.sin(Math.PI * p) * 3 : 0;
    const squash = hopBar ? 0 : Math.round(Math.cos(TAU * p));
    const sway = Math.sin((Math.PI * b) / 2) * 1.2;
    const pen = this.s.begin(false);
    const top = -this.h - hop + squash;
    tube(pen, [[-2, -3 - hop, 1.6], [-2, -0.5 - hop * 0.7, 1.5]], this.ramp);
    tube(pen, [[2, -3 - hop, 1.6], [2, -0.5 - hop * 0.7, 1.5]], this.ramp);
    column(pen, { x0: 0, y0: -3 - hop, x1: sway, y1: top, r: 4 + (squash > 0 ? 0.5 : 0), ramp: this.ramp, ribs: 5, areole: false });
    // Stubby arms waving in time.
    const wave = Math.sin(TAU * p) * 2;
    tube(pen, [[-3 + sway * 0.5, top + 6, 1.4], [-6, top + 4 - wave, 1.3]], this.ramp);
    tube(pen, [[3 + sway * 0.5, top + 6, 1.4], [6, top + 4 + wave, 1.3]], this.ramp);
    face(pen, sway + 0.5, top + 1, { mouth: hopBar ? 0.8 : 0.3 * Math.max(0, Math.sin(TAU * p)), blink: blinking(t, this.seed), happy: hopBar && p > 0.3, span: 4, blush: true });
    if (rand(this.seed, 7) < 0.5) {
      pen.ellipse(sway, top - 3.5, 1.6, 1.2, { lo: P.tuna, mid: P.flower, hi: P.flowerHi }, { ...SUNWARD, ink: false });
    }
    this.s.finish({ ink: P.ink, rimColor: P.sunHalo, rimDir: [1, 0], rimK: 0.25 });
    this.s.drawTo(out, this.x, this.y);
  }
}

/**
 * A collared lizard on the sunny right cliff: suns itself, does push-ups,
 * bobs its head, scurries along the strata and back (twice a loop).
 */
export class Lizard {
  draw(out: PixelBuffer, t: number): void {
    const u = local(t, 2);
    const x = track([[0, 506], [3.5, 506], [4.4, 528], [10, 528], [10.9, 500], [14.5, 500], [16, 506]], u);
    const facing = u > 10 && u < 14.5 ? -1 : 1;
    const run = (u > 3.5 && u < 4.4) || (u > 10 && u < 10.9) || (u > 14.5 && u < 16);
    // Push-up sets: three quick presses.
    const pushT = [[5.2, 6.4], [11.6, 12.8]].find(([a, b]) => u >= a && u < b);
    const push = pushT ? Math.max(0, Math.sin(((u - pushT[0]) / (pushT[1] - pushT[0])) * 3 * TAU)) : 0;
    const fy = frontY(x) + 12;
    const slope = (frontY(x + 1) - frontY(x - 1)) / 2;
    const step = run ? Math.floor(u * 16) & 1 : 0;
    const R = RAMPS.lizard;
    const px = (dx: number, dy: number, c: number) => {
      const sx = Math.round(x + dx * facing);
      out.set(sx, Math.round(fy + dy + (sx - x) * slope), c);
    };
    const lift = Math.round(push);
    const bob = pushT ? 0 : Math.round(Math.max(0, Math.sin(u * 5)) * (u % 8 > 6 ? 1 : 0));
    // Ink first, one pixel under everything, so the lizard reads against the strata.
    for (let i = -12; i <= 7; i++) px(i, i > 4 ? 0 - lift - bob : i < -4 ? 1 : 1 - lift, P.ink);
    // Tail (long, tapering, curling a little).
    for (let i = 1; i <= 9; i++) px(-4 - i, Math.round(Math.sin(u * (TAU / 2) + i * 0.6) * 0.6) + (i > 7 ? -1 : 0), i > 5 ? R.lo : R.mid);
    // Legs, alternating on the run.
    for (const [lx, up] of [[-3, step], [2, 1 - step], [-4, 1 - step], [3, step]] as const) {
      px(lx, 1 - up, R.lo);
      px(lx, 2 - up, P.ink);
    }
    // Body, raised by the push-up: a lit back, a turquoise flank, a pale belly.
    for (let i = -4; i <= 3; i++) {
      px(i, -2 - lift, i > 0 ? R.hi : R.mid);
      px(i, -1 - lift, (i & 1) && i < 2 ? P.white : R.mid);
      px(i, -lift, R.lo);
    }
    // Black collar, then the yellow head with a bob between sets.
    for (const dy of [-2, -1, 0]) px(4, dy - lift, P.ink);
    for (const [dx, dy] of [[5, -2], [6, -2], [5, -1], [6, -1], [7, -1], [5, -3], [6, -3]] as const) px(dx, dy - lift - bob, dy === -3 ? RAMPS.lizardHead.hi : RAMPS.lizardHead.mid);
    px(6, -2 - lift - bob, P.eye);
    // A flick of the tongue now and then.
    if ((u % 4) > 3.6 && (u % 4) < 3.75) px(8, -1 - lift - bob, P.tongue);
  }
}

/** When the tumbleweed is on stage, in loop seconds. */
export const TUMBLE = { start: 19, dur: 9 };

/**
 * A tumbleweed bowling across the plain below the mesa once a loop, from
 * off-screen left to off-screen right, bouncing as it rolls.
 */
export function drawTumbleweed(out: PixelBuffer, t: number): void {
  const { start, dur } = TUMBLE;
  const age = wrapTime(t - start);
  if (age > dur) return;
  const k = age / dur;
  const x = -16 + k * (W + 32);
  const ground = H - 14;
  const bounce = Math.abs(Math.sin(k * Math.PI * 5)) * 6 * (1 - k * 0.4);
  const y = ground - 8 - bounce;
  const rot = (x / 6) % TAU;
  // Shadow on the plain.
  for (let i = -7; i <= 7; i++) {
    const sx = Math.round(x + i);
    if (clamp(0.6 - Math.abs(i) / 8 - bounce / 20) > dot(sx, ground)) out.set(sx, ground, mix(P.cream, P.groundShadow, 0.9));
  }
  // A tangle of twiggy arcs, turning as it rolls.
  for (let a = 0; a < 9; a++) {
    const r = 4 + rand(a, 81) * 4;
    const a0 = rand(a, 82) * TAU + rot;
    const span = 2 + rand(a, 83) * 2.5;
    for (let s = 0; s < 14; s++) {
      const ang = a0 + (s / 14) * span;
      const ox = Math.cos(a * 1.7 + rot) * 1.5;
      const oy = Math.sin(a * 1.3 + rot) * 1.5;
      out.set(Math.round(x + ox + Math.cos(ang) * r), Math.round(y + oy + Math.sin(ang) * r), a & 1 ? P.tumble : P.tumbleLo);
    }
  }
}


/** Pebbles that crumble off the near edges now and then and drop down the cliff. */
export function drawCrumbs(out: PixelBuffer, t: number): void {
  for (let i = 0; i < 5; i++) {
    const n = 2 + (i % 2);
    const u = (t * n) / LOOP + rand(i, 91);
    const c = Math.floor(u) % n;
    const age = (u - Math.floor(u)) * (LOOP / n);
    if (age > 1.2) continue;
    const x = Math.round(60 + rand(i, c, 92) * 520);
    const y0 = frontY(x) - 1;
    const y = y0 + 0.5 * 200 * age * age;
    if (y > y0 + CLIFF + 20) continue;
    out.set(x, Math.round(y), P.speckDeep);
    if (age < 0.2) out.set(x + 1, Math.round(y0), P.dust);
  }
}

/**
 * A barrel cactus and a hedgehog cactus waltzing: hands joined, circling
 * their little patch of sand twice a bar-phrase, each bobbing on the beat.
 */
export class Couple {
  private a = new Sprite(30, 34, 15, 30);
  private b = new Sprite(30, 34, 15, 30);

  constructor(
    readonly x: number,
    readonly y: number,
  ) {}

  private spot(t: number, k: number) {
    const ang = TAU * (cyc(t, 8) + k * 0.5);
    return { x: this.x + Math.cos(ang) * 9, y: this.y + Math.sin(ang) * 3.5, ang };
  }

  drawShadow(out: PixelBuffer, t: number): void {
    for (const k of [0, 1]) {
      const p = this.spot(t, k);
      shadow(out, p.x, p.y + 1, 6, 2, 0.75);
    }
  }

  draw(out: PixelBuffer, t: number): void {
    const parts = [0, 1].map((k) => ({ k, ...this.spot(t, k) })).sort((p, q) => p.y - q.y);
    const b = beats(t);
    const bob = Math.abs(Math.sin(Math.PI * b)) * 1.5;
    const hands: Array<{ x: number; y: number }> = [];
    for (const p of parts) {
      const s = p.k === 0 ? this.a : this.b;
      const ramp = p.k === 0 ? RAMPS.golden : RAMPS.saguaroBlue;
      const other = this.spot(t, 1 - p.k);
      const toward = Math.sign(other.x - p.x) || 1;
      const pen = s.begin(false);
      const lift = bob * (p.k === 0 ? 1 : 0.6);
      tube(pen, [[-2, -3 - lift, 1.6], [-2, -0.5, 1.5]], ramp);
      tube(pen, [[2, -3 - lift, 1.6], [2, -0.5, 1.5]], ramp);
      const top = -11 - lift - p.k;
      column(pen, { x0: 0, y0: -3 - lift, x1: 0, y1: top, r: 4.6, ramp, ribs: 6, spin: p.ang, areole: p.k === 0 ? P.bloomYellow : P.areole, roundBottom: p.k === 0 });
      // The free arm flung out; the other reaches for the partner.
      tube(pen, [[-toward * 4, top + 6, 1.4], [-toward * 8, top + 1 - bob, 1.3]], ramp);
      tube(pen, [[toward * 4, top + 6, 1.4], [toward * 7, top + 6, 1.3]], ramp);
      // Facing: we see the face only while they turn toward us.
      if (Math.sin(p.ang) > -0.2) face(pen, toward * 1.5, top + 1, { mouth: 0.3 + 0.4 * bob, happy: true, span: 4, blush: true });
      if (p.k === 1) pen.ellipse(-toward, top - 3.5, 2, 1.5, { lo: P.tuna, mid: P.flower, hi: P.flowerHi }, { ...SUNWARD, ink: false });
      else for (const dx of [-3, 0, 3]) pen.px(dx, Math.round(top - 4.5), P.bloomYellow);
      s.finish({ ink: P.ink, rimColor: P.sunHalo, rimDir: [1, 0], rimK: 0.25 });
      s.drawTo(out, p.x, p.y);
      hands.push({ x: Math.round(p.x + toward * 8), y: Math.round(p.y + top + 6) });
    }
    // Joined hands: a little clasp between them.
    out.line(hands[0].x, hands[0].y, hands[1].x, hands[1].y, RAMPS.saguaro.lo);
  }
}
