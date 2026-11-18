import { type Color, mix } from '../../engine/color';
import { clamp } from '../../engine/math';
import { P } from './palette';

export type Put = (x: number, y: number, c: Color) => void;

export interface MarshOpts {
  /** Width and height in pixels (default 9 × 8: a proper jumbo). */
  w?: number;
  h?: number;
  /** 0 raw white … 1 deep gold. */
  toast?: number;
  /** Burnt black. */
  char?: boolean;
  /** Firelight from below, 0..1. */
  glow?: number;
  /** Which way the toasted cheek faces: −1 left, 1 right, 0 underneath. */
  face?: number;
}

/**
 * One marshmallow, centred on (x, y): a soft drum with a chalky top, a
 * lavender shaded side and the fire on its underside.
 */
export function marsh(put: Put, x: number, y: number, o: MarshOpts = {}): void {
  const w = o.w ?? 9;
  const h = o.h ?? 8;
  const toast = clamp(o.toast ?? 0);
  const glow = o.glow ?? 0;
  const face = o.face ?? 0;
  const x0 = Math.round(x - w / 2);
  const y0 = Math.round(y - h / 2);
  for (let j = 0; j < h; j++)
    for (let i = 0; i < w; i++) {
      const ex = i === 0 || i === w - 1;
      const ey = j === 0 || j === h - 1;
      if (ex && ey) continue;
      const u = i / (w - 1);
      const v = j / (h - 1);
      let c: Color;
      if (o.char) {
        c = mix(P.char, P.ink, v * 0.5);
        if (v < 0.3 && u < 0.6) c = mix(c, P.toastDeep, 0.35);
      } else {
        // Chalk white, shading to lavender down and to the right.
        c = mix(P.marsh, P.marshShade, clamp(v * 0.75 + u * 0.45 - 0.35));
        // Toast creeps over the cheek that faces the coals.
        const cheek = face === 0 ? v : face < 0 ? 1 - u * 0.8 + v * 0.3 : u * 0.8 + 0.2 + v * 0.3;
        const tk = clamp(toast * 1.5 - (1 - cheek) * 0.9);
        if (tk > 0) c = mix(c, tk > 0.6 ? mix(P.toast, P.toastDeep, (tk - 0.6) * 2) : P.toast, clamp(tk * 1.6));
        if (glow > 0) c = mix(c, P.marshWarm, clamp(glow * (0.25 + 0.6 * v)));
        if (j === 1 && i >= 2 && i <= Math.floor(w * 0.5)) c = mix(c, 0xffffffff, 0.8);
      }
      if (ex || ey) c = mix(c, o.char ? P.ink : mix(P.shade, P.toastDeep, clamp(toast * 0.6 + glow * 0.7)), (ex && u > 0.5 ? 0.5 : ey && v > 0.5 ? 0.55 : 0.28) + glow * 0.3);
      put(x0 + i, y0 + j, c);
    }
}
