import type { PixelBuffer } from '../../../engine/buffer';
import { mix } from '../../../engine/color';
import { lerp, TAU } from '../../../engine/math';
import { Sprite } from '../../../engine/pen';
import { rand } from '../../../engine/rng';
import { P, RAMPS } from '../palette';
import { BEATS, beats } from '../timing';
import { blinking, column, face, shadow, SUNWARD, tube } from './kit';

const fract = (x: number) => x - Math.floor(x);

/**
 * The fiddler: a slender cereus in a lees-dark waistcoat and red
 * neckerchief, eyes shut, sawing away with the violin tucked under his chin.
 */
export class Violinist {
  private s = new Sprite(70, 90, 35, 82);
  /** Where the violin's scroll is this frame, for the notes. */
  readonly scroll = { x: 0, y: 0 };

  constructor(
    readonly x: number,
    readonly y: number,
  ) {}

  drawShadow(out: PixelBuffer): void {
    shadow(out, this.x, this.y + 1, 9, 3, 0.8);
  }

  draw(out: PixelBuffer, t: number): void {
    const b = beats(t);
    const phrase = Math.floor(b / 8);
    const pen = this.s.begin(false);
    const r = 5.5;
    // Sway with the phrase; a soulful lean-in every fourth phrase.
    const lean = 2.2 * Math.sin((Math.PI * b) / 4) + (phrase % 4 === 3 ? -1.5 * Math.sin((Math.PI * (b % 8)) / 8) : 0);
    const bob = Math.abs(Math.sin(Math.PI * b)) * 0.8;
    const hipY = -8 + bob * 0.5;
    const topY = hipY - 34 + bob;
    const topX = lean;

    // Legs: the right foot taps on every beat.
    const tap = Math.max(0, Math.sin(Math.PI * fract(b))) * 1.6;
    tube(pen, [[-2.5, hipY, 2.6], [-3, -1, 2.4]], RAMPS.saguaro);
    tube(pen, [[2.5, hipY, 2.6], [3.5, -1 - tap, 2.4]], RAMPS.saguaro);

    column(pen, { x0: 0, y0: hipY + 2, x1: topX, y1: topY, r, ramp: RAMPS.saguaro, ribs: 6 });

    // Waistcoat: two panels down the front sides, gold-trimmed, buttoned.
    for (let py = Math.round(topY + 12); py <= hipY + 1; py++) {
      const k = (hipY - py) / (hipY - topY);
      const cx = lerp(0, topX, k);
      for (let px = Math.ceil(cx - r); px <= cx + r - 1; px++) {
        const n = (px + 0.5 - cx) / r;
        if (Math.abs(n) < 0.32) continue;
        pen.px(px, py, Math.abs(n) < 0.45 ? P.gold : n > 0.55 ? RAMPS.vest.hi : RAMPS.vest.mid);
      }
    }
    // Neckerchief knotted under the chin.
    pen.poly([[topX - 4, topY + 10], [topX + 4, topY + 10], [topX, topY + 15]], RAMPS.scarf, SUNWARD);

    // Violin: body against the shoulder, neck reaching out to the right.
    const vx = topX + 6.5;
    const vy = topY + 13;
    pen.ellipse(vx, vy, 4.2, 2.6, RAMPS.violin, SUNWARD, -0.42);
    const sx = vx + 11;
    const sy = vy - 5.5;
    this.scroll.x = this.x + sx;
    this.scroll.y = this.y + sy;

    // Left arm (ours: right) holds the neck; the bow arm saws, one stroke a beat.
    tube(pen, [[topX + 4, topY + 17, 2.2], [topX + 11, topY + 18, 2], [sx - 1, sy + 1, 1.9]], RAMPS.saguaro);
    const fast = phrase % 4 !== 3;
    const u = fast ? fract(b) : fract(b / 2);
    const stroke = Math.cos(TAU * u);
    const dx = -0.86;
    const dy = 0.5;
    const cx = vx - 0.5;
    const cy = vy - 1;
    const q = 9 + stroke * 6;
    const fx = cx + dx * q;
    const fy = cy + dy * q;
    tube(pen, [[topX - 4, topY + 17, 2.2], [topX - 10 + stroke, topY + 21, 2], [fx, fy, 1.9]], RAMPS.saguaro);

    face(pen, topX + 1.5, topY + 3, { mouth: 0, happy: true, blush: true, span: 5 });
    // A gold earring.
    pen.px(Math.round(topX - 5), Math.round(topY + 6), P.gold);

    this.s.finish({ ink: P.ink, rimColor: P.sunHalo, rimDir: [1, 0], rimK: 0.25 });

    // Neck, strings and scroll, then the bow: too fine to outline.
    pen.line(vx + 2, vy - 1, sx, sy, RAMPS.woodDark.mid);
    pen.px(Math.round(sx), Math.round(sy) - 1, RAMPS.woodDark.lo);
    pen.px(Math.round(sx) + 1, Math.round(sy) - 1, RAMPS.woodDark.lo);
    pen.line(vx - 2, vy + 1, vx + 2, vy - 1, P.lip);
    const tipX = fx - dx * 22;
    const tipY = fy - dy * 22;
    pen.line(fx, fy, tipX, tipY, RAMPS.woodDark.mid);
    pen.line(fx + 0.5, fy + 1, tipX + 0.5, tipY + 1, P.hair);
    this.s.drawTo(out, this.x, this.y);
  }
}

