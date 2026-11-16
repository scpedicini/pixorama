/**
 * Contract tests run against every registered scene. A new scene gets these
 * for free by being added to src/scenes/registry.ts.
 */
import { describe, expect, it } from 'vitest';
import { PixelBuffer } from '../src/engine/buffer';
import { catalogueIds, DEFAULT_SCENE_ID, loadScene, sceneIds, UNLISTED } from '../src/scenes/registry';
import { diff, frame } from './helpers/frames';

describe('registry', () => {
  it('has the default scene', () => {
    expect(sceneIds()).toContain(DEFAULT_SCENE_ID);
  });

  it('lists every registered scene in the catalogue except the unlisted ones', () => {
    for (const id of UNLISTED) expect(sceneIds()).toContain(id); // still playable by URL
    expect(catalogueIds()).toEqual(sceneIds().filter((id) => !UNLISTED.has(id)));
    expect(catalogueIds()).not.toContain('starter');
    expect(catalogueIds()).toContain(DEFAULT_SCENE_ID);
  });

  it('rejects unknown ids', async () => {
    await expect(loadScene('no-such-scene')).rejects.toThrow(/Unknown scene/);
  });
});

describe.each(sceneIds())('scene "%s"', (id) => {
  it('meets the scene contract', async () => {
    const def = await loadScene(id);
    const { width: w, height: h, loopSeconds: L } = def;
    const a = def.create();
    const b = def.create();
    const at = (k: number) => k * L;

    // Fills every pixel, opaquely, even over a buffer full of garbage.
    const out = new PixelBuffer(w, h);
    out.data.fill(0);
    a.render(at(0.23), out);
    expect(out.data.every((c) => c >>> 24 === 255)).toBe(true);
    const junk = new PixelBuffer(w, h);
    junk.data.fill(0xff00ff00);
    a.render(at(0.23), junk);
    expect(diff(junk.data, out.data)).toBe(0);

    // Deterministic across instances, interleaved.
    for (const k of [0, 0.11, 0.5, 0.97]) expect(diff(frame(a, w, h, at(k)), frame(b, w, h, at(k)))).toBe(0);

    // Independent of render history: a, b, a gives the same a.
    const shared = new PixelBuffer(w, h);
    const first = frame(a, w, h, at(0.3), shared);
    frame(a, w, h, at(0.8), shared);
    expect(diff(frame(a, w, h, at(0.3), shared), first)).toBe(0);

    // Periodic: t, t + loop and t − 2·loop are identical. Sample at dyadic
    // fractions of the loop so t ± loop is exact in floating point; otherwise
    // a 1-ulp difference can legitimately flip one rounded pixel.
    for (const k of [0, 3 / 8, 39 / 64, 63 / 64]) {
      const f = frame(a, w, h, at(k));
      expect(diff(f, frame(a, w, h, at(k) + L))).toBe(0);
      expect(diff(f, frame(a, w, h, at(k) - 2 * L))).toBe(0);
    }

    // Actually animates.
    expect(diff(frame(a, w, h, at(0.25)), frame(a, w, h, at(0.25) + 0.25))).toBeGreaterThan(0);
  });
});
