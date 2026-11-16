/*
 * CHARD HOLLOW — a seamless-looping pixel-art diorama.
 *
 * Design seed:
 *   "Jacob Hashimoto, American impressionism, swiss chard"
 *
 *  • Jacob Hashimoto → layered planes of mist between the ranks of trees, a
 *    canopy painted as hundreds of overlapping discs, and strings of small
 *    spinning paper kites hung as rain-charms from the great branch.
 *  • American impressionism (Hassam's rain-soaked avenues) → a pearl-grey,
 *    low-contrast palette, dithered "broken colour", and wet reflections with
 *    lamplight streaking down through the pond.
 *  • Swiss chard → the accent family (crimson, saffron, magenta, ivory stems),
 *    the garden the mouse is harvesting, the badger's soup, the kites' colours.
 */
import type { PixelBuffer } from '../../engine/buffer';
import { mix } from '../../engine/color';
import { dmix } from '../../engine/dither';
import { clock, wrapTime } from './timing';
import { applyLight, type Light } from '../../fx/light';
import { MistBand } from '../../fx/mist';
import { drawSmoke } from '../../fx/smoke';
import { Backdrop } from './backdrop';
import { Badger } from './characters/badger';
import { Hare } from './characters/hare';
import { Hedgehog } from './characters/hedgehog';
import { Mouse } from './characters/mouse';
import { drawOwl, Ducks, Frog } from './characters/pondfolk';
import { Squirrel } from './characters/squirrel';
import { Foreground } from './foreground';
import { Garden } from './garden';
import { Ground } from './ground';
import { CHIMNEY, H, OWL_HOLLOW, POND, W } from './layout';
import { Oak } from './oak';
import { P } from './palette';
import { drawDoor, drawPennant, drawSprigs, flicker, Kites, Lantern } from './props';
import { createRain, RAIN_LAYERS } from './rain';
import { doorOpen, traveller } from './story';
import { drawWater } from './water';

export { H, W } from './layout';

/**
 * The whole diorama. `render(t)` is a pure function of loop time: no state
 * survives between frames, which is what makes the loop seamless.
 */
export interface SceneOptions {
  /** Rain is the highest-frequency motion; tests switch it off to see everything else clearly. */
  rain?: boolean;
}

export class Scene {
  private readonly rain: boolean;
  constructor(opts: SceneOptions = {}) {
    this.rain = opts.rain ?? true;
  }

  private backdrop = new Backdrop();
  private ground = new Ground();
  private oak = new Oak();
  private garden = new Garden();
  private foreground = new Foreground();
  private lantern = new Lantern();
  private kites = new Kites();

  private badger = new Badger(222, 298);
  private hedgehog = new Hedgehog(168, 276);
  private hare = new Hare();
  private squirrel = new Squirrel(374);
  private mouse = new Mouse(586, 331, this.garden);
  private frog = new Frog(467, 310, 430, 319);
  private ducks = new Ducks(340, 323, 48, 8);

  private mistFar = new MistBand({ loop: clock, width: W, y0: 84, y1: 218, color: P.fog, strength: 0.62, cycles: 1, seed: 501, scaleX: 70, scaleY: 16 });
  private mistMid = new MistBand({ loop: clock, width: W, y0: 168, y1: 252, color: P.fog, strength: 0.5, cycles: -2, seed: 502, scaleX: 50, scaleY: 9 });
  private mistLow = new MistBand({ loop: clock, width: W, y0: 272, y1: 340, color: P.fogCool, strength: 0.22, cycles: 1, seed: 503, scaleX: 40, scaleY: 7 });
  private rainFx = createRain();

  private midLayer = this.backdrop.mid.freeze();
  private groundLayer = this.ground.buf.freeze();
  private oakLayer = this.oak.buf.freeze();
  private canopyLayer = this.oak.canopy.freeze();
  private bedLayer = this.garden.bed.freeze();
  private vignette = buildVignette();

  private isWater = (x: number, y: number) =>
    x >= 0 && y >= 0 && x < W && y < H && this.ground.water[y * W + x] === 1 && this.ground.covered[y * W + x] === 0;