/** Steel-pan strike pattern per bar, in eighths: the right hand and the left hand. */
const HITS_R = [0, 3, 6];
const HITS_L = [2, 4, 5, 7];

/** Eighths since the last hit and until the next one, for a pattern repeating every bar. */
export function hitClock(e: number, hits: readonly number[]): { since: number; until: number; index: number } {
  const bar = Math.floor(e / 8);
  const inBar = e - bar * 8;
  let last = -Infinity;
  let lastI = 0;
  for (let i = 0; i < hits.length; i++) if (hits[i] <= inBar) {
    last = hits[i];
    lastI = i;
  }
  if (last === -Infinity) {
    last = hits[hits.length - 1] - 8;
    lastI = hits.length - 1 - hits.length;
  }
  let next = hits.find((h) => h > inBar);
  if (next === undefined) next = hits[0] + 8;
  // Wrap the hit count so the strike before the top of the loop (index -1) is the bar-16 hit it really is.
  const perLoop = (BEATS / 4) * hits.length;
  const index = (((bar * hits.length + lastI) % perLoop) + perLoop) % perLoop;
  return { since: inBar - last, until: next - inBar, index };
}

/**
 * The pan man: a golden barrel cactus in a blue bandana, rolling out a
 * calypso strum on a steel drum. The pan sits in front of him, so it is
 * drawn as its own layer after him.
 */
export class PanMan {
  private s = new Sprite(64, 64, 32, 56);
  private pan = new Sprite(40, 30, 20, 24);
  readonly emit = { x: 0, y: 0 };
  /** Strike strength this frame (0..1) and where, for the notes and sparkles. */
  strike = 0;

  constructor(
    readonly x: number,
    readonly y: number,
  ) {}

  private surfaceY = -13;
  private dents: Array<readonly [number, number]> = [[-6, 0], [-1, -1.2], [4, -0.6], [7, 0.6], [-3, 1.4], [2, 1.2]];

  drawShadow(out: PixelBuffer): void {
    shadow(out, this.x, this.y + 3, 15, 4, 0.8);
  }

