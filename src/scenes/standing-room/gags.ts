/*
 * The ones who have not quite gone: a chain of people hanging from the rim
 * by one another's ankles, swinging like a pendulum.
 */
import type { PixelBuffer } from '../../engine/buffer';
import { mix } from '../../engine/color';
import { bump, TAU } from '../../engine/math';
import { armLength, beginFigure, C0, drawFigure, J, type Look, makeLook, pose, stamp, torsoLength } from './figure';
import { PERSON, polar, project } from './layout';
import { P } from './palette';
import { cyc, local } from './timing';

/** Arms long enough to clear a big head: the hands must be seen gripping. */
const STRETCH = 1.5;

export class Hangers {
  private looks: Look[] = [];
  private x: number;
  private y: number;
  private h: number;

  constructor(
    a: number,
    private links: number,
    private seed: number,
  ) {
    const g = polar(1, a);
    const q = project(g.X, 0, g.Z);
    this.x = q.x;
    this.y = q.y + 1;
    this.h = Math.round(PERSON * q.s);
    for (let i = 0; i < links; i++) this.looks.push(makeLook(seed * 100 + i));
  }

  draw(out: PixelBuffer, t: number): void {
    const { links, h } = this;
    const sw = TAU * cyc(t, 6, this.seed * 0.31);
    // Once a loop the top one loses a hand, and everybody below finds out.
    const u = local(t, 1, this.seed * 0.37);
    const slip = bump((u - 6) / 2.2);
    beginFigure();
    let ax = C0;
    let ay = C0;
    for (let i = 0; i < links; i++) {
      const hh = Math.round(h * this.looks[i].tall);
      const rot = (0.1 + 0.07 * i) * Math.sin(sw - i * 0.8) * (1 + slip * 0.8) + (i === 0 ? slip * 0.22 : 0);
      const reach = torsoLength(hh) - hh * 0.065 + armLength(hh) * STRETCH * 0.985;
      const last = i === links - 1;
      const kick = last ? Math.sin(TAU * cyc(t, 24) + i) : 0;
      const p = pose({
        rot,
        aL: 3.0,
        aR: i === 0 ? 3.0 - slip * 2.2 : 3.0,
        eL: 0.06,
        eR: i === 0 ? 0.06 + slip * 0.8 : 0.06,
        lL: last ? 0.3 + 0.35 * kick : 0.1,
        lR: last ? 0.3 - 0.35 * kick : 0.1,
        kL: last ? 0.6 + 0.5 * kick : 0.05,
        kR: last ? 0.6 - 0.5 * kick : 0.05,
        mouth: i === 0 ? (slip > 0.2 ? 2 : 0) : 2,
        eyes: i === 0 && slip < 0.2 ? 2 : 1,
        gaze: i === 0 ? 0 : Math.sin(sw) > 0 ? 1 : -1,
        tilt: i === 0 ? 0 : -0.5 * rot,
        wind: NaN,
        stretch: STRETCH,
      });
      drawFigure(ax - Math.sin(rot) * reach, ay + Math.cos(rot) * reach, hh, this.looks[i], p);
      ax = (J.lfx + J.rfx) / 2;
      ay = (J.lfy + J.rfy) / 2 - 1;
    }
    stamp(out, this.x, this.y, 1, 0, P.void, mix(P.ink, P.inkVoid, 0.45));
  }
}
