import type { PixelBuffer } from '../../../engine/buffer';
import { type Color, mix } from '../../../engine/color';
import { DOOR } from '../layout';
import { Sprite } from '../../../engine/pen';
import { osc } from '../timing';
import type { Light } from '../../../fx/light';
import { P, RAMPS } from '../palette';
import { traveller } from '../story';
import { blinking, EYE, GLINT, PINK } from './rig';

/**
 * The traveller: a hare in a chard-red cloak, ears poking through the hood,
 * carrying a lantern on a shepherd's crook. Their lantern is a moving light
 * that warms the rain and the puddles as they pass.
 */
export class Hare {
  private s = new Sprite(56, 72, 26, 64);
  lamp: Light | null = null;

  draw(buf: PixelBuffer, t: number): void {
    const st = traveller(t);
    this.lamp = null;
    if (!st.visible) return;
    const R = RAMPS;
    // Leg cycle locked to distance travelled: one full stride per 18 px.
    const ph = (st.dist / 18) * Math.PI * 2;
    const sw = st.walking ? Math.sin(ph) : 0;
    const bob = st.walking ? Math.round(Math.abs(Math.cos(ph)) * -1) + 1 : 0;
    const p = this.s.begin(true); // authored facing right, walking left

    const fA = 5 * sw;
    const fB = -5 * sw;
    const liftA = st.walking ? Math.max(0, Math.cos(ph)) * 2 : 0;
    const liftB = st.walking ? Math.max(0, -Math.cos(ph)) * 2 : 0;
    const by = -bob;
    // Far leg, then cloak, then near leg.
    p.stroke([[0, -12 + by, 2.6], [fB * 0.6, -6, 2.1], [fB, -1.5 - liftB, 1.8]], R.hare.lo);
    p.ellipse(fB + 2, -1 - liftB, 3, 1.4, R.hare.lo);

    // Bundle on the back.
    p.ellipse(-8, -26 + by, 4.5, 5, R.satchel);
    p.line(-6, -31 + by, 2, -24 + by, R.leather.lo);
    // Cloak with a hem that swings with the stride.
    const hem = sw * 1.5;
    p.poly([[-5, -30 + by], [5, -30 + by], [9 + hem, -9], [2, -7], [-9 + hem, -9]], R.cloakCrimson);
    p.line(-2 + hem, -9, -4 + hem * 0.5, -22 + by, R.cloakCrimson.lo);
    p.stroke([[0, -12 + by, 2.6], [fA * 0.6, -6, 2.2], [fA, -1.5 - liftA, 1.9]], R.hare);
    p.ellipse(fA + 2, -1 - liftA, 3.2, 1.5, R.hareLight);

    // Head in the hood; long ears through slits, flopping with the gait.
    const hy = -35 + by;
    const flop = st.walking ? Math.cos(ph * 2) * 0.8 : osc(t, 9) * 0.4;
    p.stroke([[-1, hy - 4, 1.9], [-4 + flop, hy - 11, 1.7], [-6 + flop, hy - 16, 1.1]], R.hare);
    p.line(-2, hy - 6, -5 + flop, hy - 14, PINK);
    p.ellipse(0, hy, 6.5, 6, R.cloakCrimson);
    p.ellipse(4, hy + 1, 4.2, 3.6, R.hareLight);
    p.ellipse(7, hy + 2, 2.4, 2, R.hareLight);
    p.px(9, hy + 1, PINK);
    if (blinking(t, 31, 6)) p.px(5, hy, R.hare.lo);
    else {
      p.px(5, hy, EYE);
      p.px(5, hy - 1, GLINT);
    }
    p.stroke([[2, hy - 5, 1.9], [3 + flop * 0.5, hy - 12, 1.6], [3 + flop, hy - 17, 1]], R.hare);
    p.line(3, hy - 7, 3 + flop, hy - 15, PINK);
    p.stroke([[-4, hy - 4, 1.6], [3, hy - 6, 1.6], [6, hy - 3, 1]], R.cloakCrimson); // hood brim

    // Arm holding the crook forward; lantern swings from its hook.
    const hx = 8;
    const hyand = -20 + by;
    p.stroke([[3, -26 + by, 2.4], [hx, hyand, 2]], R.cloakCrimson);
    p.line(hx - 2, hyand + 12, hx + 4, hyand - 22, R.wood.mid);
    p.line(hx + 4, hyand - 22, hx + 7, hyand - 24, R.wood.mid);
    p.px(hx + 8, hyand - 23, R.wood.lo);
    p.px(hx + 8, hyand - 22, R.wood.lo);
    p.ellipse(hx, hyand, 1.8, 1.6, R.hareLight);
    const swing = st.walking ? Math.sin(ph + 0.6) * 1.3 : 0;
    const lx = hx + 8 + swing;
    const ly = hyand - 16;
    p.line(hx + 8, hyand - 21, lx, ly - 4, P.lampIron);
    p.poly([[lx - 2, ly - 3], [lx + 2, ly - 3], [lx + 2, ly + 2], [lx - 2, ly + 2]], P.lampGlass, { ink: false });
    p.line(lx - 2, ly - 3, lx + 2, ly - 3, P.lampIron);
    p.line(lx - 2, ly + 3, lx + 2, ly + 3, P.lampIron);
    p.px(lx, ly - 1, P.flame);
    p.px(lx, ly, P.flame);

    this.s.finish({ rimColor: P.warm, rimDir: [-1, 0], rimK: 0.35 });

    const sx = Math.round(st.x);
    // Screen position of the lantern (sprite is mirrored).
    const lsx = sx - lx;
    const lsy = st.y + ly;
    const fade = 1 - st.entering;
    this.lamp = { x: lsx, y: lsy, r: 38, color: P.warm, k: 0.5 * fade };

    if (st.entering > 0) {
      // Through the doorway: keep only what's inside the arch, fade toward the warm room.
      const cx = (DOOR.x0 + DOOR.x1) / 2;
      const rr = (DOOR.x1 - DOOR.x0) / 2;
      const inArch = (x: number, y: number) =>
        x >= DOOR.x0 && x <= DOOR.x1 && y <= DOOR.bottom && (y >= DOOR.top + rr || (x + 0.5 - cx) ** 2 + (y + 0.5 - DOOR.top - rr) ** 2 <= rr * rr);
      const k = st.entering;
      this.s.drawTo(buf, sx, st.y, inArch, (c: Color) => mix(c, P.warmDeep, Math.min(0.9, k * 1.1)));
    } else {
      this.s.drawTo(buf, sx, st.y);
    }
  }
}
