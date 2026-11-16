import type { PixelBuffer } from '../../../engine/buffer';
import { hex, mix, scale } from '../../../engine/color';
import { lerp, smoothstep, TAU } from '../../../engine/math';
import { cyc, osc } from '../timing';
import { Sprite } from '../../../engine/pen';
import { P, RAMPS } from '../palette';
import { blinking, EYE, GLINT, local } from './rig';

/* ─────────────────────────────── The angler ─────────────────────────────── */

/**
 * A frog in a wide straw hat, fishing from a mossy stone. Every sixteen
 * seconds the float bobs, dips, and the frog strikes — and, as ever,
 * recasts with nothing to show for it.
 */
export class Frog {
  private s = new Sprite(64, 50, 34, 38);
  constructor(
    readonly x: number,
    readonly y: number,
    /** Where the float rests on the water. */
    readonly fx: number,
    readonly fy: number,
  ) {}

  draw(buf: PixelBuffer, t: number, isWater: (x: number, y: number) => boolean): void {
    const u = local(t, 2); // 16 s
    const R = RAMPS;
    // Phases: 0–8 waiting · 8–9.6 nibbles · 9.6–10.2 strike · 10.2–11.4 float flies back out · 11.4+ settle.
    const strike = smoothstep(9.6, 9.9, u) * (1 - smoothstep(10.4, 11.4, u));
    const throat = Math.max(0, osc(t, 22));
    const p = this.s.begin(true); // faces left, toward the pond

    // Rod: butt in his hands, tip out over the water. Strike lifts it.
    const tipX = 24 - strike * 4;
    const tipY = -24 - strike * 10 + osc(t, 6) * 0.6;
    // Hat brim behind, body, then hat crown.
    p.ellipse(0, -6, 7, 5, R.frog);
    p.ellipse(1, -4, 4.5, 3, R.frogBelly, { ink: false });
    p.ellipse(-5, -2, 3.5, 2, R.frog); // haunch
    p.ellipse(3, -1, 2.5, 1, R.frog.lo); // foot
    // Throat pouch pulses.
    p.ellipse(4, -7 + throat * 0.4, 2 + throat * 1.2, 1.5 + throat, R.frogBelly, { ink: false });
    // Eyes on top of the head.
    const blink = blinking(t, 11, 6, 0.18);
    for (const ex of [1, 5]) {
      p.ellipse(ex, -11, 2, 2, R.frog);
      if (blink) p.px(ex, -11, R.frog.lo);
      else {
        p.px(ex, -11, EYE);
        p.px(ex - 1, -12, GLINT);
      }
    }
    p.line(4, -6, 7, -6, R.frog.lo); // smile
    // Straw hat.
    p.ellipse(2, -13, 8, 1.8, R.straw);
    p.ellipse(2, -15, 4, 2.5, R.straw);
    p.line(-1, -14, 5, -14, P.chardCrimson); // hat band
    // Arm and rod.
    p.stroke([[3, -6, 1.3], [7, -8, 1.1]], R.frog);
    p.line(6, -6, tipX, tipY, R.wood.mid);
    p.ellipse(7, -8, 1.3, 1.3, R.frog);
    this.s.finish({ rimColor: P.warm, rimDir: [-1, 0], rimK: 0.3 });
    this.s.drawTo(buf, this.x, this.y);

    // Float: bobbing, nibbled, then yanked out in an arc and recast.
    const tx = this.x - tipX; // sprite is mirrored
    const ty = this.y + tipY;
    let fx = this.fx;
    let fy = this.fy + Math.round(osc(t, 20) * 0.5);
    let under = false;
    if (u > 8 && u < 9.6) {
      const nib = Math.sin((u - 8) * 14);
      fy += nib > 0.4 ? 1 : 0;
      under = u > 9.1 && nib > 0.6;
    }
    let flying = false;
    if (u >= 9.6 && u < 11.4) {
      flying = true;
      const k = (u - 9.6) / 1.8;
      // Up toward the rod tip and back out in a lazy arc.
      const ax = lerp(this.fx, tx - 6, Math.sin(k * Math.PI));
      fx = ax;
      fy = lerp(this.fy, ty + 6, Math.sin(k * Math.PI)) - Math.sin(k * Math.PI) * 6;
    }
    // Line: a sagging curve from the tip to the float.
    const sag = flying ? 2 : 6;
    const n = Math.ceil(Math.hypot(fx - tx, fy - ty));
    for (let i = 0; i <= n; i++) {
      const k = i / n;
      const x = lerp(tx, fx, k);
      const y = lerp(ty, fy, k) + Math.sin(k * Math.PI) * sag;
      buf.blend(x, y, hex('#d9ddd2'), 0.5);
    }
    if (!under) {
      buf.set(fx, fy - 1, P.chardCrimson);
      buf.set(fx, fy, P.chardIvory);
      if (!flying && isWater(Math.round(fx), Math.round(fy + 1))) buf.blend(fx - 1, fy + 1, P.waterHi, 0.6);
    }
    // Rings when the float plops back in, and while nibbled.
    const ringAge = u >= 11.4 ? u - 11.4 : u > 8 && u < 9.6 ? ((u - 8) % 0.5) : -1;
    if (ringAge >= 0 && ringAge < 1) {
      const r = 1 + ringAge * 6;
      for (let a = 0; a < 24; a++) {
        const x = Math.round(this.fx + Math.cos((a / 24) * TAU) * r);
        const y = Math.round(this.fy + 1 + Math.sin((a / 24) * TAU) * r * 0.35);
        if (isWater(x, y)) buf.blend(x, y, P.waterHi, 0.7 * (1 - ringAge));
      }
    }
  }
}

