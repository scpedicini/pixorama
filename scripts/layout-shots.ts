/**
 * Layout check for the catalogue: screenshots + measurements across a matrix of
 * viewports and all three engines. Expects a server on BASE (default the vite
 * preview port). Run:  pnpm build && pnpm preview &  then  pnpm shots
 *
 *   ENGINES=chromium,firefox  SIZES=1000x900,ipad-portrait  OUT=shots/after  pnpm shots
 *   FONT=32      browser default font size in px (Chromium and Firefox; WebKit has no hook)
 *   SCROLLBAR=1  classic 17px scrollbars, as on Windows (Chromium only)
 *
 * Writes OUT/<engine>-<size>.png (full page) and OUT/metrics.json, prints any
 * problems found (horizontal overflow, art shrunk below 1× where the column
 * would hold it, art not filling its column, tags overlapping the next case,
 * sidebar overflow, page errors) and exits 1 if there are any.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { type Browser, chromium, firefox } from 'playwright';
// WebKit through Playwright 1.61.1: macOS 14 is pinned to the frozen WebKit r2251, and
// 1.62+ sends a setting it doesn't know (microsoft/playwright#42964).
import { webkit as webkit161 } from 'playwright-webkit';

const webkit = { launch: () => webkit161.launch() as unknown as Promise<Browser> };

type Size = { width: number; height: number; dpr: number; mobile: boolean };
const SIZES: Record<string, Size> = {
  'small-phone': { width: 320, height: 568, dpr: 2, mobile: true },
  'iphone-se': { width: 375, height: 667, dpr: 2, mobile: true },
  iphone: { width: 393, height: 852, dpr: 3, mobile: true },
  'phone-landscape': { width: 852, height: 393, dpr: 3, mobile: true },
  'ipad-portrait': { width: 820, height: 1180, dpr: 2, mobile: true },
  '1000x900': { width: 1000, height: 900, dpr: 2, mobile: false },
  'ipad-landscape': { width: 1180, height: 820, dpr: 2, mobile: true },
  laptop: { width: 1366, height: 768, dpr: 1, mobile: false },
  'laptop-1440': { width: 1440, height: 900, dpr: 2, mobile: false },
  '1800x1000': { width: 1800, height: 1000, dpr: 2, mobile: false },
  desktop: { width: 1920, height: 1080, dpr: 1, mobile: false },
  // Each side of the breakpoints (639/640, 999/1000) and a short laptop.
  '639x800': { width: 639, height: 800, dpr: 1, mobile: false },
  '640x800': { width: 640, height: 800, dpr: 1, mobile: false },
  '999x800': { width: 999, height: 800, dpr: 1, mobile: false },
  '1000x700': { width: 1000, height: 700, dpr: 1, mobile: false },
  '1280x720': { width: 1280, height: 720, dpr: 1, mobile: false },
  qhd: { width: 2560, height: 1440, dpr: 1, mobile: false },
  '4k': { width: 3840, height: 2160, dpr: 1, mobile: false },
};

const BASE = process.env.BASE ?? 'http://localhost:6132/';
const OUT = process.env.OUT ?? 'shots/current';
const engines = (process.env.ENGINES ?? 'chromium,firefox,webkit').split(',');
const sizeNames = process.env.SIZES
  ? process.env.SIZES.split(',').map((s) => {
      if (SIZES[s]) return s;
      const [w, h] = s.split('x').map(Number);
      SIZES[s] = { width: w, height: h, dpr: 1, mobile: false };
      return s;
    })
  : Object.keys(SIZES);
const FONT = Number(process.env.FONT) || 0;
const SCROLLBAR = process.env.SCROLLBAR === '1';
const launchers = {
  // Headless Chromium hides scrollbars unless told not to.
  chromium: () => chromium.launch(SCROLLBAR ? { ignoreDefaultArgs: ['--hide-scrollbars'] } : {}),
  firefox: () => firefox.launch(FONT ? { firefoxUserPrefs: { 'font.size.variable.x-western': FONT } } : {}),
  webkit: () => webkit.launch(),
} as const;

mkdirSync(OUT, { recursive: true });
const all: Record<string, unknown> = {};
const problems: string[] = [];

for (const engine of engines) {
  if (FONT && engine === 'webkit') {
    console.log('webkit: skipped (no way to set its default font size)');
    continue;
  }
  const browser = await launchers[engine as keyof typeof launchers]();
  for (const name of sizeNames) {
    const s = SIZES[name];
    const ctx = await browser.newContext({
      viewport: { width: s.width, height: s.height },
      deviceScaleFactor: s.dpr,
      hasTouch: s.mobile,
      isMobile: s.mobile,
    });
    const page = await ctx.newPage();
    if (FONT && engine === 'chromium') {
      const cdp = await ctx.newCDPSession(page);
      await cdp.send('Page.enable');
      await cdp.send('Page.setFontSizes', { fontSizes: { standard: FONT, fixed: Math.round(FONT * 0.8125) } });
    }
    if (SCROLLBAR && engine === 'chromium') {
      await page.addInitScript(() => {
        const st = document.createElement('style');
        st.textContent = '::-webkit-scrollbar{width:17px;height:17px;background:#ddd}::-webkit-scrollbar-thumb{background:#999}';
        document.addEventListener('DOMContentLoaded', () => document.head.appendChild(st));
      });
    }
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(String(e)));
    page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
    // Playwright's Firefox can't reach external hosts from some sandboxes; fetch the fonts through Node.
    await page.route(/fonts\.(googleapis|gstatic)\.com/, async (route) => {
      try {
        await route.fulfill({ response: await route.fetch() });
      } catch {} // context closed mid-request
    });
    await page.goto(BASE, { waitUntil: 'load' });
    await page.waitForFunction(
      () => {
        const all = document.querySelectorAll('.case');
        return all.length > 0 && document.querySelectorAll('.case.is-ready').length === all.length;
      },
      null,
      { timeout: 30_000 },
    );
    await page.evaluate(() => document.fonts.ready);
    await page.waitForTimeout(1800); // entrance animations
    const m = await page.evaluate(() => {
      const r = (e: Element) => {
        const b = e.getBoundingClientRect();
        return { x: Math.round(b.left), y: Math.round(b.top + scrollY), w: Math.round(b.width), h: Math.round(b.height) };
      };
      // Text wider than its own box, whether clipped or spilling visibly into a neighbour.
      // (Inline elements report clientWidth 0 and are covered by their block parent.)
      const clipped = [...document.querySelectorAll('.tag *, .masthead *, .colophon *')]
        .filter((e) => {
          const h = e as HTMLElement;
          return h.clientWidth > 0 && h.scrollWidth > h.clientWidth + 1;
        })
        .map((e) => `${e.tagName.toLowerCase()}.${(e as HTMLElement).className || '-'}`);
      return {
        docW: document.documentElement.scrollWidth,
        vw: document.documentElement.clientWidth,
        docH: document.documentElement.scrollHeight,
        masthead: r(document.querySelector('.masthead')!),
        cases: [...document.querySelectorAll('.case')].map((c) => {
          const canvas = c.querySelector('canvas')!;
          const tagEl = c.querySelector('.tag')!;
          return { case: r(c), canvas: r(canvas), native: canvas.width, tag: r(tagEl),
            hidden: ['.at1080', '.notes'].filter((q) => tagEl.querySelector(q) && (tagEl.querySelector(q) as HTMLElement).offsetParent === null), frame: 2 * parseFloat(getComputedStyle(c.querySelector('.vitrine')!).paddingLeft) };
        }),
        clipped,
        // Label and value rows (Dimensions, Loop, …) that break onto a second line.
        wrappedRows: [...document.querySelectorAll('.tag dl > div')]
          .filter((d) => (d as HTMLElement).offsetParent !== null && getComputedStyle(d).display === 'flex')
          .filter((d) => {
            const dd = d.querySelector('dd')!;
            return dd.getClientRects().length > 1 || dd.getBoundingClientRect().height > parseFloat(getComputedStyle(dd).lineHeight || '20') * 1.5 + 2;
          })
          .map((d) => d.textContent!.trim()),
        casesW: document.querySelector('.cases')!.clientWidth,
        // Anything in the sidebar poking out past its right edge (a too-big title, say).
        sidebarOverflow: (() => {
          const side = document.querySelector('.sidebar')!;
          if (getComputedStyle(side).display === 'contents') return 0;
          const right = side.getBoundingClientRect().right;
          return Math.max(0, ...[...side.querySelectorAll('*')].map((e) => Math.round(e.getBoundingClientRect().right - right)));
        })(),
      };
    });
    all[`${engine}-${name}`] = { ...m, errors };
    const key = `${engine}-${name}`;
    if (m.docW > m.vw) problems.push(`${key}: horizontal overflow ${m.docW} > ${m.vw}`);
    for (const [i, c] of m.cases.entries()) {
      // Frame = vitrine width minus the canvas; the art should be 1× whenever the column can hold it,
      // and otherwise fill the column.
      const frame = c.frame;
      const roomFor1x = m.casesW >= c.native + frame;
      if (roomFor1x && c.canvas.w < c.native) problems.push(`${key}: case ${i} art shrunk to ${c.canvas.w}px though the column (${m.casesW}px) fits 1×`);
      if (!roomFor1x && c.canvas.w + frame < m.casesW - 2) problems.push(`${key}: case ${i} art ${c.canvas.w}px doesn't fill its ${m.casesW}px column`);
      // Tag overlapping the next case?
      const next = m.cases[i + 1];
      if (next && c.tag.y + c.tag.h > next.case.y + 4) problems.push(`${key}: case ${i} tag overlaps case ${i + 1}`);
      const beside = c.tag.x >= c.canvas.x + c.canvas.w - 30 || c.tag.x + c.tag.w <= c.canvas.x + 30;
      if (beside && c.hidden.length) problems.push(`${key}: case ${i} full tag is missing ${c.hidden.join(', ')}`);
      if (c.tag.x + c.tag.w > m.vw || c.tag.x < 0) problems.push(`${key}: case ${i} tag off-screen`);
    }
    if (m.wrappedRows.length) problems.push(`${key}: tag rows wrap: ${[...new Set(m.wrappedRows)].join(' / ')}`);
    if (m.clipped.length) problems.push(`${key}: text overflows its box in ${[...new Set(m.clipped)].join(', ')}`);
    if (m.sidebarOverflow > 1) problems.push(`${key}: sidebar content overflows by ${m.sidebarOverflow}px`);
    if (errors.length) problems.push(`${key}: errors ${errors.join(' | ')}`);
    await page.screenshot({ path: `${OUT}/${key}.png`, fullPage: true });
    await page.unrouteAll({ behavior: 'ignoreErrors' });
    await ctx.close();
    const c0 = m.cases[0];
    console.log(
      `${key.padEnd(28)} doc ${m.docW}×${m.docH}  art ${c0.canvas.w}px (${((c0.canvas.w / c0.native) * 100).toFixed(0)}%)  tag ${c0.tag.w}×${c0.tag.h}  col ${m.casesW}`,
    );
  }
  await browser.close();
}

writeFileSync(`${OUT}/metrics.json`, JSON.stringify(all, null, 2));
console.log(problems.length ? `\nPROBLEMS:\n  ${problems.join('\n  ')}` : '\nNo problems found.');
process.exitCode = problems.length ? 1 : 0;
