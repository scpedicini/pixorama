import type { PixelBuffer } from '../../../engine/buffer';
import { mix } from '../../../engine/color';
import { clamp, smoothstep, track } from '../../../engine/math';
import { osc } from '../timing';
import { curve } from '../../../engine/mask';
import { Sprite } from '../../../engine/pen';
import type { Garden, Leaf, Plant } from '../garden';
import { P, RAMPS } from '../palette';
import { blinking, EYE, GLINT, local, NOSE, PINK, rotator } from './rig';

/**
 * Brother Mattias of the chard beds: grey hood, green habit, rope belt.
 * Every eight seconds he bends, tugs a leaf free, turns, drops it in the
 * basket, pulls his hood snug and squints up into the rain.
 */
export class Mouse {
  private s = new Sprite(60, 54, 28, 44);
  readonly plant: Plant;
  private leaf: Leaf;

  constructor(
    readonly x: number,
    readonly y: number,
    private garden: Garden,
  ) {
    // The plant just to his right; he picks its most left-leaning leaf.
    this.plant = garden.plants.reduce((a, b) => (Math.hypot(b.x - (x + 22), b.y - y) < Math.hypot(a.x - (x + 22), a.y - y) ? b : a));
    this.leaf = this.plant.leaves.reduce((a, b) => (b.a < a.a ? b : a));
  }

