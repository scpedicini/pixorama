import { createLoop } from '../../engine/loop';

/**
 * The loop is 32 seconds: eight slow breaths of a sleeping dragon. Import
 * every time helper from here, never a global.
 */
export const clock = createLoop(32);
export const LOOP = clock.seconds;
export const { wrap: wrapTime, cyc, osc, step, since, local } = clock;

/** Breaths per loop. */
export const BREATHS = 8;

/** The sleeper's breath, 0 (empty) → 1 (full): a long draw in, a held moment, a longer sigh out. */
export function breath(t: number): number {
  const p = cyc(t, BREATHS);
  if (p < 0.4) return Math.sin((p / 0.4) * Math.PI * 0.5) ** 2;
  if (p < 0.48) return 1;
  if (p < 0.9) return Math.cos(((p - 0.48) / 0.42) * Math.PI * 0.5) ** 2;
  return 0;
}

/** How hard the dragon is breathing out, 0..1: this is what works the bellows. */
export function exhale(t: number): number {
  const p = cyc(t, BREATHS);
  if (p < 0.48 || p > 0.9) return 0;
  return Math.sin(((p - 0.48) / 0.42) * Math.PI);
}

/** The one event of the loop: the dragon hiccups in its sleep and the oven belches. */
export const HICCUP = 20.6;

/** The jolt through its body: a sharp heave that wobbles out, in breath-units. */
export function hic(t: number): number {
  const d = since(t, HICCUP);
  if (d > 3) return 0;
  return Math.min(1, d / 0.07) * Math.exp(-d * 3.6) * Math.cos(d * 17);
}

/** The belch of flame that follows, 0..1, decaying over a few seconds. */
export function flare(t: number): number {
  const d = since(t, HICCUP + 0.08);
  if (d > 5) return 0;
  return Math.min(1, d / 0.16) * Math.exp(-d * 1.15);
}
