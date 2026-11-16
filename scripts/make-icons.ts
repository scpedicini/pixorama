/**
 * Regenerates the favicon set in public/ from the 16×16 pixel grid below
 * (the standard favicon set):
 *   favicon.svg, favicon.ico (16–256), favicon-192x192.png, apple-touch-icon.png
 * Needs ImageMagick (`magick`) on the PATH. Run:  node scripts/make-icons.ts
 */
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

// A tiny framed diorama: sky, the sun, two hills and a meadow, in the catalogue's palette.
const PALETTE: Record<string, string> = {
  F: '#2b2620', // frame
  s: '#a9c4bd', // sky
  S: '#c98d27', // sun (saffron)
  h: '#56633f', // far hill (moss)
  H: '#3f4a2e', // near hill
  g: '#8a9a5b', // meadow
  r: '#a3303f', // a crimson flower
};
const GRID = [
  'FFFFFFFFFFFFFFFF',
  'FssssssssssssssF',
  'FsssssssssSSsssF',
  'FssssssssSSSSssF',
  'FssssssssSSSSssF',
  'FsssssssssSSsssF',
  'FssssssssssssssF',
  'FsssshsssssssssF',
  'FssshhhssssssssF',
  'FsshhhhhsssHsssF',
  'FshhhhhhhsHHHssF',
  'FhhhhhhhhHHHHHsF',
  'FHHHHHHHHHHHHHHF',
  'FggggrggggggrggF',
  'FggggggggggggggF',
  'FFFFFFFFFFFFFFFF',
];

function svg(): string {
  const rects: string[] = [];
  GRID.forEach((row, y) => {
    for (let x = 0; x < row.length; ) {
      let end = x + 1;
      while (row[end] === row[x]) end++;
      rects.push(`<rect x="${x}" y="${y}" width="${end - x}" height="1" fill="${PALETTE[row[x]]}"/>`);
      x = end;
    }
  });
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16" shape-rendering="crispEdges">${rects.join('')}</svg>\n`;
}

for (const row of GRID) if (row.length !== 16 || [...row].some((c) => !PALETTE[c])) throw new Error(`bad row: ${row}`);

const out = new URL('../public/', import.meta.url).pathname;
mkdirSync(out, { recursive: true });
writeFileSync(join(out, 'favicon.svg'), svg());

// Raster sizes come from a 16 px PNG scaled with nearest-neighbour, so the pixels stay square.
const tmp = mkdtempSync(join(tmpdir(), 'icons-'));
try {
  const base = join(tmp, 'icon-16.png');
  execFileSync('magick', ['-background', 'none', '-density', '96', join(out, 'favicon.svg'), '-resize', '16x16', base]);
  const scaled = (size: number, file: string) => execFileSync('magick', [base, '-filter', 'point', '-resize', `${size}x${size}`, file]);
  scaled(192, join(out, 'favicon-192x192.png'));
  scaled(180, join(out, 'apple-touch-icon.png'));
  const sizes = [16, 32, 48, 64, 256].map((s) => {
    const f = join(tmp, `icon-${s}.png`);
    scaled(s, f);
    return f;
  });
  execFileSync('magick', [...sizes, join(out, 'favicon.ico')]);
} finally {
  rmSync(tmp, { recursive: true, force: true });
}
console.log('wrote favicon.svg, favicon.ico, favicon-192x192.png, apple-touch-icon.png to public/');