  draw(buf: PixelBuffer, t: number): void {
    const u = local(t, 4); // 8 s cycle
    const R = RAMPS;
    const bend = track([[0, 0], [1.0, 0], [1.6, 1], [3.2, 1], [3.6, 0.2], [4.2, 0], [8, 0]], u);
    const tug = u > 1.6 && u < 3.2 ? Math.sin((u - 1.6) * 22) * (u - 1.6) * 0.5 : 0;
    const back = u > 3.2 && u < 3.7 ? -Math.sin(((u - 3.2) / 0.5) * Math.PI) * 2 : 0;
    const facingLeft = u > 4.3 && u < 5.4;
    const holding = u > 3.2 && u < 5.0;
    const place = smoothstep(4.5, 4.9, u) * (1 - smoothstep(5.0, 5.3, u));
    const wipe = smoothstep(5.8, 6.1, u) * (1 - smoothstep(6.5, 6.8, u));
    const lookUp = smoothstep(6.8, 7.1, u) * (1 - smoothstep(7.6, 7.9, u));
    const breath = Math.round(osc(t, 12) * 0.5);

    // The plant first (he stands in front of it), with the picked leaf behaving.
    const pl = this.plant;
    let leafScale = 1;
    let pull: [number, number] | undefined;
    if (u > 1.6 && u < 3.2) pull = [-(u - 1.6) * 1.5 + tug, (u - 1.6) * 0.8];
    if (u >= 3.2) leafScale = clamp((u - 5.5) / 2.4); // regrows while he isn't looking
    this.garden.drawPlant(buf, t, pl, this.leaf);
    this.garden.drawLeaf(buf, t, pl.x, pl.y, this.leaf, { scale: u < 3.2 ? 1 : leafScale, pull });

    const p = this.s.begin(facingLeft);
    const hip: [number, number] = [0, -10];
    const rot = rotator(hip[0], hip[1], bend * 0.75 + tug * 0.05);
    const look = lookUp * -0.35;

    // Tail: long, thin and pink, swishing.
    const sw = osc(t, 10) * 2;
    p.stroke(curve(-5, -4, -16, 0 + sw * 0.3, -21, -6 + sw, 1.1, 0.5, 10), R.mousePink, { ink: false });
    // Feet.
    p.ellipse(-3, -1, 2.4, 1.2, R.mousePink);
    p.ellipse(3 + back * 0.3, -1, 2.4, 1.2, R.mousePink);

    // Habit: lower skirt stays planted, upper body rotates about the hip.
    p.poly([[-6, -11], [6, -11], [8, -2], [-8, -2]], R.robeGreen);
    const ub = (x: number, y: number) => rot(x + back * 0.4, y + breath);
    p.poly([ub(-5, -21), ub(5, -21), ub(7, -10), ub(-6, -10)], R.robeGreen);
    // Rope belt with a dangling knot.
    const [bx0, by0] = ub(-6, -12);
    const [bx1, by1] = ub(7, -12);
    p.line(bx0, by0, bx1, by1, R.wicker.hi);
    p.line(bx1 - 2, by1, bx1 - 1, by1 + 6, R.wicker.mid);

    // Hood and face.
    const [hx, hy] = ub(1, -25);
    const fl = rotator(hx, hy, look);
    const F = (x: number, y: number) => fl(hx + x, hy + y);
    // Ear sticking out of the hood (twitches).
    const tw = blinking(t, 61, 4, 0.25) ? 1 : 0;
    p.ellipse(...F(-3, -6 - tw), 3.4, 3.4, R.mouseFur);
    p.ellipse(...F(-3, -6 - tw), 2, 2, R.mousePink, { ink: false });
    p.ellipse(...F(0, 0), 7, 6.5, R.hoodGrey);
    p.ellipse(...F(3.5, 1), 4.6, 4, R.mouseFur);
    p.ellipse(...F(7.5, 2), 2.8, 2, R.mouseFur);
    p.px(...F(10, 1.5), PINK);
    p.px(...F(10, 2.5), NOSE);
    const blink = blinking(t, 47);
    if (blink || lookUp > 0.5) p.px(...F(5, -0.5), R.mouseFur.lo);
    else {
      p.px(...F(5, -1), EYE);
      p.px(...F(5, -2), GLINT);
    }
    // Whiskers.
    p.px(...F(9, 4), mix(P.chardIvory, P.fog, 0.3));
    p.px(...F(11, 4), mix(P.chardIvory, P.fog, 0.3));
    // Hood brim and scarf.
    p.stroke([F(-5, -3).concat(1.8) as [number, number, number], F(2, -5).concat(1.6) as [number, number, number], F(6, -3).concat(1.1) as [number, number, number]], R.hoodGrey);
    p.ellipse(...ub(0, -20), 6, 2.4, R.hoodGrey);

    // Arm: reaching to the plant, holding the leaf, placing, or wiping the brow.
    const [sx, sy] = ub(2, -18);
    let hxp: number;
    let hyp: number;
    if (wipe > 0.01) {
      // Tugs the front of his hood down against the rain (arm passes behind the face).
      [hxp, hyp] = F(-2 + Math.sin(u * 9) * 0.6, -6);
      hxp = sx + (hxp - sx) * wipe;
      hyp = sy + 4 + (hyp - sy - 4) * wipe;
    } else if (bend > 0.1 && !holding) {
      [hxp, hyp] = ub(10, -12);
    } else if (holding) {
      [hxp, hyp] = [7 + place * 2, -16 + place * 8];
    } else {
      [hxp, hyp] = [5, -12 + breath];
    }
    p.stroke([[sx, sy, 2], [hxp, hyp, 1.6]], R.robeGreen);
    p.ellipse(hxp, hyp, 1.4, 1.3, R.mousePink);

    // The picked leaf in his paw.
    if (holding && place < 0.9) {
      const lc = this.leaf.color;
      p.line(hxp, hyp, hxp + 2, hyp + 4, lc);
      p.ellipse(hxp + 2, hyp - 5, 2.6, 5, { lo: P.chardLeafDark, mid: P.chardLeaf, hi: P.chardLeafLight }, undefined, 0.3);
      p.line(hxp + 1, hyp - 1, hxp + 3, hyp - 8, lc);
    }

    this.s.finish({ rimColor: P.fog, rimDir: [-1, -1], rimK: 0.25 });
    this.s.drawTo(buf, this.x + Math.round(back), this.y);
  }
}
