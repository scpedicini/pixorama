import { createLoop } from '../../engine/loop';

/**
 * The fireside loops every 32 seconds: eight slow dragon breaths of four
 * seconds each. Import every time helper from here, never a global.
 */
export const clock = createLoop(32);
export const LOOP = clock.seconds;
export const { wrap: wrapTime, cyc, osc, step, since, local } = clock;

/** Breaths per loop. */
export const BREATHS = 8;

/** The dragon's breath, 0 (exhaled) → 1 (full), eased like a sleeping animal's. */
export function breath(t: number): number {
  const p = cyc(t, BREATHS);
  // Slow inhale (60%), quicker settle out.
  return p < 0.6 ? Math.sin((p / 0.6) * Math.PI * 0.5) ** 2 : Math.cos(((p - 0.6) / 0.4) * Math.PI * 0.5) ** 2;
}

/* The big beat: a knight feeds the dragon a marshmallow and its belly roars. */
export const OFFER = { reach: 13.5, snap: 18.2, gulp: 20.2, flare: 21 } as const;

/** Flare strength 0..1: a sharp whoosh at OFFER.flare that decays over ~3 s. */
export function flare(t: number): number {
  const d = since(t, OFFER.flare);
  if (d > 4) return 0;
  const attack = Math.min(1, d / 0.18);
  return attack * Math.exp(-d * 1.1);
}
