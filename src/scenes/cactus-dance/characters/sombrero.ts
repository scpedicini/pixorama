import type { PixelBuffer } from '../../../engine/buffer';
import type { Color, Ramp } from '../../../engine/color';
import { easeInOut, lerp, smoothstep, TAU } from '../../../engine/math';
import { Sprite } from '../../../engine/pen';
import { P } from '../palette';
import { BEAT, beats } from '../timing';
import { blinking, column, dust, face, shadow, sombrero, SUNWARD, tube } from './kit';

/** Everything a dancing saguaro's body can do, as plain numbers so poses can blend. */
export interface Pose {
  hop: number;
  sway: number;
  lean: number;
  squash: number;
  /** Knee lift per leg, 0..1. */
  legL: number;
  legR: number;
  /** Forearm angle per arm: −1 down, 0 out, 1 up. */
  armL: number;
  armR: number;
  /** Turn about the trunk, radians (0 faces us). */
  spin: number;
  mouth: number;
  /** How hard the feet land on the beat (dust). */
  stomp: number;
}

type Move = (b: number) => Pose;

const S = (k: number) => Math.sin(Math.PI * k);

/** Kick-step: hop on every beat, kicking the knee out on alternate sides, arms pumping. */
const kick: Move = (b) => {
  const i = Math.floor(b);
  const p = b - i;
  const side = i & 1 ? 1 : -1;
  const s = S(p);
  return {
    hop: 3 * s,
    sway: side * 0.8 * s,
    lean: side * 1.6 * s,
    squash: -1 + s,
    legL: side < 0 ? s : 0,
    legR: side > 0 ? s : 0,
    armL: 0.55 - 0.45 * Math.cos(Math.PI * b),
    armR: 0.55 + 0.45 * Math.cos(Math.PI * b),
    spin: 0,
    mouth: 0.3 + 0.7 * s,
    stomp: 1,
  };
};

/** Side shuffle with both arms up and waving, the hips swinging over four beats. */
const shuffle: Move = (b) => {
  const sway = 3.5 * Math.sin((Math.PI * b) / 2);
  const s = Math.sin(Math.PI * b);
  return {
    hop: 1.2 * Math.abs(s),
    sway,
    lean: -sway * 0.5,
    squash: 0,
    legL: 0.4 * Math.max(0, s),
    legR: 0.4 * Math.max(0, -s),
    armL: 0.8 + 0.2 * Math.sin(TAU * b),
    armR: 0.8 - 0.2 * Math.sin(TAU * b),
    spin: 0,
    mouth: 0.5 + 0.5 * Math.abs(s),
    stomp: 0.4,
  };
};

/** Calypso "wine": hips rolling in circles, knees soft, arms trading high and low. */
const wine: Move = (b) => {
  const a = Math.PI * b;
  return {
    hop: 0,
    sway: 3 * Math.cos(a),
    lean: -2 * Math.cos(a),
    squash: -2 + 1.5 * Math.sin(a),
    legL: 0.25 + 0.15 * Math.max(0, Math.sin(a)),
    legR: 0.25 + 0.15 * Math.max(0, -Math.sin(a)),
    armL: 0.25 + 0.75 * Math.sin(a / 4),
    armR: 0.25 - 0.75 * Math.sin(a / 4),
    spin: 0,
    mouth: 0.4 + 0.3 * Math.sin(a),
    stomp: 0,
  };
};

/** Kick-steps, then one leaping spin starting at beat `s0`, then a ta-da. */
function spin(s0: number): Move {
  return (b) => {
    if (b < s0) return kick(b);
    const from = kick(s0);
    if (b < s0 + 2) {
      const k = (b - s0) / 2;
      const e = smoothstep(0, 0.25, k);
      return {
        hop: 5 * S(k),
        sway: 0,
        lean: 0,
        squash: 1.5 * S(k),
        legL: 0.6 * S(k),
        legR: 0.6 * S(k),
        armL: lerp(from.armL, 0, e),
        armR: lerp(from.armR, 0, e),
        spin: (TAU * easeInOut(k)) % TAU,
        mouth: 1,
        stomp: 0,
      };
    }
    // Ta-da: arms flung up, bouncing on the beat.
    const p = b - Math.floor(b);
    const up = smoothstep(s0 + 2, s0 + 2.5, b);
    return {
      hop: 1.5 * S(p),
      sway: 0,
      lean: 0,
      squash: 0.5 * S(p),
      legL: 0,
      legR: 0,
      armL: up,
      armR: up,
      spin: 0,
      mouth: 0.6 + 0.4 * S(p),
      stomp: 0.6,
    };
  };
}

function blend(a: Pose, b: Pose, k: number): Pose {
  const o = { ...a };
  for (const key of Object.keys(a) as Array<keyof Pose>) o[key] = lerp(a[key], b[key], k);
  return o;
}

export interface DancerLook {
  height: number;
  ramp: Ramp;
  hat: Ramp;
  band: Color;
  hatW: number;
  /** Phrase choreography, eight entries (one per 8-beat phrase in the loop). */
  moves: ReadonlyArray<'kick' | 'shuffle' | 'wine' | 'spin'>;
  /** Beat in the phrase where this dancer's spin begins (to cascade the spins down the line). */
  spinAt: number;
  seed: number;
  /** A white saguaro blossom on one arm tip. */
  bloom?: boolean;
}