  /** The player, behind his pan. */
  draw(out: PixelBuffer, t: number): void {
    const b = beats(t);
    const e = b * 2;
    const pen = this.s.begin(false);
    const bounce = Math.abs(Math.sin(Math.PI * b));
    const hipY = -13 - bounce * 1.5;
    const by = hipY;
    // Stubby legs under the ball.
    tube(pen, [[-3.5, hipY + 6, 2.4], [-4, -1, 2.2]], RAMPS.golden);
    tube(pen, [[3.5, hipY + 6, 2.4], [4, -1, 2.2]], RAMPS.golden);

    // Body: a squat ball of gold-spined ribs.
    column(pen, { x0: 0, y0: hipY, x1: 0, y1: hipY - 10 + bounce * 0.5, r: 10, ramp: RAMPS.golden, ribs: 12, areole: P.bloomYellow, roundBottom: true, dome: 0.9 });
    // Bandana round the crown, tails flicking behind.
    const bandY = Math.round(hipY - 16 + bounce * 0.5);
    for (let i = -8; i <= 8; i++) pen.px(i, bandY + (Math.abs(i) > 6 ? 1 : 0), Math.abs(i) > 5 ? RAMPS.bandana.lo : i > 1 ? RAMPS.bandana.hi : RAMPS.bandana.mid);
    const flick = Math.round(Math.sin(TAU * b) * 1.2);
    pen.line(-9, bandY + 1, -12, bandY + 3 + flick, RAMPS.bandana.mid);
    pen.line(-9, bandY + 2, -11, bandY + 5 + flick, RAMPS.bandana.lo);

    const blink = blinking(t, 23);
    face(pen, 0, hipY - 13 + bounce * 0.5, { mouth: 0.25 + 0.5 * bounce, blink, blush: true, span: 6 });

    // Arms reach forward over the pan to the mallets.
    for (const [s, hits] of [[1, HITS_R], [-1, HITS_L]] as const) {
      const { since, until, index } = hitClock(e, hits);
      const lift = Math.min(1, since / 0.7) * Math.min(1, until / 0.9);
      const dent = this.dents[Math.floor(rand(index, s, 3) * this.dents.length)];
      const hx = s > 0 ? Math.max(1, dent[0]) : Math.min(-1, dent[0]);
      const hy = this.surfaceY - 5 - lift * 5;
      tube(pen, [[s * 8, by - 4, 2.6], [s * 12, by, 2.3], [hx + s * 3, hy, 2.1]], RAMPS.golden);
    }
    this.s.finish({ ink: P.ink, rimColor: P.sunHalo, rimDir: [1, 0], rimK: 0.25 });
    this.s.drawTo(out, this.x, this.y);
  }

  /** The steel pan and mallets, in front of the player. */
  drawPan(out: PixelBuffer, t: number): void {
    const b = beats(t);
    const e = b * 2;
    const pen = this.pan.begin(false);
    // Stand legs.
    pen.line(-7, -5, -9, 3, RAMPS.iron.mid);
    pen.line(7, -5, 9, 3, RAMPS.iron.mid);
    pen.line(0, -5, 0, 4, RAMPS.iron.lo);
    // Drum skirt, striped.
    for (let y = this.surfaceY + 2; y <= this.surfaceY + 8; y++)
      for (let x = -10; x <= 10; x++) {
        const n = x / 10;
        const stripe = (y - this.surfaceY) % 3 === 1;
        const base = stripe ? P.gold : n > 0.4 ? RAMPS.panSkirt.hi : n < -0.5 ? RAMPS.panSkirt.lo : RAMPS.panSkirt.mid;
        if (y === this.surfaceY + 8 && Math.abs(x) > 8) continue;
        pen.px(x, y, base);
      }
    // The playing surface, with its hammered note dents.
    pen.ellipse(0, this.surfaceY + 1, 11, 3.6, RAMPS.steel, SUNWARD);
    for (const [dx, dy] of this.dents) pen.px(Math.round(dx), Math.round(this.surfaceY + 1 + dy), mix(RAMPS.steel.lo, P.ink, 0.15));
    this.pan.finish({ ink: P.ink });

    // Mallets: thin sticks from the hands to rubber heads, a flash where they strike.
    this.strike = 0;
    for (const [s, hits] of [[1, HITS_R], [-1, HITS_L]] as const) {
      const { since, until, index } = hitClock(e, hits);
      const lift = Math.min(1, since / 0.7) * Math.min(1, until / 0.9);
      const dent = this.dents[Math.floor(rand(index, s, 3) * this.dents.length)];
      const hx = Math.round(dent[0]);
      const hy = Math.round(this.surfaceY + dent[1] - lift * 6);
      const handX = (s > 0 ? Math.max(1, dent[0]) : Math.min(-1, dent[0])) + s * 3;
      const handY = this.surfaceY - 5 - lift * 5;
      pen.line(handX, handY + 1, hx, hy, RAMPS.wood.hi);
      pen.px(hx, hy, P.tuna);
      pen.px(hx + 1, hy, P.tuna);
      if (since < 0.3) {
        const k = 1 - since / 0.3;
        this.strike = Math.max(this.strike, k);
        pen.px(hx - 2, hy, P.silverHi);
        pen.px(hx + 3, hy, P.silverHi);
        if (k > 0.5) {
          pen.px(hx, hy - 2, P.silverHi);
          pen.px(hx + 1, hy + 2, P.silverHi);
        }
      }
    }
    this.emit.x = this.x;
    this.emit.y = this.y + this.surfaceY - 6;
    this.pan.drawTo(out, this.x, this.y);
  }
}

