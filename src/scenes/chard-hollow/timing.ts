import { createLoop } from '../../engine/loop';

/** Chard Hollow loops every 32 seconds. All time-dependent helpers for this scene come from here. */
export const clock = createLoop(32);
export const LOOP = clock.seconds;
export const { wrap: wrapTime, cyc, osc, step, since, local } = clock;
