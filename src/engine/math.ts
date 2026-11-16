/** Pure maths helpers. Nothing here knows about time or loop length. */

export const TAU = Math.PI * 2;

export function fract(x: number): number {
  return x - Math.floor(x);
}

export function clamp(x: number, a = 0, b = 1): number {
  return x < a ? a : x > b ? b : x;
}

export function lerp(a: number, b: number, k: number): number {
  return a + (b - a) * k;
}

export function smoothstep(a: number, b: number, x: number): number {
  const k = clamp((x - a) / (b - a));
  return k * k * (3 - 2 * k);
}

/** 0 → 1 → 0 over [0,1] with smooth ends. */
export function bump(k: number): number {
  return k <= 0 || k >= 1 ? 0 : Math.sin(Math.PI * k) ** 2;
}

export function easeInOut(k: number): number {
  k = clamp(k);
  return k < 0.5 ? 2 * k * k : 1 - (-2 * k + 2) ** 2 / 2;
}

/** Damped spring response to an impulse that happened `dt` seconds ago. */
export function ring(dt: number, freq: number, decay: number): number {
  return Math.exp(-decay * dt) * Math.sin(TAU * freq * dt);
}

/**
 * Piecewise keyframe track over a local cycle. Keys are [time, value] pairs
 * sorted by time; values are eased between keys.
 */
export function track(keys: ReadonlyArray<readonly [number, number]>, time: number): number {
  if (time <= keys[0][0]) return keys[0][1];
  for (let i = 1; i < keys.length; i++) {
    const [t1, v1] = keys[i];
    if (time <= t1) {
      const [t0, v0] = keys[i - 1];
      return lerp(v0, v1, easeInOut((time - t0) / (t1 - t0)));
    }
  }
  return keys[keys.length - 1][1];
}
