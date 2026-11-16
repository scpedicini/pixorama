import { clamp, lerp, smoothstep } from '../../engine/math';
import { pathY } from './layout';

/**
 * The one "plot" in the loop: a traveller comes out of the mist on the
 * right, crosses the bridge, is waved at by the hedgehog, and lets themselves
 * into the oak-inn. At the loop seam they are safely indoors, so the next
 * loop's arrival is seamless.
 *
 *   0 ─── 1.0  nobody on the path (off-screen right)
 *   1.0 ─ 24.0 walking in from x = 676 to the doorstep
 *   23.4 ─ 24.6 door swings open
 *   24.0 ─ 25.4 steps across to the threshold
 *   25.4 ─ 26.8 goes in (clipped by the arch, fading into the warm room)
 *   27.0 ─ 28.2 door swings shut
 */
export const STORY = {
  walkStart: 1.0,
  walkEnd: 24.0,
  xStart: 676,
  xStep: 147,
  xDoor: 123,
  thresholdEnd: 25.4,
  insideEnd: 26.8,
  doorOpen: [23.4, 24.6] as const,
  doorClose: [27.0, 28.2] as const,
  waveAt: [19.4, 22.2] as const,
};

export interface TravellerState {
  visible: boolean;
  x: number;
  y: number;
  /** Distance walked, drives the leg cycle so feet never slide. */
  dist: number;
  walking: boolean;
  /** 0..1 progress through the doorway. */
  entering: number;
}

export function traveller(t: number): TravellerState {
  const S = STORY;
  if (t < S.walkStart || t > S.insideEnd) return { visible: false, x: 0, y: 0, dist: 0, walking: false, entering: 1 };
  let x: number;
  let walking = true;
  let entering = 0;
  if (t <= S.walkEnd) {
    x = lerp(S.xStart, S.xStep, (t - S.walkStart) / (S.walkEnd - S.walkStart));
  } else if (t <= S.thresholdEnd) {
    x = lerp(S.xStep, S.xDoor, (t - S.walkEnd) / (S.thresholdEnd - S.walkEnd));
  } else {
    x = S.xDoor;
    walking = false;
    entering = (t - S.thresholdEnd) / (S.insideEnd - S.thresholdEnd);
  }
  const dist = S.xStart - x;
  return { visible: true, x, y: Math.round(pathY(x) + 1 - entering * 3), dist, walking, entering: clamp(entering) };
}

export function doorOpen(t: number): number {
  const S = STORY;
  return smoothstep(S.doorOpen[0], S.doorOpen[1], t) * (1 - smoothstep(S.doorClose[0], S.doorClose[1], t));
}
