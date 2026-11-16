/**
 * Font-swap check: does any text visibly change typeface after it appears
 * (a flash of fallback text, "FOUT")? Runs a production build in Chromium,
 * Firefox and WebKit, cold and warm, with fast and slow font downloads.
 *
 *   pnpm exec vite build --outDir tmp/fontcheck-dist && DIST=tmp/fontcheck-dist pnpm font-check
 *   ENGINES=webkit CONDITIONS=fonts-800,css-3500 DIST=tmp/fontcheck-dist pnpm font-check
 *   BASE_URL=http://localhost:6132 pnpm font-check     (the running dev server)
 *
 * It serves DIST itself, with the live site's cache tiers (hashed /assets/*
 * immutable, HTML no-store, everything else a day) so warm navigations hit the
 * HTTP cache the way they do in production, and holds each .woff2 response
 * back by the delay under test. (Playwright's request routing would disable the
 * browser cache, so the delay is done server-side.)
 *
 * Conditions (CONDITIONS, comma-separated; default all):
 *   fonts-0     fonts as fast as the local server serves them
 *   fonts-800   every .woff2 held back 800 ms (a slow first visit)
 *   fonts-5000  held back 5 s, past the 3 s wait in src/fonts.ts
 *   css-3500    the stylesheet held back 3.5 s, so the @font-face rules
 *               arrive after that wait has given up
 *   fonts-404   every .woff2 missing
 *
 * In the page, every animation frame, for each tracked element that's visible,
 * it records the laid-out width of its text (a Range over its contents), and
 * which family is first in its computed font stack. Verdicts:
 *   SWAP         the width changed while visible: the face visibly changed
 *   UNCOMMITTED  visible while its stack still led with a web font that hadn't
 *                loaded, so whatever was drawn (fallback, or nothing) could
 *                still be replaced. Catches a change the width might not.
 *   fallback     visible in a local fallback face, chosen for the whole page
 *                view (src/fonts.ts gave up waiting); fine, if not ideal
 *   ok           visible in its web font from the first frame
 * Run with any delay, a clean result is only ok and fallback.
 */
import { createReadStream, existsSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, join, normalize } from 'node:path';
import { type Browser, type BrowserContext, chromium, firefox, type Page } from 'playwright';
import { webkit as webkit161 } from 'playwright-webkit'; // see layout-shots.ts

const DIST = process.env.DIST ?? 'dist';
const PORT = Number(process.env.PORT ?? 6150);
// BASE_URL: test a server that's already running (the dev server, say) instead.
// Then only fonts-0 runs: only the built-in server can slow things down.
const EXTERNAL = process.env.BASE_URL;
const BASE = EXTERNAL ?? `http://localhost:${PORT}`;
const ENGINES = (process.env.ENGINES ?? 'chromium,firefox,webkit').split(',');
const WATCH_MS = Number(process.env.WATCH_MS ?? 4000);
const SCENE = process.env.SCENE ?? 'giraffe-biting';

const webkit = { launch: () => webkit161.launch() as unknown as Promise<Browser> };
const LAUNCHERS: Record<string, { launch: () => Promise<Browser> }> = { chromium, firefox, webkit };

const CATALOGUE_TEXT = ['.masthead h1', '.masthead h1 em', '.lede', '.making h2', '.case .tag h2', '.case .tag .desc'];
const PLAYER_TEXT = ['.hud-title', '.hud-back span'];