/**
 * A little mammillaria with a ring of pink flowers for a crown, shaking a
 * pair of striped maracas in eighths and bouncing on every beat.
 */
export class Maracas {
  private s = new Sprite(50, 50, 25, 44);
  readonly emit = { x: 0, y: 0 };

  constructor(
    readonly x: number,
    readonly y: number,
  ) {}

  drawShadow(out: PixelBuffer, t: number): void {
    const hop = Math.abs(Math.sin(Math.PI * beats(t))) * 2;
    shadow(out, this.x, this.y + 1, 9 - hop, 2.6, 0.8);
  }

  draw(out: PixelBuffer, t: number): void {
    const b = beats(t);
    const pen = this.s.begin(false);
    const p = fract(b);
    const hop = Math.sin(Math.PI * p) * 2.5;
    const squash = p < 0.12 ? 1 : 0;
    // Legs.
    tube(pen, [[-2.5, -5 - hop, 2], [-3, -1 - hop * 0.6, 1.9]], RAMPS.ball);
    tube(pen, [[2.5, -5 - hop, 2], [3, -1 - hop * 0.6, 1.9]], RAMPS.ball);
    // Round body, studded with white spines rather than ribs.
    const y0 = -9 - hop + squash;
    column(pen, { x0: 0, y0, x1: 0, y1: y0 - 4 + squash, r: 8 + squash * 0.6, ramp: RAMPS.ball, ribs: 0, roundBottom: true, dome: 0.95 });
    for (let j = -7; j <= 4; j += 3)
      for (let i = -6; i <= 6; i += 3) {
        const ox = (j / 3) & 1 ? 1.5 : 0;
        if ((i + ox) ** 2 / 49 + (j + 2) ** 2 / 64 > 0.75) continue;
        pen.px(Math.round(i + ox), Math.round(y0 - 2 + j), P.areole);
      }
    // Crown of pink blossoms.
    const cy = y0 - 12 + squash;
    for (let k = -2; k <= 2; k++) {
      const fx = k * 2.6;
      const fy = cy + Math.abs(k) * 0.9;
      pen.ellipse(fx, fy, 1.5, 1.3, { lo: P.tuna, mid: P.flower, hi: P.flowerHi }, { ...SUNWARD, ink: false });
    }
    face(pen, 0, y0 - 6, { mouth: 0.4 + 0.6 * Math.sin(Math.PI * p), happy: (Math.floor(b) & 3) === 0, blush: true, span: 5 });

    // Maracas, alternating up and down twice a beat.
    const shake = Math.sin(TAU * 2 * b);
    for (const s of [-1, 1]) {
      const hy = y0 - 2 - s * shake * 3;
      const hx = s * 13;
      tube(pen, [[s * 6, y0, 2], [s * 10, y0 + 1, 1.8], [hx, hy, 1.8]], RAMPS.ball);
      pen.line(hx, hy, hx + s, hy - 4, RAMPS.wood.mid);
      pen.ellipse(hx + s * 1.5, hy - 7, 2.6, 3.2, RAMPS.maraca, SUNWARD, s * 0.25);
    }
    this.s.finish({ ink: P.ink, rimColor: P.sunHalo, rimDir: [1, 0], rimK: 0.25 });
    // Zigzag bands on the maracas, after the ink.
    for (const s of [-1, 1]) {
      const hy = y0 - 2 - s * shake * 3;
      const mx = Math.round(s * 13 + s * 1.5);
      const my = Math.round(hy - 7);
      for (let i = -2; i <= 2; i++) pen.px(mx + i, my + (i & 1), i & 1 ? P.gold : P.white);
    }
    this.emit.x = this.x;
    this.emit.y = this.y + y0 - 16;
    this.s.drawTo(out, this.x, this.y);
  }
}
