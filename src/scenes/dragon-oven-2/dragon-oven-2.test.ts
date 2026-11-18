import { describe, expect, it } from 'vitest';
import { PixelBuffer } from '../../engine/buffer';
import { seamStats } from '../../../tests/helpers/frames';
import { dozerPlan, eaterPlan, type Plan, wandererPlan } from './knights';
import { H, W } from './layout';
import { Scene } from './scene';
import { breath, exhale, flare, hic, HICCUP, LOOP } from './timing';

const DT = 1 / 60;
const times = Array.from({ length: Math.round(LOOP / DT) + 1 }, (_, i) => i * DT);

describe('dragon oven 2', () => {
  it('crosses the loop seam as smoothly as any other moment', () => {
    const { seam, median, max } = seamStats(new Scene(), W, H, LOOP);
    expect(seam).toBeLessThanOrEqual(Math.max(max, median * 2));
  });

  it.each([
    ['eater', eaterPlan],
    ['dozer', dozerPlan],
    ['wanderer', wandererPlan],
  ] as Array<[string, (t: number) => Plan]>)('moves the %s without teleporting', (_name, plan) => {
    for (const t of times) {
      const a = plan(t);
      const b = plan(t + DT);
      // Even a flaming marshmallow being flapped about stays under 8 px a frame.
      expect(Math.hypot(a.tip[0] - b.tip[0], a.tip[1] - b.tip[1])).toBeLessThan(8);
      expect(Math.abs(a.lean - b.lean)).toBeLessThan(0.08);
      expect(Math.abs(a.nod - b.nod)).toBeLessThanOrEqual(1.5);
      expect(Math.abs(a.turn - b.turn)).toBeLessThan(0.1);
      expect(Math.abs(a.toast - b.toast)).toBeLessThan(0.02 + (a.marsh !== b.marsh || a.toast === 0 || b.toast === 0 ? 1 : 0));
    }
  });

  it('breathes, hiccups and flares continuously, including across the wrap', () => {
    for (const t of times) {
      expect(Math.abs(breath(t) - breath(t + DT))).toBeLessThan(0.05);
      expect(Math.abs(exhale(t) - exhale(t + DT))).toBeLessThan(0.06);
      expect(Math.abs(hic(t) - hic(t + DT))).toBeLessThan(0.3);
      expect(Math.abs(flare(t) - flare(t + DT))).toBeLessThan(0.12);
    }
    // The dragon is at rest when the loop wraps: nothing left over from the hiccup.
    expect(Math.abs(hic(LOOP - DT))).toBeLessThan(0.001);
    expect(flare(LOOP - DT)).toBe(0);
    expect(flare(HICCUP + 0.3)).toBeGreaterThan(0.6);
  });

  it('only swaps a marshmallow where nobody can see the join', () => {
    // The eater's is gone between the bite and the next one off the pile.
    expect(eaterPlan(8.1).marsh).toBe('none');
    expect(eaterPlan(13).marsh).toBe('raw');
    expect(eaterPlan(13).toast).toBe(0);
    // The dozer's burns, chars, and is replaced with a white one.
    expect(dozerPlan(20).marsh).toBe('fire');
    expect(dozerPlan(26).marsh).toBe('char');
    expect(dozerPlan(30).marsh).toBe('raw');
    expect(dozerPlan(30).toast).toBe(0);
  });

  // About 6.5 ms on a laptop. The bound is loose so a slow CI runner passes, but
  // tight enough to catch a return to repainting the knights from scratch (44 ms).
  it('renders a frame well inside its budget', () => {
    const scene = new Scene();
    const out = new PixelBuffer(W, H);
    const t0 = performance.now();
    const N = 60;
    for (let i = 0; i < N; i++) scene.render((i / N) * LOOP, out);
    const ms = (performance.now() - t0) / N;
    expect(ms).toBeLessThan(30);
  });
});
