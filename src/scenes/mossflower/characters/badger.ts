import type { PixelBuffer } from '../../../engine/buffer';
import { hex, mix } from '../../../engine/color';
import { lerp, smoothstep } from '../../../engine/math';
import { clock, cyc, osc, step } from '../timing';
import { Sprite } from '../../../engine/pen';
import { rand } from '../../../engine/rng';
import type { Light } from '../../../fx/light';
import { drawSmoke } from '../../../fx/smoke';
import { P, RAMPS } from '../palette';
import { blinking, EYE, GLINT, local, NOSE } from './rig';

/**
 * Old Brock, hood up against the drizzle, sits on a log stool stirring a
 * cauldron of chard soup over a little fire. Every sixteen seconds he lifts
 * the ladle, blows on it, tastes, and goes back to stirring.
 */
export class Badger {
  private s = new Sprite(64, 70, 26, 62);
  private pot = new Sprite(40, 34, 20, 30);
  constructor(
    readonly x: number,
    readonly y: number,
  ) {}

  get potX(): number {
    return this.x + 27;
  }

  fireLight(t: number): Light {
    const f = 0.8 + 0.12 * osc(t, 83) + 0.1 * (rand(Math.floor(cyc(t, 192, 0.61) * 192), 41) - 0.5);
    return { x: this.potX, y: this.y - 4, r: 52, color: P.fire, k: 0.5 * f };
  }

  draw(buf: PixelBuffer, t: number): void {
    const u = local(t, 2); // 16 s cycle
    // Ladle: stirring circle, or lifted to the mouth for a taste.
    const th = cyc(t, 16) * Math.PI * 2;
    const stirX = 20 + Math.cos(th) * 3;
    const stirY = -14 + Math.sin(th) * 1.2;
    const lift = smoothstep(10, 11.2, u) * (1 - smoothstep(12.6, 13.8, u));
    const hx = lerp(stirX, 17, lift);
    const hy = lerp(stirY, -32, lift);
    const breath = Math.round(osc(t, 8) * 0.6);
    const lean = Math.round(Math.cos(th) * 0.7 * (1 - lift));
    const tasting = u > 11.1 && u < 12.7;
    const blink = blinking(t, 7) || tasting;

    const p = this.s.begin(false);
    const R = RAMPS;
    // Log stool.
    p.poly([[-8, -10], [8, -10], [8, 0], [-8, 0]], R.wood);
    p.ellipse(0, -10, 8, 2.5, R.woodDark);
    p.ellipse(0, -10, 5, 1.5, R.wood.hi, { ink: false });

    // Cloak, back mass.
    const hy0 = -38 + breath;
    p.poly([[-13, hy0 + 6], [-3, hy0 + 1], [8, hy0 + 3], [13, -22], [15, -9], [-16, -8], [-18, -19]], R.cloakOlive);
    // Belly + legs.
    p.ellipse(3 + lean * 0.5, -20, 8, 10 + breath * 0.3, R.badgerGrey);
    p.ellipse(7, -11, 6, 4, R.badgerBlack);
    p.ellipse(12, -3, 4, 2.2, R.badgerBlack);
    p.ellipse(5, -2, 3.5, 2, R.badgerBlack);
    // A patch on the cloak (it's an old cloak).
    p.poly([[-12, -20], [-7, -21], [-6, -16], [-11, -15]], hex('#7d7448'));
    p.px(-10, -18, mix(P.ink, P.bark, 0.3));
    p.px(-8, -17, mix(P.ink, P.bark, 0.3));
    // Front fall of the cloak over his shoulder.
    p.poly([[-4, hy0 + 2], [-1, -24], [-4, -9], [-15, -8], [-13, hy0 + 8]], R.cloakOlive);

    // Hood (back of head).
    const hx0 = 1 + lean;
    p.ellipse(hx0, hy0 - 2, 10, 10, R.cloakOlive);
    // Head: white mask, snout, the black stripe through the eye.
    const fx = 6 + lean;
    const fy = hy0 - 1 + (tasting ? 1 : 0);
    p.ellipse(fx, fy, 7, 6, R.badgerWhite);
    p.ellipse(fx + 7, fy + 2, 5, 3, R.badgerWhite);
    p.ellipse(fx + 1, fy + 4, 5, 2, R.badgerGrey, { ink: false });
    p.stroke([[fx + 9, fy - 0.5, 1.1], [fx + 4, fy - 2, 2.2], [fx - 3, fy - 4, 2.8]], R.badgerBlack, { ink: false });
    p.ellipse(fx + 12, fy + 2, 1.8, 1.5, NOSE, { ink: false });
    p.px(fx + 11, fy + 1, GLINT);
    p.px(fx + 9, fy + 4, mix(P.ink, R.badgerGrey.mid, 0.4));
    if (blink) {
      p.px(fx + 4, fy - 1, hex('#5b5d5f'));
      p.px(fx + 5, fy - 1, hex('#5b5d5f'));
    } else {
      p.px(fx + 4, fy - 2, GLINT);
      p.px(fx + 5, fy - 2, EYE);
    }
    // Hood brim over the brow.
    p.stroke([[hx0 - 5, fy - 9, 2.2], [fx, fy - 8, 2], [fx + 5, fy - 6, 1.4]], R.cloakOlive);

    // Arm + paw + ladle.
    const sx = 5 + lean;
    const sy = hy0 + 8;
    const ex = lerp(11, 9, lift) + lean;
    const ey = lerp(-23, -27, lift);
    p.stroke([[sx, sy, 3.2], [ex, ey, 2.8], [hx, hy, 2.4]], R.cloakOlive);
    if (lift > 0.5) {
      // Ladle lifted: bowl near the snout.
      p.line(hx, hy, hx + 7, hy - 4, R.wood.lo);
      p.ellipse(hx + 8, hy - 4, 2, 1.2, R.iron);
      p.px(hx + 8, hy - 5, P.chardCrimson);
    } else {
      p.line(hx - 1, hy - 7, hx + 2, hy + 6, R.wood.mid);
      p.px(hx - 1, hy - 8, R.wood.lo);
    }
    p.ellipse(hx, hy, 2.2, 2, R.badgerBlack);
    this.s.finish({ rimColor: P.fire, rimDir: [1, 0], rimK: 0.4 });
    this.s.drawTo(buf, this.x, this.y);

    if (lift > 0.5) {
      // Blowing on the soup: little puffs.
      const lx = this.x + hx + 9;
      const ly = this.y + hy - 6;
      drawSmoke(buf, clock, t, lx, ly, { puffs: 4, cycles: 40, rise: 9, drift: 4, r0: 0.6, r1: 2, color: hex('#e8ece4'), alpha: 0.55 * lift });
    }
    this.drawPot(buf, t);
  }

