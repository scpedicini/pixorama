/*
 * STANDING ROOM ONLY: a seamless-looping pixel-art diorama.
 *
 * A flat disc of green land hangs in space with a few small buildings on it
 * and far too many people. There is no room left, so the press of the crowd
 * squeezes them off the edge, a few a second, into the dark.
 *
 * Design seed:
 *   "Ben Nicholson, Naive art, literary pirate"
 *
 *  • Ben Nicholson, carver of white reliefs: the land is his cut-out circle,
 *    laid flat; the sun is a flat ochre disc with a carved inner ring; and
 *    his chalk whites, slate and single red are the palette's quiet end.
 *  • Naive art (Alfred Wallis, whom Nicholson found painting ships on scraps
 *    of card; Lowry's teeming streets): frontal, wonky houses with every
 *    tile drawn, rosy cheeks, and a crowd in which the thousandth figure is
 *    painted with the same care as the first.
 *  • Literary pirate: a galleon that is a book under sail on its own pages
 *    cruises beneath the island for whatever falls out of other people's
 *    libraries; books and loose pages go over the edge with their owners;
 *    and the tricorn-hatted few in the crowd do not let go of theirs.
 *
 * The brief itself sets the manner: bold ink outlines, cel shading relit per
 * frame on every tumbling body, expressive faces, a wide-angle camera, and
 * swirling stars in inky blackness.
 *
 * Draw order: void → ship → whoever fell off the far side → the island →
 * crowd, rim and town together, far to near → the hangers-on → whoever fell
 * off the near side.
 */
import type { PixelBuffer } from '../../engine/buffer';
import { TAU } from '../../engine/math';
import { applyLight } from '../../fx/light';
import type { SceneInstance } from '../types';
import { Crowd } from './crowd';
import { Hangers } from './gags';
import { Island } from './island';
import { CHAIN, CLINGER } from './layout';
import { P } from './palette';
import { Litter, Rim } from './rim';
import { Ship } from './ship';
import { Space, SUN_AT } from './space';
import { cyc, wrapTime } from './timing';
import { type Drawable, Town } from './town';

export { H, W } from './layout';

export class Scene implements SceneInstance {
  private space = new Space();
  private ship = new Ship();
  private island = new Island();
  private crowd = new Crowd();
  private rim = new Rim();
  private litter = new Litter();
  private town = new Town();
  private chain = new Hangers(CHAIN.a, CHAIN.links, 1);
  private clinger = new Hangers(CLINGER.a, CLINGER.links, 2);
  private order: Drawable[];

  constructor() {
    // Everybody presses a shadow into what turf is left.
    for (const p of this.crowd.people) {
      const f = this.crowd.feet(p);
      this.island.shade(f.x, f.y, Math.max(1, Math.round(p.f.idle.w * 0.3)));
    }
    const land = this.island.buf;
    this.rim.covered = (x, y) => land.get(x, y) !== 0;
    this.order = [
      ...this.crowd.people.map((p): Drawable => ({ z: p.Z, draw: (o, t) => this.crowd.draw(o, p, t) })),
      ...this.rim.slots.map((s): Drawable => ({ z: s.z, draw: (o, t) => this.rim.drawStanding(o, s, t) })),
      ...this.town.drawables(),
    ].sort((a, b) => b.z - a.z);
  }

  render(time: number, out: PixelBuffer): void {
    const t = wrapTime(time);

    // ── The void, and what sails in it ──
    this.space.draw(out, t);
    this.ship.draw(out, t);

    // ── Gone over the far side ──
    this.litter.draw(out, t, false);
    this.rim.drawFalling(out, t, false);

    // ── The land and everyone on it ──
    out.blitFrozen(this.island.layer);
    for (const d of this.order) d.draw(out, t);
    this.island.drawCrumbs(out, t);

    // ── Hanging on, and going over the near side ──
    this.chain.draw(out, t);
    this.clinger.draw(out, t);
    this.litter.draw(out, t, true);
    this.rim.drawFalling(out, t, true);

    // ── The sun's warmth on the near sky and the windward crowd ──
    applyLight(out, { x: SUN_AT.x, y: SUN_AT.y, r: 150, color: P.ochre, k: 0.2 + 0.03 * Math.sin(TAU * cyc(t, 8)) });
  }
}
