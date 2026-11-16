import { createLoop } from '../../engine/loop';

/**
 * The story loops every 32 seconds. The cloud drifts in from the left at
 * t = 0 and has rained itself out by the end, so the seam falls on an empty
 * sky over a thirsty giraffe. Import every time helper from here.
 */
export const clock = createLoop(32);
export const LOOP = clock.seconds;
export const { wrap: wrapTime, cyc, osc, step, since, local } = clock;

/** The beats of the story, in loop seconds. */
export const EV = {
  /** The cloud stops over the giraffe. */
  arrive: 10.6,
  /** The giraffe spots it. */
  notice: 5.2,
  /** Crouch, then the long stretch up. */
  crouch: 8.6,
  stretch: 9.4,
  /** Jaws close on the cloud. */
  bite: 11.3,
  /** Head pulls out with a mouthful of fluff. */
  pull: 11.9,
  /** First drips, then the stream opens. */
  leak: 12.5,
  pour: 12.9,
  /** Mouth in the stream: gulping. */
  drink: 13.9,
  /** The stream narrows, breaks into drips, and the last drop falls. */
  thin: 19.6,
  drips: 22.2,
  last: 23.1,
  /** Lip-licking, then the neck comes home. */
  lick: 23.5,
  settle: 24.7,
  rest: 27.2,
  /** The cloud's last wisps are gone. */
  vanish: 26.2,
} as const;
