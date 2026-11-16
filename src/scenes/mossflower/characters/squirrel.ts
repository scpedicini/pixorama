import type { PixelBuffer } from '../../../engine/buffer';
import { mix } from '../../../engine/color';
import { smoothstep } from '../../../engine/math';
import { osc, step } from '../timing';
import { curve } from '../../../engine/mask';
import { Sprite } from '../../../engine/pen';
import { rand } from '../../../engine/rng';
import { branchAtX } from '../layout';
import { P, RAMPS } from '../palette';
import { blinking, EYE, GLINT, local, NOSE } from './rig';

/**
 * A red squirrel up on the great branch, using her own tail as an umbrella,
 * nibbling an acorn by lamplight. Now and then she shakes the rain off her
 * tail in a spray of drops.
 */
export class Squirrel {
  private s = new Sprite(56, 56, 26, 46);
  readonly x: number;
  readonly y: number;

  constructor(x: number) {
    const b = branchAtX(x);
    this.x = x;
    this.y = Math.round(b.y - b.r + 1.5);
  }

  draw(buf: PixelBuffer, t: number): void {
    const R = RAMPS;
    const u = local(t, 4); // 8 s cycle
    // 0–4.6 nibble, 4.6–6.4 lower acorn & look about, 6.4–8 nibble again.
    const nibbling = u < 4.6 || u > 6.4;
    const lower = smoothstep(4.4, 4.8, u) * (1 - smoothstep(6.2, 6.6, u));
    const look = u > 5 && u < 6 ? -1 : 0; // glance back toward the kites
    const chew = nibbling ? step(t, 256, 2, 0.43) : 0;
    // Tail shake once per 16 s.
    const ts = local(t, 2);
    const shaking = ts > 9 && ts < 9.7;
    const shake = shaking ? Math.sin(ts * 70) * 1.6 : 0;
    const sway = osc(t, 5) * 0.8 + shake;

    const p = this.s.begin(false);
    // Tail: a plume rising behind her back, the tip curling away like a fern.
    const tail = [
      ...curve(-4, -3, -13, -5 + sway * 0.2, -11, -15, 2.6, 3.9, 6),
      ...curve(-11, -15, -9, -25 + sway * 0.4, -15 + sway, -26, 3.9, 2.2, 6),
    ];
    p.stroke(tail, R.squirrel, { light: [1, -1], shadow: 2 });
    // Fur fringe along the outer edge and a dark core line.
    for (let i = 2; i < tail.length; i += 2) {
      const [x, y, r] = tail[i];
      p.px(Math.round(x - r - 0.5), Math.round(y), R.squirrel.hi);
      p.px(Math.round(x - r + 0.5), Math.round(y + 1), R.squirrel.hi);
    }
    p.stroke(curve(-8, -6, -12, -12, -11, -17, 0.6, 0.6, 4), R.squirrel.lo, { ink: false });

    // Haunch, body, belly.
    p.ellipse(-1, -5, 5.5, 4.5, R.squirrel);
    p.ellipse(1, -11, 4.5, 6.5, R.squirrel);
    p.ellipse(2.5, -10, 2.6, 5, R.squirrelCream, { ink: false });
    p.ellipse(4, -1, 3, 1.3, R.squirrel.lo); // foot
    // Satchel strap and bag.
    p.line(-1, -16, 3, -7, R.satchel.lo);
    p.ellipse(-3, -7, 2.5, 2.2, R.satchel);

    // Head.
    const hx = 3 + (lower ? 0 : 0.5);
    const hy = -19 + Math.round(lower * 1) + (chew && nibbling ? 0 : 0);
    p.ellipse(hx, hy, 4.5, 4, R.squirrel);
    p.ellipse(hx + 4 + look * 2, hy + 1, 2.5, 2, R.squirrel);
    p.ellipse(hx + 2 + look, hy + 2, 2.5, 1.6, R.squirrelCream, { ink: false });
    p.px(hx + 6 + look * 4, hy + 1 - chew, NOSE);
    // Ears with tufts (one twitches now and then).
    const twitch = blinking(t, 55, 4, 0.2) ? -1 : 0;
    p.poly([[hx - 3, hy - 2], [hx - 1, hy - 3], [hx - 3, hy - 8 + twitch]], R.squirrel);
    p.poly([[hx, hy - 3], [hx + 2, hy - 2], [hx + 1, hy - 8]], R.squirrel);
    p.px(hx - 3, hy - 9 + twitch, R.squirrel.lo);
    p.px(hx + 1, hy - 9, R.squirrel.lo);
    if (blinking(t, 23)) p.px(hx + 2 + look, hy - 1, R.squirrel.lo);
    else {
      p.px(hx + 2 + look, hy - 1, EYE);
      p.px(hx + 2 + look, hy - 2, GLINT);
    }

    // Paws + acorn: at the mouth while nibbling, lowered while looking about.
    const ax = hx + 5 - lower * 1;
    const ay = hy + 4 + lower * 5 + (chew && nibbling ? 1 : 0);
    p.stroke([[2, -14, 1.4], [ax - 1, ay + 1, 1.2]], R.squirrel);
    p.ellipse(ax, ay, 1.6, 1.9, R.wood);
    p.ellipse(ax, ay - 1.5, 1.8, 0.9, R.woodDark);
    // Crumbs when chewing.
    if (nibbling && step(t, 64, 3) === 0) p.px(ax + 1, ay + 3, R.wood.hi);

    this.s.finish({ rimColor: P.warm, rimDir: [1, 0], rimK: 0.55 });
    this.s.drawTo(buf, this.x, this.y);

    // Spray off the tail when she shakes it.
    if (ts > 9 && ts < 10.4) {
      const age = ts - 9;
      for (let i = 0; i < 9; i++) {
        const a = rand(i, 77) * Math.PI * 1.2 + Math.PI * 0.9;
        const v = 25 + rand(i, 78) * 30;
        const x = this.x - 6 + Math.cos(a) * v * age;
        const y = this.y - 26 + Math.sin(a) * v * age + 120 * age * age;
        buf.blend(x, y, mix(P.rain, P.rainWarm, 0.6), Math.max(0, 0.9 - age * 0.6));
      }
    }
  }
}
