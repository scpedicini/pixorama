/*
 * The literary pirate: a galleon whose hull is a great closed book and whose
 * sails are its pages, working her way under the island to see what falls
 * out of other people's libraries. Painted flat and side-on, the way Alfred
 * Wallis painted his ships. She crosses once a loop and is out of frame at
 * the wrap; loose pages flutter out of her wake.
 */
import type { PixelBuffer } from '../../engine/buffer';
import { mix } from '../../engine/color';
import { lerp, TAU } from '../../engine/math';
import { Sprite } from '../../engine/pen';
import { rand } from '../../engine/rng';
import { applyLight } from '../../fx/light';
import { bake, beginFigure, blitBaked, C0, drawFigure, HAT, legLength, makeLook, pose, STYLE } from './figure';
import { P, SHIRTS, tone } from './palette';
import { cyc, LOOP } from './timing';

/** She enters at the right and leaves at the left between these loop times. */
export const VOYAGE = { from: 1, to: 21.5 };

type Q = readonly [number, number];

export class Ship {
  private spr = new Sprite(100, 76, 56, 68);

  constructor() {
    const pen = this.spr.begin();
    const hull = tone(P.hull);
    const ramp = { lo: hull.lo, mid: hull.mid, hi: hull.hi };
    const b = this.spr.buf;
    const X = (x: number) => pen.X(x);
    const Y = (y: number) => pen.Y(y);

    // Masts and bowsprit first, so the sails and hull sit over them.
    for (const [x, y0, y1] of [[-22, -10, -47], [-3, -10, -60], [17, -18, -46]] as const) b.fillRect(X(x), Y(y1), 2, y0 - y1, P.hullLo);
    b.line(X(-37), Y(-11), X(-51), Y(-18), P.hullLo);
    b.line(X(-50), Y(-18), X(-22), Y(-46), mix(P.hullLo, P.paperLo, 0.4)); // forestay

    // The hull: a closed book lying on its side, drawn out to a bow.
    pen.poly([[-39, -11], [-27, 2], [22, 2], [30, -4], [33, -19], [20, -19], [18, -10], [-24, -10]], ramp, { ink: false });
    // Fore-edge: the pages, seen between the covers.
    for (let y = -7; y <= -3; y++) for (let x = -27 - (y + 7); x <= 26; x++) b.set(X(x), Y(y), (y & 1) === 0 ? P.paper : P.paperLo);
    // Gilt tooling on the cover and the spine.
    for (let x = -22; x <= 24; x += 2) b.set(X(x), Y(0), P.gilt);
    for (const [x, y] of [[21, -16], [23, -14], [25, -16], [23, -18], [27, -12], [29, -14]] as const) b.set(X(x), Y(y), P.gilt);
    b.fillRect(X(22), Y(-12), 5, 4, P.window); // the great cabin's light

    // Sails: pages, ruled with lines of text, each with a red initial.
    const page = (pts: readonly [Q, Q, Q, Q], seed: number) => {
      pen.poly(pts, { lo: P.paperLo, mid: P.paper, hi: P.reliefHi }, { shadow: 2 });
      const [tl, tr, br, bl] = pts;
      const rows = Math.floor((bl[1] - tl[1]) / 3);
      for (let r = 1; r < rows; r++) {
        const k = r / rows;
        const x0 = Math.round(lerp(tl[0], bl[0], k)) + 3;
        const x1 = Math.round(lerp(tr[0], br[0], k)) - 2;
        const y = Math.round(lerp(tl[1], bl[1], k));
        for (let x = x0; x <= x1; x++) if (rand(seed, r, x) > 0.24 && !(r === 1 && x < x0 + 3)) b.set(X(x), Y(y), P.slate);
      }
      b.fillRect(X(tl[0] + 2), Y(tl[1] + 2), 2, 3, P.red);
    };
    page([[-33, -43], [-15, -43], [-13, -15], [-35, -15]], 1);
    page([[-15, -56], [5, -56], [8, -37], [-17, -37]], 2);
    page([[-18, -34], [9, -34], [12, -14], [-20, -14]], 3);
    pen.poly([[18, -45], [31, -23], [14, -23]], { lo: P.paperLo, mid: P.paper, hi: P.reliefHi });

    // The crew: the captain forward with her nose in a book, the mate aft with a glass.
    const captain = { ...makeLook(7), hat: HAT.tricorn, hatC: tone(P.black), patch: true, style: STYLE.long, shirt: SHIRTS[0], skirt: false };
    beginFigure();
    drawFigure(C0, C0, 13, captain, pose({ aL: 1.1, aR: 1.1, eL: 1.2, eR: 1.2, tilt: -0.2, gaze: -1 }));
    const cap = bake(0, legLength(13), 1);
    blitBaked(b, cap, X(-27), Y(-10));
    b.fillRect(X(-30), Y(-18), 5, 3, P.paper);
    b.set(X(-28), Y(-18), P.red);
    const mate = { ...makeLook(11), hat: HAT.beanie };
    beginFigure();
    drawFigure(C0, C0, 12, mate, pose({ aL: 2.4, eL: 0.6, aR: 0.3, tilt: 0.25, gaze: 1, mouth: 1 }));
    blitBaked(b, bake(0, legLength(12), 1), X(26), Y(-19));

    this.spr.finish({ ink: P.inkVoid });
    // Distance: she is a long way under the island.
    for (let i = 0; i < b.data.length; i++) if (b.data[i] !== 0) b.data[i] = mix(b.data[i], P.indigo, 0.14);
  }