// ── Server ──
type Condition = { name: string; fontDelay: number; cssDelay: number; fontMissing: boolean };
const ALL_CONDITIONS: Condition[] = [
  { name: 'fonts-0', fontDelay: 0, cssDelay: 0, fontMissing: false },
  { name: 'fonts-800', fontDelay: 800, cssDelay: 0, fontMissing: false },
  { name: 'fonts-5000', fontDelay: 5000, cssDelay: 0, fontMissing: false },
  { name: 'css-3500', fontDelay: 0, cssDelay: 3500, fontMissing: false },
  { name: 'fonts-404', fontDelay: 0, cssDelay: 0, fontMissing: true },
];
const wanted = process.env.CONDITIONS?.split(',');
const CONDITIONS = ALL_CONDITIONS.filter((c) => !wanted || wanted.includes(c.name));
let cond: Condition = ALL_CONDITIONS[0];
/** .woff2 requests reaching the server during the current journey, by path. */
const fontHits = new Map<string, number>();
const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.woff2': 'font/woff2',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.txt': 'text/plain',
};
const server = createServer((req, res) => {
  const url = new URL(req.url ?? '/', BASE);
  let file = normalize(join(DIST, decodeURIComponent(url.pathname)));
  if (!file.startsWith(normalize(DIST))) return void res.writeHead(403).end();
  if (!existsSync(file) || statSync(file).isDirectory()) file = join(DIST, 'index.html');
  const ext = extname(file);
  const cache = ext === '.html' ? 'no-store' : url.pathname.startsWith('/assets/') ? 'public, max-age=31536000, immutable' : 'public, max-age=86400';
  const send = () => {
    res.writeHead(200, { 'Content-Type': TYPES[ext] ?? 'application/octet-stream', 'Cache-Control': cache });
    createReadStream(file).pipe(res);
  };
  if (ext === '.woff2') fontHits.set(url.pathname, (fontHits.get(url.pathname) ?? 0) + 1);
  if (ext === '.woff2' && cond.fontMissing) return void res.writeHead(404).end();
  const delay = ext === '.woff2' ? cond.fontDelay : ext === '.css' ? cond.cssDelay : 0;
  if (delay) setTimeout(send, delay);
  else send();
});

// ── In-page recorder ──
type Track = {
  sel: string;
  present: boolean;
  widths: number[];
  swap: boolean;
  uncommitted: boolean;
  fallback: boolean;
  firstSeen: number | null;
};
declare global {
  interface Window {
    __fontLog: { t0: number; tracks: Record<string, Track> };
  }
}

