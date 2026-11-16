/**
 * Regenerates public/og-image.png, the 1200×630 link-preview image, by
 * screenshotting the catalogue. Expects a server on BASE (default the vite
 * preview port). Run:  pnpm build && pnpm preview &  then  node scripts/make-og-image.ts
 */
import { chromium } from 'playwright';

const BASE = process.env.BASE ?? 'http://localhost:6132/';
const OUT = new URL('../public/og-image.png', import.meta.url).pathname;

const browser = await chromium.launch();
try {
  const page = await browser.newPage({ viewport: { width: 1200, height: 630 }, deviceScaleFactor: 1 });
  await page.goto(BASE, { waitUntil: 'load' });
  await page.waitForFunction(() => {
    const all = document.querySelectorAll('.case');
    return all.length > 0 && document.querySelectorAll('.case.is-ready').length === all.length;
  });
  await page.evaluate(() => document.fonts.ready);
  // Let the masthead and cases finish their entrance before the shot.
  await page.evaluate(() => Promise.all(document.getAnimations().map((a) => a.finished)));
  await page.mouse.move(0, 0);
  await page.waitForTimeout(500);
  await page.screenshot({ path: OUT });
  console.log(`wrote ${OUT}`);
} finally {
  await browser.close();
}
