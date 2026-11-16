import type { PixelBuffer } from '../../../engine/buffer';
import { type Color, mix, type Ramp } from '../../../engine/color';
import { clamp, easeInOut, lerp, smoothstep, TAU } from '../../../engine/math';
import { type Pen, Sprite } from '../../../engine/pen';
import { P, RAMPS } from '../palette';
import { BEAT, beats } from '../timing';
import { areoles, blinking, dust, face, shadow, SUNWARD, tube } from './kit';

interface PearPose {
  sway: number;
  hop: number;
  /** Which foot is up: −1 left, +1 right, 0 both down. */
  step: number;
  spin: number;
  /** Skirt flare, 0..1. */
  flare: number;
  /** Tambourine hand and the free hand, relative to the shoulder line. */
  tx: number;
  ty: number;
  fx: number;
  fy: number;
  /** Jingle shake (offset of the tambourine). */
  shake: number;
  tilt: number;
  mouth: number;
}

/**
 * Doña Tuna, a prickly pear in a three-tier ruffled skirt (wine, saffron,
 * turquoise), with a crown of ripe fruit and a beribboned tambourine.
 * Each phrase: four beats of swaying steps, a double twirl that flares the
 * skirt, then two beats of hip-shaking with the tambourine overhead.
 */
export class PearDancer {
  private s = new Sprite(80, 90, 40, 82);

  constructor(
    readonly x: number,
    readonly y: number,
  ) {}

  pose(t: number): PearPose {
    const B = beats(t);
    const phrase = Math.floor(B / 8);
    const b = B - phrase * 8;
    const dir = phrase & 1 ? -1 : 1;
    const i = Math.floor(b);
    const p = b - i;
    const pulse = Math.sin(Math.PI * p);

    // Arm targets for the three sections.
    const hipHand = { x: -7, y: 7 };
    const highT = { x: 8, y: -16 };
    const outT = { x: 14, y: -3 };
    const outF = { x: -14, y: -3 };
    const highF = { x: -5, y: -17 };

    const kSpin = smoothstep(3.3, 4.2, b) * (1 - smoothstep(5.6, 6.4, b));
    const kHigh = smoothstep(5.6, 6.4, b) * (1 - smoothstep(7.1, 8, b));
    const tx = lerp(lerp(highT.x, outT.x, kSpin), highT.x - 2, kHigh);
    const ty = lerp(lerp(highT.y, outT.y, kSpin), highT.y - 1, kHigh);
    const fx = lerp(lerp(hipHand.x, outF.x, kSpin), highF.x, kHigh);
    const fy = lerp(lerp(hipHand.y, outF.y, kSpin), highF.y, kHigh);

    let sway = 0;
    let step = 0;
    let spin = 0;
    let hop = 0;
    if (b < 4) {
      sway = 2.5 * Math.sin((Math.PI * b) / 2);
      step = (i & 1 ? 1 : -1) * pulse;
    } else if (b < 6) {
      const k = (b - 4) / 2;
      spin = (dir * 2 * TAU * easeInOut(k)) % TAU;
      hop = 1.5 * Math.sin(Math.PI * k);
    } else {
      sway = 1.6 * Math.sin(4 * Math.PI * b);
      step = Math.sin(2 * Math.PI * b) * 0.5;
    }
    const flare = smoothstep(4, 4.6, b) * (1 - smoothstep(5.5, 6.4, b));
    return {
      sway,
      hop,
      step,
      spin,
      flare,
      tx,
      ty,
      fx,
      fy,
      shake: b < 4 ? pulse * 1.5 : b >= 6 ? Math.sin(4 * Math.PI * b) * 1.2 : 0,
      tilt: b < 4 ? Math.sin((Math.PI * b) / 2) * 0.18 : b >= 6 ? Math.sin(2 * Math.PI * b) * 0.12 : 0,
      mouth: b < 4 ? 0.3 + 0.4 * pulse : 1,
    };
  }

