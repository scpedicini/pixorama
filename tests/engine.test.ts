import { describe, expect, it } from 'vitest';
import { PixelBuffer } from '../src/engine/buffer';
import { B, G, hex, mix, R, rgb } from '../src/engine/color';
import { bayer, dmix } from '../src/engine/dither';
import { createLoop } from '../src/engine/loop';
import { ring, track } from '../src/engine/math';

const LOOP = 32;
const { wrap: wrapTime, cyc, osc, step, since, local } = createLoop(LOOP);
import { Mask, outline } from '../src/engine/mask';
import { Pen } from '../src/engine/pen';
import { fbm2, noise2, rand, Rng } from '../src/engine/rng';

describe('colour', () => {
  it('packs and unpacks channels', () => {
    const c = hex('#c3374f');
    expect([R(c), G(c), B(c)]).toEqual([0xc3, 0x37, 0x4f]);
    expect(c >>> 24).toBe(255);
  });

  it('mixes linearly and hits both endpoints exactly', () => {
    const a = rgb(0, 100, 200);
    const b = rgb(200, 100, 0);
    expect(mix(a, b, 0)).toBe(a);
    expect(mix(a, b, 1)).toBe(b);
    const m = mix(a, b, 0.5);
    expect(R(m)).toBeCloseTo(100, -1);
    expect(G(m)).toBe(100);
    expect(B(m)).toBeCloseTo(100, -1);
  });
});

describe('loop time', () => {
  it('wraps any time into [0, LOOP)', () => {
    expect(wrapTime(0)).toBe(0);
    expect(wrapTime(LOOP)).toBe(0);
    expect(wrapTime(-1)).toBeCloseTo(LOOP - 1);
    expect(wrapTime(LOOP * 3 + 2.5)).toBeCloseTo(2.5);
  });

  it('oscillators with whole cycles per loop are continuous across the seam', () => {
    for (const n of [1, 3, 7, 97]) {
      expect(osc(LOOP - 1e-6, n)).toBeCloseTo(osc(0, n), 3);
      expect(cyc(LOOP / (2 * n), n)).toBeCloseTo(0.5);
    }
  });

  it('steps through sprite frames in order', () => {
    const seen = new Set<number>();
    for (let t = 0; t < LOOP; t += 0.01) seen.add(step(t, 4, 6));
    expect([...seen].sort()).toEqual([0, 1, 2, 3, 4, 5]);
  });

  it('measures time since a once-per-loop event across the wrap', () => {
    expect(since(1, LOOP - 1)).toBeCloseTo(2);
    expect(since(5, 3)).toBeCloseTo(2);
  });

  it('damped rings die out well before the loop comes round', () => {
    expect(Math.abs(ring(LOOP * 0.9, 2.4, 3.2))).toBeLessThan(1e-6);
  });

  it('rejects nonsense loop lengths', () => {
    expect(() => createLoop(0)).toThrow();
    expect(() => createLoop(Number.NaN)).toThrow();
  });

  it('different loops keep their own time', () => {
    const short = createLoop(12);
    expect(short.wrap(13)).toBeCloseTo(1);
    expect(short.osc(12 - 1e-6, 5)).toBeCloseTo(short.osc(0, 5), 3);
    expect(local(LOOP / 4 + 1, 4)).toBeCloseTo(1);
  });

  it('interpolates keyframe tracks', () => {
    const k = [[0, 0], [1, 10], [2, 10]] as const;
    expect(track(k, -1)).toBe(0);
    expect(track(k, 0.5)).toBeCloseTo(5);
    expect(track(k, 1.5)).toBe(10);
    expect(track(k, 9)).toBe(10);
  });
});