/* ─────────────────────────────── The owl ─────────────────────────────── */

/** An owl dozing in her hollow; she follows the traveller with her eyes. */
export function drawOwl(buf: PixelBuffer, t: number, x: number, y: number, watchX: number | null): void {
  const R = RAMPS;
  // Slow lids: half-closed most of the time, wide when someone passes.
  const awake = watchX !== null ? 1 : 0;
  const lid = blinking(t, 88, 3, 0.35) ? 1 : awake ? 0.1 : 0.55;
  const tilt = Math.round(osc(t, 3) * 0.6);
  const body = R.owl;
  // Body (shadowed in the hollow).
  for (let j = -2; j < 10; j++)
    for (let i = -6; i <= 6; i++) {
      if ((i * i) / 36 + ((j - 3) * (j - 3)) / 49 > 1) continue;
      const c = j > 3 ? scale(body.mid, 0.6) : body.mid;
      buf.set(x + i, y + j, (i + j) % 3 === 0 ? scale(c, 0.85) : c);
    }
  // Facial disc.
  for (const ex of [-3, 3]) {
    for (let j = -3; j <= 3; j++)
      for (let i = -3; i <= 3; i++) if (i * i + j * j <= 9) buf.set(x + ex + i, y + tilt * (ex > 0 ? 1 : 0) + j - 2, R.owlFace.mid);
  }
  // Ear tufts.
  buf.set(x - 5, y - 6, body.lo);
  buf.set(x - 6, y - 7, body.lo);
  buf.set(x + 5, y - 6 + tilt, body.lo);
  buf.set(x + 6, y - 7 + tilt, body.lo);
  // Eyes: amber with pupils looking toward the traveller.
  const look = watchX === null ? 0 : Math.max(-1, Math.min(1, Math.round((watchX - x) / 80)));
  for (const ex of [-3, 3]) {
    const cx = x + ex;
    const cy = y - 2 + (ex > 0 ? tilt : 0);
    for (let j = -2; j <= 2; j++)
      for (let i = -2; i <= 2; i++) if (i * i + j * j <= 4) buf.set(cx + i, cy + j, hex('#e8a53a'));
    buf.set(cx + look, cy, EYE);
    buf.set(cx + look, cy + 1, EYE);
    buf.set(cx - 1, cy - 1, GLINT);
    // Lids come down from the top.
    const rows = Math.round(lid * 5);
    for (let j = 0; j < rows; j++)
      for (let i = -2; i <= 2; i++) if (i * i + (j - 2) * (j - 2) <= 5) buf.set(cx + i, cy - 2 + j, R.owlFace.lo);
  }
  // Beak.
  buf.set(x, y, hex('#3a3128'));
  buf.set(x, y + 1, hex('#3a3128'));
}

/* ─────────────────────────────── The ducks ─────────────────────────────── */