  drawShadow(out: PixelBuffer, t: number): void {
    const p = this.pose(t);
    shadow(out, this.x + p.sway * 0.5, this.y + 1, 12 + p.flare * 5, 3.6, 0.85);
  }

  drawDust(out: PixelBuffer, t: number): void {
    const b = beats(t);
    const lb = b % 8;
    // A scuff of dust when she lands out of the twirl.
    if (lb >= 6 && lb < 7) dust(out, this.x, this.y, (lb - 6) * BEAT, 0.8);
  }

  /** Where the tambourine is at time t, in screen coordinates (for its ribbons). */
  private tambourine(t: number): [number, number] {
    const p = this.pose(t);
    const cs = Math.cos(p.spin);
    return [this.x + p.sway + p.tx * cs, this.y - p.hop - 32 + p.ty + p.shake];
  }

  draw(out: PixelBuffer, t: number): void {
    const p = this.pose(t);
    const pen = this.s.begin(false);
    const cs = Math.cos(p.spin);
    const sn = Math.sin(p.spin);
    const wcs = Math.max(0.38, Math.abs(cs));
    const lift = -p.hop;
    const cx = p.sway;

    // Feet peeping under the skirt.
    for (const s of [-1, 1]) {
      const up = s === Math.sign(p.step) ? Math.abs(p.step) * 2.5 : 0;
      pen.ellipse(s * 3 * wcs + cx * 0.3, -1.5 + lift - up, 2.2, 1.6, RAMPS.pear, SUNWARD);
    }

    // Arms: shoulders at the torso's sides; the one turned away goes first.
    const shY = -29 + lift;
    const arm = (s: number, hx: number, hy: number) => {
      const sx = cx + s * 4.5 * cs;
      const ex = cx + (s * 4.5 + (hx - s * 4.5) * 0.55) * cs + s * 1.5 * wcs;
      const ey = shY + hy * 0.5 + 2;
      tube(pen, [[sx, shY + 1, 2.4], [ex, ey, 2.2], [cx + hx * cs, shY + hy, 2.3]], RAMPS.pear);
    };
    const drawArmT = () => arm(1, p.tx, p.ty + p.shake);
    const drawArmF = () => arm(-1, p.fx, p.fy);
    if (sn > 0) drawArmT();
    else drawArmF();

    this.skirt(pen, cx, -17 + lift, -2 + lift - p.flare * 2, 11 + p.flare * 8, p.spin);

    // Torso pad.
    pen.ellipse(cx, -26 + lift, 6.5 * wcs, 8, RAMPS.pear, SUNWARD);
    areoles(pen, cx, -26 + lift, Math.round(6.5 * wcs), 8, mix(RAMPS.pear.lo, P.areole, 0.45));
    // A sash of wine-red at the waist.
    pen.ellipse(cx, -18.5 + lift, 6 * wcs + 0.5, 1.6, RAMPS.skirtA, { ...SUNWARD, ink: false });

    // Head pad, tilting with the music.
    const hx = cx + Math.sin(p.tilt) * 9;
    const hy = -40 + lift + Math.abs(Math.sin(p.tilt)) * 1.5;
    pen.ellipse(hx, hy, 6.2 * wcs, 7.2, RAMPS.pear, SUNWARD, p.tilt);
    areoles(pen, hx, hy - 1, Math.round(6 * wcs), 7, mix(RAMPS.pear.lo, P.areole, 0.45), 5);
    // Crown of ripe tunas, and one pink bloom.
    for (const k of [-1, 0, 1]) {
      const a = p.tilt + k * 0.55;
      const fx = hx + Math.sin(a) * 7.5 * (k === 0 ? 1 : wcs);
      const fy = hy - Math.cos(a) * 7.8 - (k === 0 ? 0.6 : 0);
      pen.ellipse(fx, fy, 1.7, 2.2, { lo: P.dregs, mid: P.tuna, hi: P.tunaHi }, SUNWARD, a);
    }
    const bx = hx - 5 * cs - Math.sin(p.tilt) * 2;
    const by = hy - 4;
    pen.ellipse(bx, by, 2.4, 2.2, { lo: P.tuna, mid: P.flower, hi: P.flowerHi }, SUNWARD);
    pen.px(Math.round(bx), Math.round(by), P.bloomYellow);

    if (cs > 0.3) {
      face(pen, hx + 4 * sn + Math.sin(p.tilt) * 2, hy - 1, {
        mouth: p.mouth,
        blink: blinking(t, 41),
        happy: p.flare > 0.5,
        blush: true,
        span: Math.max(2, Math.round(5 * cs)),
      });
    }

    if (sn > 0) drawArmF();
    else drawArmT();

    // The tambourine: a gold hoop seen at a slant, its skin and jingles.
    const [tx, ty] = [cx + p.tx * cs, shY + p.ty + p.shake];
    pen.ellipse(tx, ty - 3, 3.6, 2.4, { lo: mix(P.gold, P.ink, 0.3), mid: P.gold, hi: P.bloomYellow }, SUNWARD, -0.4);
    pen.ellipse(tx, ty - 3.4, 2.2, 1.3, P.cream, { ink: false }, -0.4);

    this.s.finish({ ink: P.ink, rimColor: P.sunHalo, rimDir: [1, 0], rimK: 0.25 });

    // Jingles flash on the shake.
    const flash = Math.abs(p.shake) > 0.8;
    for (const [jx, jy] of [[-3, -2], [3, -4], [0, -1]] as const) pen.px(Math.round(tx + jx), Math.round(ty - 3 + jy), flash ? P.silverHi : P.silver);

    // Ribbons streaming from the tambourine, traced through where it has just been.
    const ribbons: Array<[Color, number]> = [
      [P.ribbonA, 0],
      [P.ribbonB, 1],
      [P.ribbonC, -1],
    ];
    const ox = this.x - this.s.ax;
    const oy = this.y - this.s.ay;
    for (const [col, off] of ribbons) {
      let [lx, ly] = this.tambourine(t);
      for (let k = 1; k <= 6; k++) {
        const [nx, ny] = this.tambourine(t - k * 0.04);
        const sag = k * 0.9;
        const ax = nx - ox + off * 0.6;
        const ay = ny - oy + sag + off;
        this.s.buf.line(lx - ox + off * 0.6, ly - oy + (k - 1) * 0.9 + off, ax, ay, col);
        lx = nx;
        ly = ny;
      }
    }

    this.s.drawTo(out, this.x, this.y);
  }

