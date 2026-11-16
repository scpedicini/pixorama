import { PixelBuffer } from '../../src/engine/buffer';
import type { SceneInstance } from '../../src/scenes/types';

export function frame(scene: SceneInstance, w: number, h: number, t: number, out = new PixelBuffer(w, h)): Uint32Array {
  scene.render(t, out);
  return out.data.slice();
}

/** Number of differing pixels. */
export function diff(a: Uint32Array, b: Uint32Array): number {
  let n = 0;
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) n++;
  return n;
}

/** FNV-1a over the raw pixel bytes. */
export function hashPixels(d: Uint32Array): string {
  let h = 0x811c9dc5;
  const b = new Uint8Array(d.buffer, d.byteOffset, d.byteLength);
  for (let i = 0; i < b.length; i++) h = Math.imul(h ^ b[i], 0x01000193) >>> 0;
  return h.toString(16).padStart(8, '0');
}

/**
 * Compare the change across the loop wrap with ordinary frame-to-frame
 * change at `samples` points through the loop. Best used on a scene variant
 * without high-frequency noise (e.g. rain off), so a jump would stand out.
 */
export function seamStats(scene: SceneInstance, w: number, h: number, loopSeconds: number, samples = 40, dt = 1 / 60) {
  const seam = diff(frame(scene, w, h, loopSeconds - dt), frame(scene, w, h, 0));
  const steps: number[] = [];
  for (let i = 0; i < samples; i++) {
    const t = (i + 0.5) * (loopSeconds / samples);
    steps.push(diff(frame(scene, w, h, t), frame(scene, w, h, t + dt)));
  }
  steps.sort((a, b) => a - b);
  return { seam, median: steps[steps.length >> 1], max: steps[steps.length - 1] };
}
