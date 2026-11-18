/*
 * DRAGON OVEN 2: a seamless-looping pixel-art diorama.
 *
 * Design seed (unusual-frontend-design, seed mode):
 *   "Adi Granov,Romanticism,overabundance"
 *
 *  • Adi Granov, the painter of Iron Man's armour: metal as a mirror. The
 *    knights' plate isn't shaded in a grey ramp; each curve reflects the sky
 *    above a hard horizon line, the meadow below it, and, hot in the dark,
 *    the fire. His habit of building a figure from clean, separately
 *    engineered shells is how the knights and the dragon are put together:
 *    every form is a solid with its own normals (forms.ts), not a silhouette
 *    with a gradient.
 *  • Romanticism: a moonlit night out of Caspar David Friedrich. The dragon
 *    as landscape, a hill you could camp against; a full moon behind wisps
 *    of cloud, a cumulus silvered along one edge, a ruined abbey on the far
 *    ridge. And his Rückenfigur: the knight with his back to us, dead
 *    centre, looking into the fire so that we do too.
 *  • Overabundance: more than anyone needs of everything small. A heap of
 *    marshmallows beside every knight; a meadow with more flowers than
 *    grass, more fireflies than flowers, and more stars than sky.
 *
 * Reference: assets/dragon-oven/cannulated-dragon.webp. The composition is
 * traced from it (see layout.ts); the hour is changed to night, so the oven
 * is the light the picture is seen by.
 *
 * Everything is painted in daylight colours and then put through `night`
 * (palette.ts); firelight gives a surface its warm colour back.
 *
 * The loop is 32 s, eight slow breaths. The knight on the left toasts one
 * inside the oven, eats it and takes another; the knight on the right nods
 * off until his catches fire; at 20.6 s the dragon hiccups in its sleep, the
 * oven belches sparks, and a smoke ring leaves its nose. A shooting star
 * falls at 9.4 s.
 */
import type { PixelBuffer } from '../../engine/buffer';
import type { SceneInstance } from '../types';
import { drawBreath, drawFireflies, drawOvenSmoke, drawSparks } from './air';
import { Backdrop } from './backdrop';
import { Dragon } from './dragon';
import { Flora } from './flora';
import { drawKnightFx, makeKnights } from './knights';
import { breath, hic, wrapTime } from './timing';

export { H, W } from './layout';

export class Scene implements SceneInstance {
  private dragon = new Dragon();
  private backdrop = new Backdrop((i) => this.dragon.hides(i));
  private fore = this.dragon.fore.buf.freeze();
  private knights = makeKnights();
  private flora = new Flora();

  render(time: number, out: PixelBuffer): void {
    const t = wrapTime(time);
    const I = this.dragon.hearth.intensity(t);
    const b = breath(t) + hic(t);

    // ── Night sky, hills and meadow ──
    this.backdrop.draw(out, t, I);

    // ── The dragon, breathing ──
    this.dragon.draw(out.data, t, b, I);
    drawOvenSmoke(out, t);
    drawBreath(out, t, b);

    // ── The fireside ──
    this.knights.eater.draw(out, t, I);
    this.knights.dozer.draw(out, t, I);
    this.knights.wanderer.draw(out, t, I);
    drawKnightFx(out, t);
    drawSparks(out, t, I);

    // ── Nearest the lens ──
    out.blitFrozen(this.fore);
    this.flora.draw(out, t);
    drawFireflies(out, t);
  }
}
