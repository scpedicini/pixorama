/*
 * CACTUS FIESTA: a seamless-looping pixel-art diorama.
 *
 * Design seed:
 *   "Edwin Lord Weeks, Art Brut, lees"
 *
 *  • Edwin Lord Weeks, the Orientalist painter of sunlit caravans and
 *    processions: a hard, high sun and Weeks' golden light; a camel caravan
 *    crossing the far plain; a travelling troupe with a painted wagon.
 *  • Art Brut (Dubuffet's raw "outsider" art): naive dot-eyed faces, the
 *    wagon's Hourloupe panel of black-edged cells, petroglyphs scratched in
 *    the cliff, crude painted bunting.
 *  • Lees, the dregs in the bottom of a wine cask: the mesa's strata are
 *    wine-dark sediment; Don Barbas drinks his colonche to the lees and flings
 *    the dregs on the sand; magenta-wine is the accent in skirts and fruit.
 *
 * Reference board: assets/cactus-dance/cactus-dance.png (sombrero saguaros on
 * a floating desert slab, music notes, halftone sky and shadows).
 *
 * The band plays at 120 bpm: 64 beats, 16 bars, 8 dance phrases per 32 s loop.
 */
import type { PixelBuffer } from '../../engine/buffer';
import type { SceneInstance } from '../types';
import { Backdrop } from './backdrop';
import { Maracas, PanMan, Violinist } from './characters/band';
import { Baby, Couple, drawCrumbs, drawTumbleweed, Lizard, Plant } from './characters/critters';
import { Elder } from './characters/elder';
import { Limbo } from './characters/limbo';
import { PearDancer } from './characters/pear';
import { SombreroDancer } from './characters/sombrero';
import { BABIES, CASK, COUPLE, ELDER, LIMBO, MARACAS, PAN, PEAR, PLANTS, POLE, SOMBREROS, VIOLIN, WAGON } from './layout';
import { P, RAMPS } from './palette';
import { drawBunting, drawNotes, Pole, Wagon } from './props';
import { Slab } from './slab';
import { local, wrapTime } from './timing';

export { H, W } from './layout';

type Drawable = { y: number; draw: (out: PixelBuffer, t: number) => void };

const CHOREO = ['kick', 'kick', 'shuffle', 'spin', 'kick', 'wine', 'shuffle', 'spin'] as const;

export class Scene implements SceneInstance {
  private backdrop = new Backdrop();
  private slab = new Slab();
  private slabLayer = this.slab.buf.freeze();

  private wagon = new Wagon(WAGON.x, WAGON.y);
  private pole = new Pole(POLE.x, POLE.y);
  private trio = [
    new SombreroDancer(SOMBREROS[0].x, SOMBREROS[0].y, { height: 28, ramp: RAMPS.saguaroBlue, hat: RAMPS.straw, band: P.wine, hatW: 11, moves: CHOREO, spinAt: 2, seed: 1 }),
    new SombreroDancer(SOMBREROS[1].x, SOMBREROS[1].y, { height: 32, ramp: RAMPS.saguaro, hat: RAMPS.strawRed, band: P.gold, hatW: 12, moves: CHOREO, spinAt: 3, seed: 2, bloom: true }),
    new SombreroDancer(SOMBREROS[2].x, SOMBREROS[2].y, { height: 30, ramp: RAMPS.saguaroYoung, hat: RAMPS.strawPale, band: P.ribbonC, hatW: 11, moves: CHOREO, spinAt: 4, seed: 3 }),
  ];
  private pear = new PearDancer(PEAR.x, PEAR.y);
  private fiddler = new Violinist(VIOLIN.x, VIOLIN.y);
  private panMan = new PanMan(PAN.x, PAN.y);
  private maracas = new Maracas(MARACAS.x, MARACAS.y);
  private elder = new Elder(ELDER.x, ELDER.y, CASK.x, CASK.y);
  private limbo = new Limbo(LIMBO.x, LIMBO.y);
  private lizard = new Lizard();
  private couple = new Couple(COUPLE.x, COUPLE.y);
  private plants = PLANTS.map(([x, y, kind], i) => new Plant(x, y, kind, i + 1));
  private babies = BABIES.map(
    ([x, y], i) => new Baby(x, y, [RAMPS.saguaroYoung, RAMPS.ball, RAMPS.saguaroBlue][i % 3], 100 + i, 8 + (i % 3)),
  );

