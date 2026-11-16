/**
 * Colours are packed as 0xAABBGGRR so they can be written straight into an
 * ImageData-backed Uint32Array on little-endian machines (i.e. all of them).
 * A value of 0 means "transparent".
 */
export type Color = number;

export const TRANSPARENT: Color = 0;

export function rgb(r: number, g: number, b: number): Color {
  return (
    ((255 << 24) |
      ((clamp255(b) & 255) << 16) |
      ((clamp255(g) & 255) << 8) |
      (clamp255(r) & 255)) >>>
    0
  );
}

export function hex(s: string): Color {
  const v = parseInt(s.replace('#', ''), 16);
  return rgb((v >> 16) & 255, (v >> 8) & 255, v & 255);
}

export const R = (c: Color) => c & 255;
export const G = (c: Color) => (c >>> 8) & 255;
export const B = (c: Color) => (c >>> 16) & 255;

function clamp255(v: number): number {
  return v < 0 ? 0 : v > 255 ? 255 : Math.round(v);
}

/** Linear blend from a to b (k = 0 → a, k = 1 → b). */
export function mix(a: Color, b: Color, k: number): Color {
  if (k <= 0) return a;
  if (k >= 1) return b;
  // Integer path: this sits in the innermost loops of every blend.
  const kb = (k * 256) | 0;
  const ka = 256 - kb;
  const r = ((a & 255) * ka + (b & 255) * kb) >> 8;
  const g = (((a >>> 8) & 255) * ka + ((b >>> 8) & 255) * kb) >> 8;
  const bl = (((a >>> 16) & 255) * ka + ((b >>> 16) & 255) * kb) >> 8;
  return (0xff000000 | (bl << 16) | (g << 8) | r) >>> 0;
}

/** Additive light: c + light * k, clamped. */
export function add(c: Color, light: Color, k: number): Color {
  return rgb(R(c) + R(light) * k, G(c) + G(light) * k, B(c) + B(light) * k);
}

/** Multiply brightness (k < 1 darkens, k > 1 brightens). */
export function scale(c: Color, k: number): Color {
  return rgb(R(c) * k, G(c) * k, B(c) * k);
}

/** Perceived luminance in 0..1. */
export function luma(c: Color): number {
  return (0.299 * R(c) + 0.587 * G(c) + 0.114 * B(c)) / 255;
}

/** A three-step shading ramp, the bread and butter of pixel-art volume. */
export interface Ramp {
  lo: Color;
  mid: Color;
  hi: Color;
}

/** Build a ramp by hue-shifting toward a cool shadow and a warm light, the painterly way. */
export function ramp(mid: string | Color, shadowK = 0.72, lightK = 1.16): Ramp {
  const m = typeof mid === 'string' ? hex(mid) : mid;
  const coolShadow = hex('#2c3a48');
  const warmLight = hex('#fff1c8');
  return {
    lo: mix(scale(m, shadowK), coolShadow, 0.18),
    mid: m,
    hi: mix(scale(m, lightK), warmLight, 0.12),
  };
}