/**
 * A dancing saguaro in a sombrero, like the trio in the reference: a
 * ribbed trunk on two stumpy legs, arms bent up at the elbow.
 */
export class SombreroDancer {
  private s = new Sprite(76, 100, 38, 90);
  private moves: Move[];

  constructor(
    readonly x: number,
    readonly y: number,
    private look: DancerLook,
  ) {
    const table = { kick, shuffle, wine, spin: spin(look.spinAt) };
    this.moves = look.moves.map((m) => table[m]);
  }

  pose(t: number): Pose {
    const b = beats(t);
    const k = Math.floor(b / 8);
    const lb = b - k * 8;
    const cur = this.moves[k % 8](lb);
    if (lb < 7.25) return cur;
    return blend(cur, this.moves[(k + 1) % 8](lb - 8), smoothstep(7.25, 8, lb));
  }

  drawShadow(out: PixelBuffer, t: number): void {
    const p = this.pose(t);
    shadow(out, this.x + p.sway, this.y + 1, 11 - p.hop * 0.8, 3.4, 0.85);
  }

  drawDust(out: PixelBuffer, t: number): void {
    const b = beats(t);
    const p = this.pose(t);
    dust(out, this.x + p.sway, this.y, (b - Math.floor(b)) * BEAT, p.stomp * 0.8);
  }

  draw(out: PixelBuffer, t: number): void {
    const lk = this.look;
    const p = this.pose(t);
    const prev = this.pose(t - 0.07);
    const pen = this.s.begin(false);
    const r = 7;
    const cs = Math.cos(p.spin);
    const sn = Math.sin(p.spin);
    const hipY = -11 - p.hop;
    const hipX = p.sway;
    const topY = hipY - lk.height + p.squash;
    const topX = hipX + p.lean;
    const spineX = (y: number) => lerp(hipX, topX, (hipY - y) / (hipY - topY));

    // Legs, splayed by the knee lift and turned with the body.
    for (const s of [-1, 1]) {
      const lift = s < 0 ? p.legL : p.legR;
      const hx = hipX + s * 3.5 * cs;
      const fx = hipX * 0.3 + s * (4 + 4 * lift) * cs;
      const fy = -p.hop - 7 * lift;
      const kx = (hx + fx) / 2 + s * (1.5 + 5 * lift) * cs;
      const ky = (hipY + fy) / 2 - 2 * lift;
      tube(pen, [[hx, hipY, 3.3], [kx, ky, 3], [fx, fy - 0.5, 3.1]], lk.ramp);
    }

    // Arms, as points around the trunk so they swing round it in the spin.
    const yS = topY + lk.height * 0.42;
    const arms: Array<{ z: number; pts: Array<[number, number, number]>; s: number }> = [];
    for (const s of [-1, 1]) {
      const a = s < 0 ? p.armL : p.armR;
      const out0: [number, number] = [r + 10, yS + 1];
      const tgt: [number, number] = a >= 0 ? [r + 5.5, yS - 11] : [r + 6, yS + 9];
      const k = Math.abs(a);
      const hand: [number, number] = [lerp(out0[0], tgt[0], k), lerp(out0[1], tgt[1], k)];
      const elbow: [number, number] = [a >= 0 ? r + 4.5 : lerp(r + 4.5, r + 3, k), yS + 2 - (a >= 0 ? 0 : -k * 2)];
      const sx = spineX(yS);
      const X = (lx: number) => sx + s * lx * cs;
      arms.push({
        s,
        z: -s * sn,
        pts: [
          [X(r - 2), yS + 1, 2.8],
          [X(elbow[0]), elbow[1], 2.7],
          [X(hand[0]), hand[1], 2.5],
        ],
      });
    }
    for (const a of arms) if (a.z < -0.2) tube(pen, a.pts, lk.ramp);

    column(pen, { x0: hipX, y0: hipY + 2, x1: topX, y1: topY, r, ramp: lk.ramp, spin: p.spin });

    for (const a of arms) if (a.z >= -0.2) tube(pen, a.pts, lk.ramp);
    if (lk.bloom) {
      const h = arms[1].pts[2];
      const by = Math.round(h[1] - 2.5);
      const bx = Math.round(h[0]);
      pen.ellipse(bx, by, 2.2, 1.4, P.white, { ...SUNWARD, ink: false });
      pen.px(bx, by, P.bloomYellow);
    }

    // Face, sliding round the trunk with the turn.
    if (cs > 0.25) {
      const fx = topX + r * 0.8 * sn;
      face(pen, fx, topY + 5, {
        mouth: p.mouth,
        blink: blinking(t, lk.seed),
        span: Math.max(2, Math.round(5 * cs)),
        blush: cs > 0.7,
      });
    }

    // The sombrero rides the head but lags a beat behind the hop.
    const lift = Math.max(-1, Math.min(2.5, (prev.hop - p.hop) * 0.9));
    const tilt = p.lean * 0.05 + Math.sin(p.spin) * 0.12;
    sombrero(pen, topX, topY - r * 0.55 - lift, { ramp: lk.hat, band: lk.band, w: lk.hatW, tilt });

    this.s.finish({ ink: P.ink, rimColor: P.sunHalo, rimDir: [1, 0], rimK: 0.25 });
    this.s.drawTo(out, this.x, this.y);
  }
}