  private cast = this.castList();

  private castList(): Drawable[] {
    const list: Drawable[] = [
      { y: WAGON.y, draw: (o, t) => this.wagon.draw(o, t) },
      { y: POLE.y, draw: (o, t) => this.pole.draw(o, t) },
      { y: PAN.y, draw: (o, t) => { this.panMan.draw(o, t); this.panMan.drawPan(o, t); } },
      { y: VIOLIN.y, draw: (o, t) => this.fiddler.draw(o, t) },
      { y: MARACAS.y, draw: (o, t) => this.maracas.draw(o, t) },
      ...this.trio.map((d): Drawable => ({ y: d.y, draw: (o, t) => d.draw(o, t) })),
      { y: PEAR.y, draw: (o, t) => this.pear.draw(o, t) },
      { y: LIMBO.y, draw: (o, t) => this.limbo.draw(o, t) },
      { y: COUPLE.y, draw: (o, t) => this.couple.draw(o, t) },
      { y: CASK.y, draw: (o, t) => this.elder.drawCask(o, t) },
      { y: ELDER.y, draw: (o, t) => this.elder.draw(o, t) },
      ...this.plants.map((p): Drawable => ({ y: p.y, draw: (o) => p.draw(o) })),
      ...this.babies.map((b): Drawable => ({ y: b.y, draw: (o, t) => b.draw(o, t) })),
    ];
    return list.sort((a, b) => a.y - b.y);
  }

  render(time: number, out: PixelBuffer): void {
    const t = wrapTime(time);

    // ── Sky, sun, far plain ──
    out.copyFrom(this.backdrop.far);
    this.backdrop.drawHalo(out, t);
    this.backdrop.drawWisps(out, t);
    this.backdrop.drawHawk(out, t);
    this.backdrop.drawCaravan(out, t);

    // ── The mesa and everything on it ──
    out.blitFrozen(this.slabLayer);
    this.lizard.draw(out, t);
    drawCrumbs(out, t);

    this.wagon.drawShadow(out);
    this.pole.drawShadow(out);
    this.panMan.drawShadow(out);
    this.fiddler.drawShadow(out);
    this.maracas.drawShadow(out, t);
    for (const d of this.trio) d.drawShadow(out, t);
    this.pear.drawShadow(out, t);
    this.limbo.drawShadows(out, t);
    this.elder.drawShadow(out);
    this.couple.drawShadow(out, t);
    for (const b of this.babies) b.drawShadow(out);

    // The bunting hangs behind the band so it never crosses a face.
    drawBunting(out, t, this.wagon.chimney, this.pole.tie(t));
    for (const c of this.cast) c.draw(out, t);
    this.wagon.drawSmoke(out, t);
    for (const d of this.trio) d.drawDust(out, t);
    this.pear.drawDust(out, t);

    // ── Music in the air ──
    drawNotes(out, t, { x: VIOLIN.x + 18, y: VIOLIN.y - 44, seed: 1, rate: 16, slots: 6, rise: 42, drift: 10, warm: 0.2 });
    drawNotes(out, t, { x: PAN.x, y: PAN.y - 30, seed: 2, rate: 16, slots: 5, rise: 38, drift: -8, warm: 0.3 });
    drawNotes(out, t, { x: MARACAS.x, y: MARACAS.y - 36, seed: 3, rate: 16, slots: 3, rise: 30, drift: 8, warm: 0.5 });
    drawNotes(out, t, { x: SOMBREROS[1].x, y: SOMBREROS[1].y - 66, seed: 4, rate: 8, slots: 2, rise: 30, drift: 6, warm: 0.4 });
    const hero = this.limbo.emitter(t);
    drawNotes(out, t, { x: hero.x, y: hero.y, seed: 5, rate: 32, slots: 6, rise: 26, drift: 0, warm: 0.6 }, (born) => (this.limbo.state(born).cheer > 0.3 ? 1 : 0));
    drawNotes(out, t, { x: ELDER.x - 6, y: ELDER.y - 46, seed: 6, rate: 16, slots: 3, rise: 24, drift: -4, warm: 0.7 }, (born) => {
      const u = local(born, 2);
      return u > 4.2 && u < 5.4 ? 1 : 0;
    });

    // ── The plain in front of the lens ──
    drawTumbleweed(out, t);
  }
}
