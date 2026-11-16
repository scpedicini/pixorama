/**
 * Build step: render each catalogue scene's poster frame (its posterTime) to
 * src/picker/posters/<id>.png, which the catalogue shows while the live scene
 * is still being built. Runs before `vite build` (see the `build` script), so
 * the posters always match the scenes they came from; they're not checked in.
 *   pnpm posters
 */
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { test } from 'vitest';
import { PixelBuffer } from '../src/engine/buffer';
import { catalogueIds, loadScene } from '../src/scenes/registry';
import { encodePng } from './png';

const DIR = new URL('../src/picker/posters/', import.meta.url).pathname;

test('posters', async () => {
  rmSync(DIR, { recursive: true, force: true }); // drop posters of scenes that are gone
  mkdirSync(DIR, { recursive: true });
  for (const id of catalogueIds()) {
    const def = await loadScene(id);
    const fb = new PixelBuffer(def.width, def.height);
    def.create().render(def.posterTime ?? def.loopSeconds / 2, fb);
    const png = encodePng(fb);
    writeFileSync(`${DIR}${id}.png`, png);
    console.log(`posters/${id}.png  ${(png.length / 1024).toFixed(0)} KB`);
  }
});
