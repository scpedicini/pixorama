/*
 * CLOUD BITE: a seamless-looping pixel-art diorama.
 *
 * Design seed:
 *   "Man Ray, Assemblage, palatine"
 *
 *  • Man Ray: the solarised print. A hard line of sun runs down the right of
 *    the giraffe and along the cloud's crown (a Mackie line), and the sun wears
 *    a thin Sabattier ring. The giraffe's shadow is cast frame by frame as a
 *    flat silhouette on the clay, like a rayograph. The water falls as glass
 *    beads ("Larmes"), the giraffe has long Larmes lashes, and its tail
 *    keeps time like the metronome of "Indestructible Object".
 *  • Assemblage: things built out of whatever is lying around. The sociable
 *    weavers' haystack nest in the acacia, and the dung beetle rolling its ball.
 *  • Palatine: a fur stole worn round the neck. When the giraffe pulls its
 *    head out of the cloud it comes away wearing a collar of cloud fluff,
 *    which drips and slowly evaporates.
 *
 * Reference board: assets/giraffe-biting/giraffe-biting-open-a-raincloud-to-
 * guzzle-its-sweet-water.webp.
 *
 * The loop is 32 s. A small rain cloud drifts in from the left; the panting
 * giraffe spots it at 5.2 s, crouches, stretches its neck up and bites a
 * notch out of its belly at 11.3 s. The cloud springs a leak, and the giraffe
 * drinks from the stream (swallows rolling down its neck) while the cloud
 * deflates and frays away. A bullfrog hops over to drink from the puddle it
 * leaves, then hops home as it steams off before the next cloud arrives.
 */
import type { PixelBuffer } from '../../engine/buffer';
import type { SceneInstance } from '../types';
import { Backdrop } from './backdrop';
import { Cloud } from './cloud';
import { Giraffe } from './giraffe';
import { drawBeetle, drawDustDevil, drawFrog, drawGrass, drawHerd, drawMotes, drawOxpecker, drawShimmer, drawVultures, drawWeavers } from './life';
import { EV, wrapTime } from './timing';
import { Water } from './water';

export { H, W } from './layout';

export class Scene implements SceneInstance {
  private backdrop = new Backdrop();
  private giraffe = new Giraffe();
  private cloud = new Cloud();
  private water = new Water();

  render(time: number, out: PixelBuffer): void {
    const t = wrapTime(time);

    // ── Sky and the far plain ──
    out.copyFrom(this.backdrop.buf);
    drawVultures(out, t);
    drawHerd(out, t);
    drawDustDevil(out, t);
    drawShimmer(out, t);
    out.blitFrozen(this.backdrop.treeLayer);
    drawWeavers(out, t);

    // ── The ground under the giraffe ──
    this.water.drawGround(out, t);
    this.cloud.drawShadow(out, t);
    this.giraffe.build(t);
    this.giraffe.drawShadow(out);
    drawFrog(out, t);
    drawBeetle(out, t);
    this.water.drawSteam(out, t);

    // ── The giraffe, its cloud, and the water between them ──
    // Until it pulls free the head is *in* the cloud; after that it drinks at the hole, in front.
    const inCloud = t < EV.pull;
    if (!inCloud) this.cloud.draw(out, t);
    this.giraffe.drawTo(out);
    this.cloud.drawCollar(out, t, this.giraffe.neck);
    drawOxpecker(out, t, (x) => this.giraffe.backY(x));
    if (inCloud) this.cloud.draw(out, t);
    this.water.draw(out, t, this.giraffe.mouth);

    // ── Nearest the lens ──
    drawMotes(out, t);
    drawGrass(out, t, this.backdrop.tufts);
  }
}