  render(time: number, out: PixelBuffer): void {
    const t = wrapTime(time);
    const lights: Light[] = [];

    this.lantern.update(t);
    lights.push(this.lantern.light());
    const win = this.oak.window;
    lights.push({ x: win.x, y: win.y, r: 30, color: P.warm, k: 0.38 * flicker(t, 3) });
    lights.push(this.badger.fireLight(t));

    // ── Far world: sky, ghost trees, mist, village, more mist ──
    out.copyFrom(this.backdrop.far);
    this.mistFar.draw(out, t);
    out.blitFrozen(this.midLayer);
    for (const w of this.backdrop.windows) {
      const f = flicker(t, w.seed);
      out.fillRect(w.x, w.y, w.w, w.h, mix(mix(P.window, P.warmDeep, 1 - f), P.fog, 0.2));
    }
    for (const s of this.backdrop.smoke)
      drawSmoke(out, clock, t, s.x, s.y, { puffs: 7, cycles: 5, rise: 26, drift: 14, r0: 1, r1: 4, color: P.fog, alpha: 0.55, seed: s.seed });
    drawPennant(out, t, this.backdrop.pennant.x, this.backdrop.pennant.y);
    this.mistMid.draw(out, t);
    if (this.rain) this.rainFx.draw(out, t, RAIN_LAYERS.far, lights, this.isWater);

    // ── The ground, the garden bed and the oak ──
    out.blitFrozen(this.groundLayer);
    out.blitFrozen(this.bedLayer);
    out.blitFrozen(this.oakLayer);
    drawSmoke(out, clock, t, CHIMNEY.x, CHIMNEY.y - 4, { puffs: 9, cycles: 4, rise: 70, drift: 34, r0: 1.5, r1: 7, color: mix(P.fog, P.stoneLight, 0.5), alpha: 0.7, seed: 9 });
    const tr = traveller(t);
    drawOwl(out, t, OWL_HOLLOW.x, OWL_HOLLOW.y + 2, tr.visible && tr.x < 420 ? tr.x : null);
    this.kites.draw(out, t, lights, 0);
    out.blitFrozen(this.canopyLayer);
    drawSprigs(out, t, this.oak.sprigs);
    this.squirrel.draw(out, t);
    this.lantern.draw(out, t);
    this.kites.draw(out, t, lights, 1);
    const spill = drawDoor(out, doorOpen(t));
    if (spill) lights.push(spill);

    // ── Folk on the near bank, back to front ──
    this.hare.draw(out, t);
    if (this.hare.lamp) lights.push(this.hare.lamp);
    this.hedgehog.draw(out, t);
    this.badger.draw(out, t);

    // ── Water reflects everything drawn so far ──
    drawWater(out, t, this.ground, lights.filter((l) => l.r >= 60));
    this.ducks.draw(out, t, this.isWater);
    this.frog.draw(out, t, this.isWater);
    this.rainFx.ripples(out, t, 26, this.isWater, { x0: POND.cx - POND.rx, y0: POND.cy - POND.ry, x1: POND.cx + POND.rx, y1: POND.cy + POND.ry }, lights, 1);
    this.rainFx.ripples(out, t, 14, this.isWater, { x0: 440, y0: 205, x1: 640, y1: 300 }, lights, 2);
    this.rainFx.ripples(out, t, 8, this.isWater, { x0: 150, y0: 258, x1: 640, y1: 268 }, lights, 3);

    for (const L of lights) applyLight(out, L);
    if (this.rain) this.rainFx.draw(out, t, RAIN_LAYERS.mid, lights, this.isWater);

    // ── The chard garden, back row to front, with the mouse among it ──
    const g = this.garden;
    const mousePlant = this.mouse.plant;
    for (const p of g.plants) if (p.y < 345 && p !== mousePlant) g.drawPlant(out, t, p);
    g.drawBasket(out);
    this.mouse.draw(out, t);
    for (const p of g.plants) if (p.y >= 345) g.drawPlant(out, t, p);

    // ── Right in front of the lens ──
    this.mistLow.draw(out, t);
    this.foreground.drawFerns(out, t);
    this.foreground.drawBlades(out, t);
    if (this.rain) this.rainFx.draw(out, t, RAIN_LAYERS.near, lights, this.isWater);

    // Vignette (dithered darkening toward the corners).
    const v = this.vignette;
    const d = out.data;
    for (let i = 0; i < v.idx.length; i++) {
      const j = v.idx[i];
      d[j] = dmix(d[j], P.inkCool, v.k[i], j % W, (j / W) | 0, 8);
    }
  }
}

function buildVignette(): { idx: Uint32Array; k: Float32Array } {
  const idx: number[] = [];
  const k: number[] = [];
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const dx = (x - W / 2) / (W / 2);
      const dy = (y - H / 2) / (H / 2);
      const v = Math.max(0, Math.hypot(dx * 0.85, dy) - 0.78) * 0.9;
      if (v > 0.01) {
        idx.push(y * W + x);
        k.push(Math.min(0.5, v));
      }
    }
  return { idx: Uint32Array.from(idx), k: Float32Array.from(k) };
}
