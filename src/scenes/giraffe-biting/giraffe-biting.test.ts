import { describe, expect, it } from 'vitest';
import { seamStats } from '../../../tests/helpers/frames';
import { Giraffe } from './giraffe';
import { frogAt } from './life';
import { H, W } from './layout';
import { Scene } from './scene';
import { cloudAt, pose, spoutAt, streamWidth } from './story';
import { EV, LOOP } from './timing';
import { puddleSize } from './water';

const DT = 1 / 60;
const times = Array.from({ length: Math.round(LOOP / DT) + 1 }, (_, i) => i * DT);

describe('cloud bite', () => {
  it('crosses the loop seam as smoothly as any other moment', () => {
    const { seam, median, max } = seamStats(new Scene(), W, H, LOOP);
    expect(seam).toBeLessThanOrEqual(Math.max(max, median * 2));
  });

  it('moves the head along a continuous path, including across the wrap', () => {
    for (const t of times) {
      const a = pose(t);
      const b = pose(t + DT);
      expect(Math.abs(a.jx - b.jx) + Math.abs(a.jy - b.jy)).toBeLessThanOrEqual(4);
      expect(Math.abs(a.ang - b.ang)).toBeLessThan(0.12);
      expect(Math.abs(a.lift - b.lift)).toBeLessThanOrEqual(1);
    }
  });

  it('starts and ends the loop with an empty sky and dry ground', () => {
    for (const t of [0, LOOP - DT]) {
      const c = cloudAt(t);
      expect(c.fade >= 1 || c.x < -60).toBe(true);
      expect(puddleSize(t)).toBe(0);
      expect(streamWidth(t)).toBe(0);
    }
  });

  it('bites into the cloud and drinks with its mouth under the spout', () => {
    const g = new Giraffe();
    // At the bite, the muzzle is up inside the cloud's notch.
    g.build(EV.bite);
    const c = cloudAt(EV.bite);
    expect(Math.abs(g.mouth.x - (c.x + 16 * c.s))).toBeLessThan(10);
    expect(g.mouth.y).toBeLessThan(c.y + 20 * c.s);
    // While drinking, the open mouth sits right under the spout.
    for (const t of [EV.drink + 0.5, (EV.drink + EV.thin) / 2, EV.thin + 1]) {
      g.build(t);
      const sp = spoutAt(cloudAt(t));
      expect(g.mouth.open).toBe(true);
      expect(Math.abs(g.mouth.x - sp.x)).toBeLessThan(4);
      expect(g.mouth.y - sp.y).toBeGreaterThan(0);
      expect(g.mouth.y - sp.y).toBeLessThan(18);
    }
  });

  it('keeps the frog in the scene all loop, hopping (never teleporting) to the water and home again', () => {
    for (const t of times) {
      const a = frogAt(t);
      const b = frogAt(t + DT);
      expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeLessThan(3);
    }
    const start = frogAt(0);
    const end = frogAt(LOOP - DT);
    expect([end.x, end.y, end.face]).toEqual([start.x, start.y, start.face]);
    // It actually makes the trip, and drinks while the puddle is there.
    const mid = frogAt((EV.drink + EV.thin) / 2 + 2);
    expect(mid.drinking).toBe(true);
    expect(puddleSize((EV.drink + EV.thin) / 2 + 2)).toBeGreaterThan(0.5);
  });
});