  /** Where the hull's waterline centre is at loop time `t`, or null when she is out of frame. */
  at(t: number): { x: number; y: number } | null {
    const u = (t - VOYAGE.from) / (VOYAGE.to - VOYAGE.from);
    if (u <= 0 || u >= 1) return null;
    return { x: 700 - 770 * u, y: 326 + 4 * Math.sin(TAU * cyc(t, 5)) - 18 * Math.sin(Math.PI * u) };
  }

  draw(out: PixelBuffer, t: number): void {
    // Pages loose in her wake: each is let go at the stern, flutters for a while and fades.
    for (let i = 0; i < 14; i++) {
      const age = cyc(t, 8, i / 14) * (LOOP / 8);
      const from = this.at(t - age);
      if (!from) continue;
      const k = age / (LOOP / 8);
      const x = from.x + 34 + age * 5 + Math.sin(age * 3 + i) * 4;
      const y = from.y - 24 + age * (7 + (i % 3) * 3) + Math.cos(age * 2.3 + i) * 3;
      const flat = Math.cos(age * 5 + i * 2) > 0;
      const c = mix(flat ? P.paper : P.paperLo, P.void, 0.2 + k * 0.75);
      out.fillRect(x, y, flat ? 4 : 2, flat ? 3 : 4, c);
    }
    const p = this.at(t);
    if (!p) return;
    const x = Math.round(p.x);
    const y = Math.round(p.y + Math.sin(TAU * cyc(t, 10)) * 0.8);
    this.spr.drawTo(out, x, y);
    // The black flag, with a white quill where the bones should be.
    const fl = Math.floor(cyc(t, 36) * 3);
    for (let i = 0; i < 10; i++) {
      const wy = y - 66 + Math.round(Math.sin((i + fl * 2) * 0.9) * 1.2);
      for (let j = 0; j < 6; j++) out.set(x + 1 + i, wy + j, j === 0 || j === 5 || i === 9 ? P.inkVoid : P.black);
      if (i >= 2 && i <= 7) out.set(x + 1 + i, wy + 6 - i * 0.6, P.chalk);
    }
    applyLight(out, { x: x + 34, y: y - 20, r: 13, color: P.window, k: 0.5 + 0.1 * Math.sin(TAU * cyc(t, 30)) });
    out.set(x + 34, y - 21, P.sunHi);
  }
}
