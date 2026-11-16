/*
 * STARTER — a deliberately small template scene. Copy this folder to begin a
 * new diorama; it shows each building block once:
 *   static layers painted at construction and frozen → animated effects from
 *   src/fx → a sprite character drawn with the Pen → lights → foreground rain.
 */
import { PixelBuffer } from '../../engine/buffer';
import { mix } from '../../engine/color';
import { dmix } from '../../engine/dither';
import { Mask, paint } from '../../engine/mask';
import { Sprite } from '../../engine/pen';
import { fbm2 } from '../../engine/rng';
import { applyLight, type Light } from '../../fx/light';
import { MistBand } from '../../fx/mist';
import { Rain, type RainLayer } from '../../fx/rain';
import type { SceneInstance } from '../types';
import { P, RAMPS } from './palette';
import { clock, cyc, osc, wrapTime } from './timing';

export const W = 480;
export const H = 270;
const SHORE = 176;

const DRIZZLE: RainLayer = { count: 160, nMin: 14, nMax: 18, len: 5, alpha: 0.35, land: null, seed: 1, shelter: 0 };
const NEAR: RainLayer = { count: 30, nMin: 22, nMax: 26, len: 11, alpha: 0.5, land: [SHORE + 10, H], seed: 2, shelter: 0, head: true };

export class StarterScene implements SceneInstance {
  // 1. Static art: painted once, then frozen into opaque spans for fast copying.
  private sky = new PixelBuffer(W, H);
  private land = new PixelBuffer(W, H);
  private landLayer;
  private water = new Uint8Array(W * H);

  // 2. Shared effects, bound to this scene's clock and size.
  private mist = new MistBand({ loop: clock, width: W, y0: 120, y1: 190, color: P.fog, strength: 0.45, cycles: 1, seed: 7 });
  private rain = new Rain({ loop: clock, width: W, height: H, colors: { rain: P.rain, warm: P.lamp, ripple: P.waterHi } });

  // 3. A character: a sprite scratch buffer with the anchor at the waterline.
  private boat = new Sprite(40, 36, 20, 30);

  constructor() {
    this.paintSky();
    this.paintLand();
    this.landLayer = this.land.freeze();
  }

  private paintSky(): void {
    for (let y = 0; y < H; y++)
      for (let x = 0; x < W; x++) {
        let c = dmix(P.skyTop, P.skyLow, y / SHORE, x, y, 6);
        const n = fbm2(x / 40, y / 14, 3, W / 40);
        c = dmix(c, P.fog, Math.max(0, n - 0.55) * 1.2, x, y, 4);
        this.sky.data[y * W + x] = c;
      }
    paint(this.sky, Mask.ellipse(360, 52, 13, 13), P.moon, { ink: false });
  }

  private paintLand(): void {
    const b = this.land;
    for (let x = 0; x < W; x++) {
      const far = Math.round(150 + Math.sin(x * 0.02) * 10 + Math.sin(x * 0.07) * 3);
      const near = Math.round(166 + Math.sin(x * 0.013 + 2) * 8);
      for (let y = far; y < SHORE; y++) b.set(x, y, y < near ? P.hillFar : P.hillNear);
      for (let y = SHORE; y < H; y++) {
        b.set(x, y, P.water);
        this.water[y * W + x] = 1;
      }
    }
    // Jetty and lamp post.
    paint(b, Mask.rect(40, SHORE + 6, 90, 4), RAMPS.post, { ink: P.ink });
    for (const px of [48, 80, 112]) paint(b, Mask.rect(px, SHORE + 10, 3, 16), RAMPS.post, { ink: P.ink });
    paint(b, Mask.rect(118, SHORE - 30, 3, 36), RAMPS.post, { ink: P.ink });
  }

  private isWater = (x: number, y: number) => x >= 0 && y >= 0 && x < W && y < H && this.water[y * W + x] === 1;

  render(time: number, out: PixelBuffer): void {
    const t = wrapTime(time);
    const lamp: Light = { x: 119.5, y: SHORE - 33, r: 60, color: P.lamp, k: 0.55 + 0.05 * osc(t, 37) };

    out.copyFrom(this.sky);
    this.mist.draw(out, t);
    out.blitFrozen(this.landLayer);

    // Water shimmer: drifting highlight dashes (whole cycles per loop → seamless).
    for (let y = SHORE + 2; y < H; y += 3)
      for (let x = 0; x < W; x++) {
        const k = Math.sin(x * 0.09 + y * 0.7 + cyc(t, 2) * Math.PI * 2);
        if (k > 0.93) out.blend(x, y, P.waterHi, 0.5);
      }

    // The boat bobs and drifts in a slow figure, once per loop.
    const bx = 280 + Math.sin(cyc(t, 1) * Math.PI * 2) * 40;
    const by = SHORE + 34 + Math.round(osc(t, 6) * 1.2);
    const pen = this.boat.begin(Math.cos(cyc(t, 1) * Math.PI * 2) < 0);
    pen.poly([[-14, -4], [14, -4], [9, 2], [-9, 2]], RAMPS.boat);
    pen.limb(0, -4, 0, -26, 0.8, 0.6, RAMPS.post);
    pen.poly([[1, -25], [12, -6], [1, -6]], RAMPS.sail);
    this.boat.finish({ rimColor: P.lamp, rimDir: [-1, 0], rimK: 0.3 });
    this.boat.drawTo(out, bx, by);

    applyLight(out, lamp);
    out.fillRect(118, SHORE - 35, 3, 4, mix(P.lamp, P.moon, 0.4));
    this.rain.ripples(out, t, 18, this.isWater, { x0: 0, y0: SHORE + 2, x1: W, y1: H }, [lamp], 1);
    this.rain.draw(out, t, DRIZZLE, [lamp], this.isWater);
    this.rain.draw(out, t, NEAR, [lamp], this.isWater);
  }
}