function recorder(selectors: string[]): void {
  const WEB = ['IM Fell English', 'IM Fell English SC', 'Cutive Mono'];
  const t0 = performance.now();
  const tracks: Record<string, Track> = {};
  for (const sel of selectors) tracks[sel] = { sel, present: false, widths: [], swap: false, uncommitted: false, fallback: false, firstSeen: null };
  window.__fontLog = { t0, tracks };
  const unquote = (f: string) => f.trim().replace(/^["']|["']$/g, '');
  const visible = (el: Element) => {
    for (let e: Element | null = el; e; e = e.parentElement) {
      const cs = getComputedStyle(e);
      if (cs.display === 'none' || cs.visibility === 'hidden' || Number(cs.opacity) === 0) return false;
    }
    return true;
  };
  const tick = () => {
    for (const tr of Object.values(tracks)) {
      const el = document.querySelector(tr.sel);
      if (!el || !el.textContent?.trim()) continue;
      tr.present = true;
      if (!visible(el)) continue;
      const range = document.createRange();
      range.selectNodeContents(el);
      const w = Math.round(range.getBoundingClientRect().width * 10) / 10;
      if (tr.firstSeen === null) tr.firstSeen = Math.round(performance.now() - t0);
      if (tr.widths.length && Math.abs(tr.widths[tr.widths.length - 1] - w) > 0.3) tr.swap = true;
      if (!tr.widths.length || tr.widths[tr.widths.length - 1] !== w) tr.widths.push(w);
      const cs = getComputedStyle(el);
      const primary = unquote(cs.fontFamily.split(',')[0]);
      if (!WEB.includes(primary)) {
        tr.fallback = true; // a local face, for good
        continue;
      }
      const style = cs.fontStyle === 'italic' ? 'italic' : 'normal';
      const faces = [...document.fonts].filter((f) => unquote(f.family) === primary && f.style === style);
      if (!faces.some((f) => f.status === 'loaded')) tr.uncommitted = true;
    }
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}

async function watch(page: Page): Promise<Record<string, Track>> {
  await page.waitForTimeout(WATCH_MS);
  return page.evaluate(() => window.__fontLog.tracks);
}

/** Font downloads per journey: a font fetched twice means a preload didn't match its @font-face. */
const downloads: { engine: string; cond: string; journey: string; files: number; dupes: string[] }[] = [];
function countDownloads(engine: string, journey: string): void {
  const dupes = [...fontHits].filter(([, n]) => n > 1).map(([p, n]) => `${p.split('/').pop()} ×${n}`);
  downloads.push({ engine, cond: cond.name, journey, files: fontHits.size, dupes });
  fontHits.clear();
}

type Row = { engine: string; cond: string; journey: string; sel: string; firstSeen: number | null; verdict: string; widths: number[] };
const rows: Row[] = [];
const keep = (engine: string, journey: string, tracks: Record<string, Track>) => {
  for (const tr of Object.values(tracks)) {
    if (!tr.present) continue;
    const verdict = tr.swap ? 'SWAP' : tr.uncommitted ? 'UNCOMMITTED' : tr.fallback ? 'fallback' : 'ok';
    rows.push({ engine, cond: cond.name, journey, sel: tr.sel, firstSeen: tr.firstSeen, verdict, widths: tr.widths });
  }
};

async function fresh(browser: Browser): Promise<BrowserContext> {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  await ctx.addInitScript(recorder, [...CATALOGUE_TEXT, ...PLAYER_TEXT]);
  return ctx;
}

async function run(engine: string, c: Condition): Promise<void> {
  cond = c;
  fontHits.clear();
  const browser = await LAUNCHERS[engine].launch();
  try {
    // 1. A scene opened cold (a shared link, a first visit).
    let ctx = await fresh(browser);
    let page = await ctx.newPage();
    await page.goto(`${BASE}/?scene=${SCENE}`);
    keep(engine, 'cold scene', await watch(page));
    countDownloads(engine, 'cold scene');
    await ctx.close();

    // 2. The catalogue cold, then into a scene and back again (warm cache).
    ctx = await fresh(browser);
    page = await ctx.newPage();
    await page.goto(`${BASE}/`);
    keep(engine, 'cold catalogue', await watch(page));
    countDownloads(engine, 'cold catalogue');
    await page.locator(`a.case[href*="scene=${SCENE}"]`).click();
    await page.waitForURL(/scene=/);
    keep(engine, 'catalogue → scene', await watch(page));
    countDownloads(engine, 'catalogue → scene');
    await page.keyboard.press('Escape');
    await page.waitForURL((u) => !u.search.includes('scene='));
    keep(engine, 'scene → catalogue', await watch(page));
    countDownloads(engine, 'scene → catalogue');
    await ctx.close();
  } finally {
    await browser.close();
  }
}

if (!EXTERNAL) await new Promise<void>((done) => server.listen(PORT, done));
try {
  for (const engine of ENGINES) for (const c of EXTERNAL ? [ALL_CONDITIONS[0]] : CONDITIONS) await run(engine, c);
} finally {
  server.close();
}

let bad = 0;
for (const r of rows) {
  if (r.verdict === 'SWAP' || r.verdict === 'UNCOMMITTED') bad++;
  console.log(
    [r.engine.padEnd(8), r.cond.padEnd(10), r.journey.padEnd(18), r.sel.padEnd(18), `${r.firstSeen ?? '-'}ms`.padStart(7), r.verdict.padEnd(11), r.widths.join(' → ')].join('  '),
  );
}
if (!EXTERNAL) {
  console.log('\nFont downloads per journey (warm journeys should be 0: hashed fonts are cached immutable):');
  for (const d of downloads) {
    if (d.dupes.length) bad++;
    console.log(`  ${d.engine.padEnd(8)}  ${d.cond.padEnd(10)}  ${d.journey.padEnd(18)}  ${d.files} file(s)${d.dupes.length ? `  DOWNLOADED TWICE: ${d.dupes.join(', ')}` : ''}`);
  }
}
console.log(bad ? `\n${bad} problem(s).` : '\nNo font swaps, and no font downloaded twice.');
process.exitCode = bad ? 1 : 0;