  /** A three-tier ruffled skirt with a scalloped hem; its polka dots turn with her. */
  private skirt(pen: Pen, cx: number, waist: number, hem: number, hemW: number, spin: number): void {
    const X = pen.X(cx);
    const top = pen.Y(waist);
    const bot = pen.Y(hem);
    const tiers: Ramp[] = [RAMPS.skirtA, RAMPS.skirtB, RAMPS.skirtC];
    for (let py = Math.floor(top); py <= Math.ceil(bot); py++) {
      const f = clamp((py + 0.5 - top) / (bot - top));
      const hw = lerp(5, hemW, Math.pow(f, 0.75));
      const tier = f < 0.34 ? 0 : f < 0.67 ? 1 : 2;
      const edge = Math.abs(f - 0.34) < 0.07 || Math.abs(f - 0.67) < 0.07;
      for (let px = Math.ceil(X - hw - 0.5); px <= Math.floor(X + hw - 0.5); px++) {
        const n = (px + 0.5 - X) / hw;
        const ang = Math.asin(clamp(n, -1, 1)) + spin;
        // Scalloped hem: the last row only where a ruffle hangs down.
        if (py >= Math.ceil(bot) && Math.cos(ang * 7) < 0) continue;
        const r = tiers[tier];
        let c = n > 0.5 ? r.hi : n < -0.5 ? r.lo : r.mid;
        if (edge) c = mix(c, P.white, 0.25);
        else if ((py & 1) === 0 && Math.cos(ang * 9) > 0.86) c = tier === 1 ? P.lees : P.white;
        pen.buf.set(px, py, c);
      }
    }
  }
}
