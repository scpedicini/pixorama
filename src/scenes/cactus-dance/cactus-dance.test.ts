import { describe, expect, it } from 'vitest';
import { seamStats } from '../../../tests/helpers/frames';
import { hitClock } from './characters/band';
import { TUMBLE } from './characters/critters';
import { Limbo } from './characters/limbo';
import { PearDancer } from './characters/pear';
import { SombreroDancer } from './characters/sombrero';
import { H, LIMBO, PEAR, W } from './layout';
import { RAMPS, P } from './palette';
import { Scene } from './scene';
import { LOOP } from './timing';

const DT = 1 / 60;
const times = Array.from({ length: Math.round(LOOP / DT) + 1 }, (_, i) => i * DT);

describe('cactus fiesta', () => {
  it('crosses the loop seam as smoothly as any other moment', () => {
    const { seam, median, max } = seamStats(new Scene(), W, H, LOOP);
    expect(seam).toBeLessThanOrEqual(Math.max(max, median * 2));
  });

  it('blends the sombrero dance moves without pops, across phrases and the wrap', () => {
    const d = new SombreroDancer(0, 0, {
      height: 30,
      ramp: RAMPS.saguaro,
      hat: RAMPS.straw,
      band: P.wine,
      hatW: 11,
      moves: ['kick', 'kick', 'shuffle', 'spin', 'kick', 'wine', 'shuffle', 'spin'],
      spinAt: 4,
      seed: 1,
    });
    for (const t of times) {
      const a = d.pose(t);
      const b = d.pose(t + DT);
      for (const k of ['hop', 'sway', 'lean', 'squash'] as const) expect(Math.abs(a[k] - b[k])).toBeLessThan(1);
      for (const k of ['legL', 'legR', 'armL', 'armR'] as const) expect(Math.abs(a[k] - b[k])).toBeLessThan(0.25);
      // The spin may wrap from 2π back to 0, which is the same facing.
      const ds = Math.abs(Math.sin(a.spin) - Math.sin(b.spin)) + Math.abs(Math.cos(a.spin) - Math.cos(b.spin));
      expect(ds).toBeLessThan(0.5);
    }
  });

  it('keeps the twirling dancer continuous', () => {
    const p = new PearDancer(PEAR.x, PEAR.y);
    for (const t of times) {
      const a = p.pose(t);
      const b = p.pose(t + DT);
      for (const k of ['sway', 'tx', 'ty', 'fx', 'fy', 'flare'] as const) expect(Math.abs(a[k] - b[k])).toBeLessThan(1.5);
    }
  });

  it('walks the limbo dancer under the bar and back without teleporting', () => {
    const l = new Limbo(LIMBO.x, LIMBO.y);
    expect(l.state(0).s).toBeCloseTo(l.state(LOOP - 1e-9).s, 5);
    let deepest = 0;
    for (const t of times) {
      const a = l.state(t);
      const b = l.state(t + DT);
      expect(Math.abs(a.s - b.s)).toBeLessThan(1);
      expect(Math.abs(a.bar - b.bar)).toBeLessThan(0.5);
      // Bent right back whenever the hips are under the bar.
      if (Math.abs(a.s) < 2) deepest = Math.max(deepest, a.lean);
    }
    expect(deepest).toBeGreaterThan(1.2);
  });

  it('picks the same pan note for a strike on either side of the loop seam', () => {
    const E = 128; // eighths per loop: 64 beats × 2
    // The left hand has no strike on the downbeat, so its last hit carries across the wrap.
    const hits = [2, 4, 5, 7];
    expect(hitClock(0, hits).index).toBe(hitClock(E - 1e-6, hits).index);
    // The right hand strikes on the downbeat: a new hit, the first of the loop.
    expect(hitClock(0, [0, 3, 6]).index).toBe(0);
  });

  it('rolls the tumbleweed off-stage before the loop wraps', () => {
    expect(TUMBLE.start + TUMBLE.dur).toBeLessThan(LOOP);
  });
});
