import { writeFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { PixelBuffer } from '../../engine/buffer';
import { hashPixels, seamStats } from '../../../tests/helpers/frames';
import golden from './golden.json';
import { H, W } from './layout';
import { Scene } from './scene';
import { doorOpen, STORY, traveller } from './story';
import { LOOP } from './timing';

describe('chard hollow', () => {
  it('crosses the loop seam as smoothly as any other moment (rain off)', () => {
    // Without rain, frame-to-frame change is slow, continuous motion, so a
    // jump at the wrap would stand out against ordinary steps.
    const { seam, median, max } = seamStats(new Scene({ rain: false }), W, H, LOOP);
    expect(seam).toBeLessThanOrEqual(Math.max(max, median * 2));
  });

  /**
   * Pixel-exact regression guard for shared engine/fx changes. If you change
   * Chard Hollow's art on purpose, refresh with: pnpm test:update-golden
   */
  it('matches its golden frames', () => {
    const update = process.env.UPDATE_GOLDEN === '1';
    const fresh: Record<string, Record<string, string>> = { rain: {}, still: {} };
    for (const [k, sc] of [['rain', new Scene()], ['still', new Scene({ rain: false })]] as const) {
      const fb = new PixelBuffer(W, H);
      for (const t of Object.keys(golden.rain)) {
        sc.render(Number(t), fb);
        fresh[k][t] = hashPixels(fb.data);
      }
    }
    if (update) writeFileSync(new URL('./golden.json', import.meta.url), JSON.stringify(fresh, null, 2) + '\n');
    else expect(fresh).toEqual(golden);
  });
});

describe('the traveller story', () => {
  it('starts and ends each loop off-stage with the door shut', () => {
    for (const t of [0, 0.5, LOOP - 0.01, 30]) {
      expect(traveller(t).visible).toBe(false);
      expect(doorOpen(t)).toBe(0);
    }
  });

  it('walks steadily leftward and never teleports', () => {
    let prev = traveller(STORY.walkStart).x;
    for (let t = STORY.walkStart + 0.05; t <= STORY.thresholdEnd; t += 0.05) {
      const s = traveller(t);
      expect(s.visible).toBe(true);
      expect(s.x).toBeLessThanOrEqual(prev + 1e-9);
      expect(prev - s.x).toBeLessThan(2);
      prev = s.x;
    }
  });

  it('enters off-screen on the right', () => {
    expect(traveller(STORY.walkStart).x).toBeGreaterThan(W + 20);
  });

  it('the door is open while they go through it', () => {
    for (let t = STORY.thresholdEnd; t < STORY.insideEnd; t += 0.1) expect(doorOpen(t)).toBeGreaterThan(0.99);
  });
});