describe('deterministic randomness', () => {
  it('hashes are stable and in [0, 1)', () => {
    expect(rand(1, 2, 3)).toBe(rand(1, 2, 3));
    expect(rand(1, 2, 3)).not.toBe(rand(3, 2, 1));
    for (let i = 0; i < 1000; i++) {
      const v = rand(i, 42);
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThan(1);
    }
  });

  it('seeded generators replay identically', () => {
    const a = new Rng(7);
    const b = new Rng(7);
    for (let i = 0; i < 50; i++) expect(a.next()).toBe(b.next());
  });

  it('noise tiles horizontally at its period (so drifting mist never seams)', () => {
    for (let y = 0; y < 5; y += 0.7)
      for (let x = 0; x < 3; x += 0.37) {
        expect(noise2(x + 72, y, 5, 72)).toBeCloseTo(noise2(x, y, 5, 72), 10);
        expect(fbm2(x + 10, y, 9, 10)).toBeCloseTo(fbm2(x, y, 9, 10), 10);
      }
  });
});

describe('dithering', () => {
  it('uses every Bayer threshold once per 4×4 tile', () => {
    const ts = new Set<number>();
    for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) ts.add(bayer(x, y));
    expect(ts.size).toBe(16);
  });

  it('a 50% dithered mix averages to the midpoint over a tile', () => {
    const a = rgb(0, 0, 0);
    const b = rgb(255, 255, 255);
    let sum = 0;
    for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) sum += R(dmix(a, b, 0.5, x, y, 1));
    expect(sum / 16).toBeCloseTo(127.5, -1);
  });
});

describe('shapes', () => {
  it('rasterises an ellipse with roughly the right area', () => {
    const m = Mask.ellipse(20, 20, 10, 6);
    let n = 0;
    m.forEach(() => n++);
    expect(n).toBeGreaterThan(Math.PI * 60 * 0.9);
    expect(n).toBeLessThan(Math.PI * 60 * 1.12);
  });

  it('never loses a tiny shape entirely', () => {
    expect(Mask.ellipse(3.2, 3.7, 0.1, 0.1).empty).toBe(false);
  });

  it('fills polygons with the even-odd rule', () => {
    const m = Mask.poly([[0, 0], [10, 0], [10, 10], [0, 10]]);
    expect(m.has(5, 5)).toBe(true);
    expect(m.has(11, 5)).toBe(false);
  });

  it('outlines a sprite with a one-pixel ring', () => {
    const b = new PixelBuffer(9, 9);
    b.set(4, 4, rgb(200, 0, 0));
    outline(b);
    expect(b.get(3, 4)).not.toBe(0);
    expect(b.get(4, 3)).not.toBe(0);
    expect(b.get(3, 3)).toBe(0); // 4-connected only: crisp corners
  });

  it('a mirrored pen draws the mirror image', () => {
    const a = new PixelBuffer(20, 10);
    const b = new PixelBuffer(20, 10);
    new Pen(a, 10, 5, false).px(3, 0, rgb(1, 2, 3));
    new Pen(b, 10, 5, true).px(3, 0, rgb(1, 2, 3));
    expect(a.get(13, 5)).not.toBe(0);
    expect(b.get(6, 5)).not.toBe(0);
  });

  it('clips rectangles, drawing nothing for one entirely off the buffer', () => {
    const c = rgb(9, 9, 9);
    for (const [x, y, w, h] of [[-3, 0, 1, 1], [0, -3, 2, 1], [8, 0, 2, 2], [0, 4, 2, 2], [2, 1, 0, 2]]) {
      const b = new PixelBuffer(8, 4);
      b.fillRect(x, y, w, h, c);
      expect(b.data.every((v) => v === 0)).toBe(true);
    }
    const b = new PixelBuffer(8, 4);
    b.fillRect(-2, -1, 4, 3, c); // overlaps the top-left corner: covers x 0..1, y 0..1
    expect(b.data.filter((v) => v === c).length).toBe(4);
  });

  it('frozen layers composite exactly like a per-pixel blit', () => {
    const src = new PixelBuffer(32, 8);
    for (let i = 0; i < 40; i++) src.set((i * 7) % 32, (i * 3) % 8, rgb(i, 2 * i, 3 * i));
    const a = new PixelBuffer(32, 8);
    const b = new PixelBuffer(32, 8);
    a.blit(src, 0, 0);
    b.blitFrozen(src.freeze());
    expect(Array.from(b.data)).toEqual(Array.from(a.data));
  });
});