  private drawPot(buf: PixelBuffer, t: number): void {
    const p = this.pot.begin(false);
    const R = RAMPS;
    // Hearth stones.
    p.ellipse(-8, -1, 3.5, 2.2, R.hoodGrey);
    p.ellipse(8, -1, 3.5, 2.2, R.hoodGrey);
    p.ellipse(0, 1, 3, 1.6, R.hoodGrey);
    // Flames: four tongues, stepped at 12 fps, each looping.
    for (let i = 0; i < 4; i++) {
      const f = step(t, 96 + i * 8, 4, i * 0.31);
      const h = [5, 7, 6, 8][(f + i) % 4];
      const fx = -4.5 + i * 3;
      p.poly([[fx - 2, -1], [fx + 2, -1], [fx + (f % 2 ? 1 : -1) * 0.8, -1 - h]], i % 2 ? P.fire : P.chardOrange, { ink: false });
      p.poly([[fx - 1, -1], [fx + 1, -1], [fx, -1 - h * 0.55]], P.flame, { ink: false });
    }
    p.line(-6, 0, 6, -1, R.woodDark.mid);
    // Cauldron.
    p.ellipse(0, -11, 8.5, 6.5, R.iron);
    p.ellipse(0, -16, 9, 2.6, R.iron.lo);
    p.ellipse(0, -16, 7.2, 1.6, mix(P.chardLeaf, P.chardCrimson, 0.35), { ink: false });
    // Bubbles in the soup.
    for (let i = 0; i < 3; i++) {
      const ph = cyc(t, 23 + i * 7, i * 0.37);
      if (ph < 0.5) p.px(-4 + i * 3 + Math.floor(ph * 4), -16, mix(P.chardSaffron, P.flame, ph));
    }
    // Handles.
    p.px(-9, -14, R.iron.lo);
    p.px(9, -14, R.iron.lo);
    this.pot.finish({ rimColor: P.fire, rimDir: [0, 1], rimK: 0.3 });
    this.pot.drawTo(buf, this.potX, this.y + 1);
    // Steam.
    drawSmoke(buf, clock, t, this.potX, this.y - 18, { puffs: 8, cycles: 12, rise: 30, drift: 10, r0: 1, r1: 4, color: hex('#e3e8e0'), alpha: 0.55 });
  }
}