/**
 * A white duck and her four saffron ducklings paddling a slow lap of the pond,
 * once per loop, with wakes and wobbly reflections.
 */
export class Ducks {
  private big = new Sprite(26, 22, 12, 16);
  private small = new Sprite(14, 12, 6, 9);
  constructor(
    readonly cx: number,
    readonly cy: number,
    readonly rx: number,
    readonly ry: number,
  ) {}

  private pos(t: number, lag: number): { x: number; y: number; right: boolean; depth: number } {
    const a = TAU * (cyc(t, 1, 0.3) - lag);
    const x = this.cx + Math.cos(a) * this.rx;
    const y = this.cy + Math.sin(a) * this.ry;
    // d/da of x is -sin(a): moving right when sin(a) < 0 (along the far side).
    return { x, y, right: Math.sin(a) < 0, depth: Math.sin(a) };
  }

  draw(buf: PixelBuffer, t: number, isWater: (x: number, y: number) => boolean): void {
    const birds: Array<{ lag: number; big: boolean }> = [
      { lag: 0, big: true },
      { lag: 0.035, big: false },
      { lag: 0.062, big: false },
      { lag: 0.088, big: false },
      { lag: 0.112, big: false },
    ];
    // Far ones first.
    const placed = birds.map((b, i) => ({ ...b, i, ...this.pos(t, b.lag) })).sort((a, b) => a.y - b.y);
    for (const b of placed) {
      const bob = Math.round(osc(t, 26, b.i * 0.21) * 0.6);
      const sp = b.big ? this.big : this.small;
      this.paintDuck(sp, b.big, !b.right, t, b.i);
      const x = Math.round(b.x);
      const y = Math.round(b.y) + bob;
      // Wake: two faint lines trailing behind.
      const dir = b.right ? -1 : 1;
      for (let k = 2; k < (b.big ? 12 : 7); k++) {
        const wx = x + dir * k * 1.2;
        const spread = k * 0.3;
        if (isWater(Math.round(wx), Math.round(y + spread))) buf.blend(wx, y + spread, P.waterHi, 0.45 * (1 - k / 12));
        if (isWater(Math.round(wx), Math.round(y - spread * 0.6))) buf.blend(wx, y - spread * 0.6, P.waterHi, 0.3 * (1 - k / 12));
      }
      // Reflection: the sprite flipped vertically, darkened and broken by ripples.
      const { w, h, data } = sp.buf;
      for (let j = 0; j < h; j++)
        for (let i = 0; i < w; i++) {
          const c = data[j * w + i];
          if (!c) continue;
          const ry = y + (sp.ay - j);
          const rx = x - sp.ax + i + Math.round(Math.sin(ry * 1.4 + TAU * cyc(t, 16)) * 0.8);
          if (ry <= y || !isWater(rx, ry) || (ry + rx) % 2 === 0) continue;
          buf.set(rx, ry, mix(c, P.water, 0.55));
        }
      sp.drawTo(buf, x, y);
    }
  }

  private paintDuck(sp: Sprite, big: boolean, flip: boolean, t: number, i: number): void {
    const p = sp.begin(flip);
    const bodyCol = big ? RAMPS.badgerWhite : RAMPS.straw;
    const peck = big ? 0 : (cyc(t, 8, i * 0.27) < 0.06 ? 1 : 0);
    if (big) {
      p.ellipse(0, -3, 7, 3.4, bodyCol);
      p.poly([[-7, -4], [-10, -7], [-6, -2]], bodyCol); // tail
      p.ellipse(-1, -4, 4, 1.6, bodyCol.lo, { ink: false }); // wing
      p.stroke([[4, -5, 1.6], [5, -9, 1.5]], bodyCol);
      p.ellipse(6, -11, 2.6, 2.2, bodyCol);
      p.poly([[8, -11], [11, -10.5], [8, -9.5]], P.chardSaffron, { ink: false });
      p.px(6, -12, EYE);
    } else {
      p.ellipse(0, -2, 3.4, 2.2, bodyCol);
      p.ellipse(3, -5 + peck, 2, 1.8, bodyCol);
      p.px(5, -5 + peck, P.chardOrange);
      p.px(3, -6 + peck, EYE);
    }
    sp.finish({});
  }
}
