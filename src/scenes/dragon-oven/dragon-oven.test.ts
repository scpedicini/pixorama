import { describe, expect, it } from 'vitest';
import { seamStats } from '../../../tests/helpers/frames';
import { Head } from './head';
import { burnerPlan, offererPlan, type Plan, sitterPlan, squirePlan } from './knights';
import { H, W } from './layout';
import { Scene } from './scene';
import { breath, flare, LOOP, OFFER } from './timing';

const DT = 1 / 60;
const times = Array.from({ length: Math.round(LOOP / DT) + 1 }, (_, i) => i * DT);

describe('the dragon oven', () => {
  it('crosses the loop seam as smoothly as any other moment', () => {
    const { seam, median, max } = seamStats(new Scene(), W, H, LOOP);
    expect(seam).toBeLessThanOrEqual(Math.max(max, median * 2));
  });

  it.each([
    ['offerer', offererPlan],
    ['sitter', sitterPlan],
    ['burner', burnerPlan],
    ['squire', squirePlan],
  ] as Array<[string, (t: number) => Plan]>)('moves the %s knight without teleporting', (_name, plan) => {
    for (const t of times) {
      const a = plan(t);
      const b = plan(t + DT);
      // Even the panicked waving of a flaming marshmallow stays under 16 px a frame.
      expect(Math.hypot(a.tip[0] - b.tip[0], a.tip[1] - b.tip[1])).toBeLessThan(16);
      expect(Math.abs(a.lean - b.lean)).toBeLessThan(0.2);
      expect(Math.abs(a.hop - b.hop)).toBeLessThanOrEqual(4);
    }
  });

  it('keeps the head on a continuous path, and its mouth on the offered marshmallow', () => {
    const head = new Head();
    for (const t of times) {
      const a = head.pose(t);
      const b = head.pose(t + DT);
      expect(Math.abs(a.x - b.x) + Math.abs(a.y - b.y)).toBeLessThanOrEqual(3);
    }
    // At the snap, the marshmallow is right at the front of the jaws.
    const p = head.pose(OFFER.snap - 0.05);
    const tip = offererPlan(OFFER.snap - 0.05).tip;
    const mouth = [p.x - 46 * 1.32, p.y + 10 * 1.32];
    expect(Math.hypot(tip[0] - mouth[0], tip[1] - mouth[1])).toBeLessThan(10);
    // ...and it's gone from the stick a moment later.
    expect(offererPlan(OFFER.snap + 0.1).marsh).toBe('none');
  });

  it('breathes and flares continuously, including across the wrap', () => {
    for (const t of times) {
      expect(Math.abs(breath(t) - breath(t + DT))).toBeLessThan(0.05);
      // The flare's attack is fast (0.18 s) but never a single-frame jump.
      expect(Math.abs(flare(t) - flare(t + DT))).toBeLessThan(0.1);
    }
  });
});
