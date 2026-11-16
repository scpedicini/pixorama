import { describe, expect, it } from 'vitest';
import { seamStats } from '../../../tests/helpers/frames';
import { Crowd, crestTime, wavePhase } from './crowd';
import { H, W } from './layout';
import { LIFE, Rim } from './rim';
import { Scene } from './scene';
import { Ship, VOYAGE } from './ship';
import { LOOP, WAVE } from './timing';

const DT = 1 / 60;

describe('standing room only', () => {
  it('crosses the loop seam as smoothly as any other moment', () => {
    const { seam, median, max } = seamStats(new Scene(), W, H, LOOP);
    expect(seam).toBeLessThanOrEqual(Math.max(max, median * 2));
  });

  it('is properly overcrowded', () => {
    const rim = new Rim();
    const residents = rim.slots.reduce((n, s) => n + s.n, 0);
    expect(new Crowd().people.length).toBeGreaterThan(1000);
    // Everybody on the rim goes over once a loop: several hundred falls.
    expect(residents).toBeGreaterThan(300);
  });

  it('tips people off the rim on a whole number of waves, just as a crest arrives', () => {
    const rim = new Rim();
    for (const s of rim.slots) {
      expect(Number.isInteger(s.n)).toBe(true);
      expect(s.period / WAVE).toBeCloseTo(Math.round(s.period / WAVE), 9);
      // Within a beat of the crest reaching the rim at this bearing.
      const late = (((s.t0 - crestTime(0.985, s.a)) % WAVE) + WAVE) % WAVE;
      expect(Math.min(late, WAVE - late)).toBeLessThan(0.7);
      expect(Math.sin(wavePhase(crestTime(0.985, s.a), 0.985, s.a))).toBeCloseTo(1, 6);
    }
  });

  it('has every faller out of sight before their slot comes round to them again', () => {
    const rim = new Rim();
    for (const s of rim.slots)
      for (const who of s.who) {
        expect(rim.where(s, who, LIFE - 1e-6)).toBeNull();
        // And nobody blinks out mid-air: once gone, they stay gone.
        let gone = false;
        for (let g = 0; g < LIFE; g += 0.05) {
          const q = rim.where(s, who, g);
          if (gone) expect(q).toBeNull();
          else if (!q) gone = true;
        }
      }
  });

  it('never teleports a faller', () => {
    const rim = new Rim();
    for (const s of rim.slots) {
      let prev = rim.where(s, s.who[0], 0);
      for (let g = DT; g < LIFE && prev; g += DT) {
        const q = rim.where(s, s.who[0], g);
        if (!q) break;
        // Heroes sweep past the lens quickly, but still in steps, not jumps.
        expect(Math.hypot(q.x - prev.x, q.y - prev.y)).toBeLessThan(Math.max(6, q.h * 0.25));
        prev = q;
      }
    }
  });

  it('sails the pirate galleon out of frame before the loop wraps', () => {
    const ship = new Ship();
    expect(VOYAGE.from).toBeGreaterThan(0);
    expect(VOYAGE.to).toBeLessThan(LOOP);
    for (const t of [0, DT, LOOP - DT, VOYAGE.from, VOYAGE.to]) expect(ship.at(t)).toBeNull();
    const first = ship.at(VOYAGE.from + DT)!;
    const last = ship.at(VOYAGE.to - DT)!;
    expect(first.x).toBeGreaterThan(W + 50);
    expect(last.x).toBeLessThan(-40);
  });
});
