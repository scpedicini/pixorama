import type { PixelBuffer } from '../../../engine/buffer';
import { mix } from '../../../engine/color';
import { smoothstep } from '../../../engine/math';
import { cyc, LOOP } from '../timing';
import { Sprite } from '../../../engine/pen';
import { rand } from '../../../engine/rng';
import { P, RAMPS } from '../palette';
import { STORY } from '../story';
import { blinking, EYE, GLINT, NOSE } from './rig';

/**
 * Mistress Tiggy in her apron and mob-cap, sweeping rainwater off the inn's
 * doorstep. She stops to wave the traveller in.
 */
export class Hedgehog {
  private s = new Sprite(50, 44, 22, 38);
  constructor(
    readonly x: number,
    readonly y: number,
  ) {}

  draw(buf: PixelBuffer, t: number): void {
    const R = RAMPS;
    const [w0, w1] = STORY.waveAt;
    const wave = smoothstep(w0, w0 + 0.5, t) * (1 - smoothstep(w1 - 0.5, w1, t));
    // Sweep: broom head travels out and back, 26 strokes per loop.
    const sp = cyc(t, 26);
    const stroke = Math.sin(sp * Math.PI * 2);
    const sweep = 1 - wave;
    const bx = 11 + stroke * 5 * sweep;
    const lean = Math.round(stroke * sweep * 0.8);

    const p = this.s.begin(false);
    // Feet.
    p.ellipse(-3, -1, 2.2, 1.3, R.hedgehogFace.lo);
    p.ellipse(3, -1, 2.2, 1.3, R.hedgehogFace.lo);
    // Spiny back: a dome with a jagged rim, tips lighter.
    const cx = -2 + lean;
    const cy = -12;
    const spikes: Array<readonly [number, number]> = [];
    const N = 22;
    for (let i = 0; i <= N; i++) {
      const a = Math.PI * 0.42 + (i / N) * Math.PI * 1.25;
      const r = i % 2 ? 11.5 : 8.5;
      spikes.push([cx + Math.cos(a) * r * 0.9, cy - Math.sin(a) * r]);
    }
    spikes.push([cx + 2, -3]);
    p.poly(spikes, R.hedgehogSpine, { shadow: 3 });
    for (let i = 1; i <= N; i += 2) {
      const a = Math.PI * 0.42 + (i / N) * Math.PI * 1.25;
      p.px(Math.round(cx + Math.cos(a) * 10.2 * 0.9), Math.round(cy - Math.sin(a) * 10.2), mix(R.hedgehogFace.mid, P.fog, 0.3));
    }
    // Face and belly.
    p.ellipse(3 + lean, -11, 5.5, 8, R.hedgehogFace);
    p.ellipse(7 + lean, -16, 4.5, 2.6, R.hedgehogFace, undefined, 0.2);
    p.px(11 + lean, -15, NOSE);
    if (blinking(t, 19)) p.px(5 + lean, -18, R.hedgehogFace.lo);
    else {
      p.px(5 + lean, -18, EYE);
      p.px(5 + lean, -19, GLINT);
    }
    // Mob-cap.
    p.ellipse(1 + lean, -21, 4.5, 2.2, R.apron);
    p.px(-3 + lean, -20, R.apron.lo);
    // Apron.
    p.poly([[0 + lean, -13], [6 + lean, -13], [7, -3], [-1, -3]], R.apron);
    p.line(-1 + lean, -13, -5 + lean, -12, R.apron.lo);

    // Broom handle from a shoulder grip to the head on the ground.
    const topX = -1 + lean + wave * 3;
    const topY = -24 + wave * 2;
    const botX = wave > 0.5 ? 4 : bx;
    const botY = -2;
    p.line(topX, topY, botX, botY, R.wood.mid);
    // Bristles.
    p.poly([[botX - 2, botY - 1], [botX + 3, botY - 1], [botX + 5, botY + 2], [botX - 3, botY + 2]], R.straw);
    // Arms: one on the handle, the other on the handle or waving.
    const gx = topX + (botX - topX) * 0.45;
    const gy = topY + (botY - topY) * 0.45;
    p.stroke([[2 + lean, -12, 1.6], [gx, gy, 1.4]], R.hedgehogFace);
    if (wave > 0.05) {
      const wv = Math.sin(t * Math.PI * 2 * 2.5) * 2 * wave;
      p.stroke([[1 + lean, -13, 1.5], [-1 + wv, -20 - wave * 4, 1.4]], R.hedgehogFace);
      p.ellipse(-1 + wv, -21 - wave * 4, 1.6, 1.6, R.hedgehogFace);
    } else {
      const gx2 = topX + (botX - topX) * 0.2;
      const gy2 = topY + (botY - topY) * 0.2;
      p.stroke([[0 + lean, -14, 1.5], [gx2, gy2, 1.4]], R.hedgehogFace);
    }
    this.s.finish({ rimColor: P.warm, rimDir: [-1, 0], rimK: 0.25 });
    this.s.drawTo(buf, this.x, this.y);

    // Water flicked off the step at the end of each outward stroke.
    if (sweep > 0.5) {
      const period = LOOP / 26;
      const age = ((sp + 0.75) % 1) * period; // stroke peaks at sp = .25
      if (age < 0.35) {
        for (let i = 0; i < 4; i++) {
          const vx = 30 + rand(i, Math.floor(t / period)) * 40;
          const vy = -30 - rand(i, 3, Math.floor(t / period)) * 25;
          const x = this.x + 16 + vx * age;
          const y = this.y - 1 + vy * age + 160 * age * age;
          buf.blend(x, y, P.waterHi, 0.75 * (1 - age / 0.35));
        }
      }
    }
  }
}
