/*
 * THE DRAGON OVEN: a seamless-looping pixel-art diorama.
 *
 * Design seed:
 *   "Agnes Lawrence Pelton, Environmental art, genus cyclophorus"
 *
 *  • Agnes Pelton, the Transcendental painter of luminous orbs and veils: the
 *    sky is her palette (lavender, rose, pale gold), with a floating orb that
 *    sends rings of light outward, draped veils of light drifting behind the
 *    peaks, and her long-rayed star.
 *  • Environmental art (Goldsworthy, land art): work made of the place
 *    itself: an egg-shaped cairn of snow-capped stones, a ring of ice
 *    blocks standing in the snow that catches the orb's light, a spiral
 *    trodden into the snowfield.
 *  • Cyclophorus, a genus of coiled land snails: spirals everywhere. The
 *    dragon's ram horns, the belly plates laid like an operculum around the
 *    hearth, the vortex turning in the coals, the sparks coiling upward, the
 *    knights' heraldry, and one actual snail warming itself on a hot stone.
 *
 * Reference board: assets/dragon-oven/dragon-oven.png (a dragon resting with
 * its belly open like an oven, knights toasting marshmallows in it).
 *
 * The loop is 32 s, eight slow breaths. At 13.5 s the crimson knight offers
 * the dragon a marshmallow; it snaps it up at 18.2 s, swallows, and at 21 s
 * the belly roars, waking the squire dozing on its tail.
 */
import type { PixelBuffer } from '../../engine/buffer';
import type { SceneInstance } from '../types';
import { drawEmbers, drawSnow, drawSteam, SNOW_FAR, SNOW_MID, SNOW_NEAR } from './air';
import { Backdrop } from './backdrop';
import { DragonBody, drawTailTip } from './dragon';
import { Glow } from './glow';
import { Ground } from './ground';
import { Head } from './head';
import { Hearth } from './hearth';
import { drawKnightFx, makeKnights } from './knights';
import { W } from './layout';
import { P } from './palette';
import { flare, osc, wrapTime } from './timing';

export { H, W } from './layout';

export class Scene implements SceneInstance {
  private backdrop = new Backdrop();
  private ground = new Ground(this.backdrop.buf);
  private groundGlow = new Glow(this.ground.glow, this.backdrop.buf.data, P.glow, 'tint', W);
  private foreLayer = this.ground.fore.freeze();
  private body = new DragonBody();
  private bodyLayer = this.body.layer.buf.freeze();
  private bodyGlow = new Glow(this.body.layer.glow, this.body.layer.buf.data, P.glow, 'add', W);
  private hearth = new Hearth(W);
  private head = new Head();
  private knights = makeKnights();

  render(time: number, out: PixelBuffer): void {
    const t = wrapTime(time);
    const I = this.hearth.intensity(t);

    // ── Sky and the far valley ──
    out.copyFrom(this.backdrop.buf);
    this.backdrop.drawVeils(out, t);
    this.backdrop.drawOrb(out, t);
    this.backdrop.drawStars(out, t);
    this.backdrop.drawCastle(out, t);
    this.groundGlow.apply(out, I);
    this.ground.drawIceGlint(out, t);
    drawSnow(out, t, SNOW_FAR, I);

    // ── The dragon ──
    out.blitFrozen(this.bodyLayer);
    this.bodyGlow.apply(out, I);
    drawTailTip(out, this.body.tailEnd, osc(t, 4), flare(t));
    this.hearth.draw(out, t);
    this.hearth.drawRoar(out, t);
    this.head.draw(out, t, I);
    this.head.drawBreath(out, t);

    // ── The fireside ──
    this.ground.drawPuddle(out, t, I);
    this.ground.drawEmbers(out, t, I);
    this.ground.drawSnail(out, t);
    drawSteam(out, t, I);
    this.ground.drawBanner(out, t);
    drawSnow(out, t, SNOW_MID, I);
    for (const k of this.knights) k.drawShadow(out);
    for (const k of this.knights) k.draw(out, t, I);
    drawKnightFx(out, t);
    drawEmbers(out, t, I);

    // ── Nearest the lens ──
    out.blitFrozen(this.foreLayer);
    this.ground.drawGrass(out, t);
    drawSnow(out, t, SNOW_NEAR, I);
  }
}
