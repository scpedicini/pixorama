import { createLoop } from '../../engine/loop';

/**
 * The fiesta loops every 32 seconds at 120 bpm: 64 beats, 16 bars, 8 eight-beat
 * dance phrases. Import every time helper from here, never a global.
 */
export const clock = createLoop(32);
export const LOOP = clock.seconds;
export const { wrap: wrapTime, cyc, osc, step, since, local } = clock;

export const BEATS = 64;
/** Seconds per beat. */
export const BEAT = LOOP / BEATS;

/** Beats since the top of the loop, in [0, 64). */
export function beats(t: number): number {
  return wrapTime(t) / BEAT;
}
