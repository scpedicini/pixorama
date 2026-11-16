import { createLoop } from '../../engine/loop';

/** This scene loops every 12 seconds. Import every time helper from here, never a global. */
export const clock = createLoop(12);
export const LOOP = clock.seconds;
export const { wrap: wrapTime, cyc, osc, step, since, local } = clock;
