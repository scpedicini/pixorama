import type { PixelBuffer } from '../engine/buffer';
import { add, type Color } from '../engine/color';
import { bayer } from '../engine/dither';

export interface Light {
  x: number;
  y: number;
  r: number;
  color: Color;
  k: number;
  /** Vertical squash (ground-hugging pools of light). */
  squash?: number;
}

/** Additive, dither-quantised radial glow — light as stippled rings, not airbrush. */
export function applyLight(buf: PixelBuffer, L: Light): void {
  const sq = L.squash ?? 1;
  const x0 = Math.max(0, Math.floor(L.x - L.r));
  const x1 = Math.min(buf.w - 1, Math.ceil(L.x + L.r));
  const y0 = Math.max(0, Math.floor(L.y - L.r * sq));
  const y1 = Math.min(buf.h - 1, Math.ceil(L.y + L.r * sq));
  const d = buf.data;
  const levels = 14;
  for (let y = y0; y <= y1; y++) {
    const dy = (y + 0.5 - L.y) / sq;
    for (let x = x0; x <= x1; x++) {
      const dx = x + 0.5 - L.x;
      const dist = Math.sqrt(dx * dx + dy * dy) / L.r;
      if (dist >= 1) continue;
      const f = (1 - dist) * (1 - dist) * L.k;
      const q = Math.floor(f * levels + bayer(x, y)) / levels;
      if (q <= 0) continue;
      const i = y * buf.w + x;
      if (d[i] === 0) continue;
      d[i] = add(d[i], L.color, q);
    }
  }
}

/** Light contribution (0..1) at a point, e.g. to warm the rain near lamps. */
export function lightAt(lights: readonly Light[], x: number, y: number): number {
  let s = 0;
  for (const L of lights) {
    const dx = x - L.x;
    const dy = (y - L.y) / (L.squash ?? 1);
    const d = Math.sqrt(dx * dx + dy * dy) / (L.r * 1.25);
    if (d < 1) s += (1 - d) * (1 - d) * L.k;
  }
  return Math.min(1, s);
}
