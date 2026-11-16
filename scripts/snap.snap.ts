/**
 * Dev tool: render frames of any scene to PNG without a browser.
 *   SCENE=<id> SNAP="t:x,y,w,h:scale;t2:..." pnpm snap
 * e.g. SCENE=chard-hollow SNAP="0;12.5:200,200,160,100:6" pnpm snap
 * Output: snaps/<scene>/t<time>[_crop].png
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { test } from 'vitest';
import { PixelBuffer } from '../src/engine/buffer';
import { DEFAULT_SCENE_ID, loadScene } from '../src/scenes/registry';
import { encodePng } from './png';

test('snap', async () => {
  const def = await loadScene(process.env.SCENE ?? DEFAULT_SCENE_ID);
  const scene = def.create();
  const fb = new PixelBuffer(def.width, def.height);
  const dir = `snaps/${def.id}`;
  mkdirSync(dir, { recursive: true });
  for (const item of (process.env.SNAP ?? '0').split(';')) {
    const [ts, crop, sc] = item.split(':');
    const t = Number(ts);
    if (!Number.isFinite(t)) throw new Error(`Bad time "${ts}" in SNAP`);
    const box = crop ? crop.split(',').map(Number) : [0, 0, def.width, def.height];
    if (box.length !== 4 || box.some((v) => !Number.isInteger(v)) || box[2] <= 0 || box[3] <= 0) throw new Error(`Bad crop "${crop}" (want x,y,w,h)`);
    const s = sc ? Number(sc) : crop ? 4 : 2;
    if (!Number.isInteger(s) || s < 1) throw new Error(`Bad scale "${sc}" (want a positive integer)`);
    scene.render(t, fb);
    const name = `${dir}/t${t.toFixed(2)}${crop ? '_' + crop.replace(/,/g, '-') : ''}.png`;
    writeFileSync(name, encodePng(fb, box[0], box[1], box[2], box[3], s));
    console.log(name);
  }
});
