import { createLoop } from '../../engine/loop';

/**
 * The crush loops every 24 seconds. Eight pressure waves roll outward through
 * the crowd per loop (one every 3 s), and everybody who falls off the rim does
 * so on a whole number of those waves. Import every time helper from here.
 */
export const clock = createLoop(24);
export const LOOP = clock.seconds;
export const { wrap: wrapTime, cyc, osc, step, since, local } = clock;

/** Pressure waves per loop. */
export const WAVES = 8;
/** Seconds between waves. */
export const WAVE = LOOP / WAVES;
