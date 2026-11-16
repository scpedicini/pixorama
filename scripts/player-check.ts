/**
 * Behaviour check for the catalogue → player → back journey and the player's
 * on-screen controls, on phones, tablets and desktops in all three engines.
 * Expects a server on BASE (default the dev port). Run:  pnpm player-check
 *
 *   ENGINES=webkit SIZES=iphone OUT=shots/player pnpm player-check
 */
import { mkdirSync, readFileSync } from 'node:fs';
import { type Browser, chromium, firefox, type Page } from 'playwright';
import { webkit as webkit161 } from 'playwright-webkit'; // see layout-shots.ts

/**
 * The scenes the catalogue should list, in order, read from the registry's source:
 * plain `node` can't import it (its imports carry no .ts extension).
 */
const CATALOGUE = (() => {
  const src = readFileSync(new URL('../src/scenes/registry.ts', import.meta.url), 'utf8');
  const body = (re: RegExp) => re.exec(src)?.[1] ?? '';
  const ids = [...body(/export const SCENES\b.*?=\s*\{([\s\S]*?)\n\};/).matchAll(/'?([\w-]+)'?\s*:\s*\(\)\s*=>\s*import\(/g)].map((m) => m[1]);
  const unlisted = new Set([...body(/UNLISTED[^=]*=\s*new Set\(\[([^\]]*)\]/).matchAll(/'([\w-]+)'/g)].map((m) => m[1]));
  if (!ids.length) throw new Error('could not read the scene list from src/scenes/registry.ts');
  return ids.filter((id) => !unlisted.has(id));
})();

const webkit = { launch: () => webkit161.launch() as unknown as Promise<Browser> };
const SIZES = {
  iphone: { width: 393, height: 852, dpr: 3, touch: true },
  'small-phone': { width: 320, height: 568, dpr: 2, touch: true },
  'phone-landscape': { width: 852, height: 393, dpr: 3, touch: true },
  'ipad-portrait': { width: 820, height: 1180, dpr: 2, touch: true },
  '1000x900': { width: 1000, height: 900, dpr: 2, touch: false },
  desktop: { width: 1920, height: 1080, dpr: 1, touch: false },
};
const BASE = process.env.BASE ?? 'http://localhost:6132/';
const OUT = process.env.OUT ?? 'shots/player';
const engines = (process.env.ENGINES ?? 'chromium,firefox,webkit').split(',');
const sizeNames = (process.env.SIZES?.split(',') ?? Object.keys(SIZES)) as Array<keyof typeof SIZES>;
const launchers = { chromium: () => chromium.launch(), firefox: () => firefox.launch(), webkit: () => webkit.launch() };

mkdirSync(OUT, { recursive: true });
const problems: string[] = [];

const hudShown = (page: Page) => page.evaluate(() => document.querySelector('.hud')!.classList.contains('is-shown'));
const time = (page: Page) => page.evaluate(() => (window as unknown as { diorama: { time: number } }).diorama.time);

for (const engine of engines) {
  const browser = await launchers[engine as keyof typeof launchers]();
  for (const name of sizeNames) {
    const s = SIZES[name];
    const key = `${engine}-${name}`;
    const fail = (msg: string) => problems.push(`${key}: ${msg}`);
    const ctx = await browser.newContext({
      viewport: { width: s.width, height: s.height },
      deviceScaleFactor: s.dpr,
      hasTouch: s.touch,
      isMobile: s.touch,
    });
    const page = await ctx.newPage();
    page.setDefaultTimeout(5000);
    page.setDefaultNavigationTimeout(30_000);
    const errors: string[] = [];
    try {
    page.on('pageerror', (e) => errors.push(String(e)));
    await page.route(/fonts\.(googleapis|gstatic)\.com/, async (r) => {
      try {
        await r.fulfill({ response: await r.fetch() });
      } catch {} // context closed mid-request
    });

    // ── Catalogue ──
    await page.goto(BASE, { waitUntil: 'load' });
    await page.waitForFunction(() => {
      const all = document.querySelectorAll('.case');
      return all.length > 0 && document.querySelectorAll('.case.is-ready').length === all.length;
    }, null, { timeout: 30_000 });
    const cat = await page.evaluate(() => ({
      cases: [...document.querySelectorAll<HTMLAnchorElement>('.case')].map((a) => a.getAttribute('href')),
      kicker: Boolean(document.querySelector('.kicker')),
      keysShown: getComputedStyle(document.querySelector('.keys')!).display !== 'none',
      record: document.body.textContent!.includes('record'),
    }));
    const listed = cat.cases.map((h) => new URL(h ?? '', BASE).searchParams.get('scene'));
    if (listed.join() !== CATALOGUE.join()) fail(`catalogue lists [${listed.join(', ')}], registry says [${CATALOGUE.join(', ')}]`);
    if (cat.cases.some((h) => h?.includes('starter'))) fail('starter is listed');
    if (cat.kicker) fail('kicker still present');
    if (cat.record) fail('catalogue still mentions recording');
    if (cat.keysShown === s.touch) fail(`key list ${cat.keysShown ? 'shown on touch' : 'hidden on desktop'}`);

    // Open the third case from partway down the page, to check the way back restores the scroll.
    const third = page.locator('.case').nth(2);
    await third.scrollIntoViewIfNeeded();
    if (s.touch) await third.locator('.vitrine').tap();
    else await third.locator('.vitrine').click();
    await page.waitForURL(/scene=/);
    // Where the opened case sat on screen when tapped (the tap itself may scroll it into view).
    const before = await page.evaluate(() => JSON.parse(sessionStorage.getItem('catalogue-return') ?? '{}') as { top?: number });
    await page.waitForSelector('.hud', { timeout: 30_000 });
    await page.waitForTimeout(300);

    // ── Player ──
    const hud = await page.evaluate(() => {
      const r = (q: string) => {
        const e = document.querySelector(q);
        if (!e) return null;
        const b = e.getBoundingClientRect();
        return { x: b.left, y: b.top, w: b.width, h: b.height, r: b.right, b: b.bottom };
      };
      const buttons = [...document.querySelectorAll<HTMLElement>('.hud-btn')].map((b) => ({
        label: b.getAttribute('aria-label') ?? b.textContent!.trim(),
        title: b.title,
        ...b.getBoundingClientRect().toJSON(),
      }));
      return {
        back: r('.hud-back'),
        title: r('.hud-title'),
        titleText: document.querySelector('.hud-title')?.textContent,
        bar: r('.hud-bar'),
        art: r('canvas'),
        buttons,
        full: Boolean(document.querySelector('[data-act="full"]')),
        fsEnabled: Boolean(document.fullscreenEnabled),
        vw: innerWidth,
        vh: innerHeight,
        docW: document.documentElement.scrollWidth,
      };
    });
    if (!(await hudShown(page))) fail('controls not shown on arrival');
    if (!hud.back || hud.back.x < 0 || hud.back.r > hud.vw || hud.back.y < 0) fail('back button missing or off-screen');
    if (hud.title && hud.back && hud.title.x < hud.back.r) fail('title overlaps the back button');
    if (hud.bar && (hud.bar.x < 0 || hud.bar.r > hud.vw || hud.bar.b > hud.vh)) fail('control bar off-screen');
    for (const b of hud.buttons) if (b.width < 44 || b.height < 44) fail(`button "${b.label}" is ${b.width}×${b.height} (< 44px)`);
    if (hud.full !== hud.fsEnabled) fail(`fullscreen button ${hud.full ? 'shown though unsupported' : 'missing'}`);
    if (hud.docW > hud.vw) fail('horizontal overflow');
    const keyHints = hud.buttons.some((b) => /\((Space|Esc|←|→|F)\)/.test(b.title));
    if (keyHints === s.touch) fail(`key hints ${keyHints ? 'shown on touch' : 'missing on desktop'}`);
    // On a phone in portrait the bars sit in the letterbox, clear of the art.
    // (The canvas fills the window; every listed scene is 16:9 and fits the width in portrait.)
    const artBottom = (hud.vh + (hud.vw * 9) / 16) / 2;
    if (name === 'iphone' && hud.bar && hud.bar.y < artBottom) fail('control bar covers the art in portrait');
    if (name === 'iphone' && hud.back && hud.back.b > (hud.vh - (hud.vw * 9) / 16) / 2) fail('back button covers the art in portrait');
    await page.screenshot({ path: `${OUT}/${key}-shown.png` });

    // Pause, then step forward one frame.
    const playBtn = page.locator('[data-act="play"]');
    const nextBtn = page.locator('[data-act="next"]');
    if (s.touch) await playBtn.tap();
    else await playBtn.click();
    const t0 = await time(page);
    await page.waitForTimeout(300);
    if (Math.abs((await time(page)) - t0) > 1e-9) fail('pause button did not pause');
    if ((await playBtn.getAttribute('aria-label')) !== 'Play') fail('play button label not updated');
    if (s.touch) await nextBtn.tap();
    else await nextBtn.click();
    await page.waitForTimeout(100);
    const dt = (await time(page)) - t0;
    if (Math.abs(dt - 1 / 30) > 1e-6) fail(`step forward moved ${dt.toFixed(4)} s, not 1/30`);
    if (s.touch) await playBtn.tap();
    else await playBtn.click();

    // Idle: the controls fade (move the mouse off them first on desktop).
    if (!s.touch) await page.mouse.move(s.width / 2, s.height / 2);
    await page.waitForTimeout(3400);
    if (await hudShown(page)) fail('controls did not fade when idle');
    if (s.touch) {
      // A tap on the scene brings them back; another hides them.
      await page.touchscreen.tap(s.width / 2, s.height / 2);
      await page.waitForTimeout(100);
      if (!(await hudShown(page))) fail('tap did not show the controls');
      await page.touchscreen.tap(s.width / 2, s.height / 2);
      await page.waitForTimeout(100);
      if (await hudShown(page)) fail('second tap did not hide the controls');
    } else {
      await page.mouse.move(s.width / 3, s.height / 3);
      await page.waitForTimeout(100);
      if (!(await hudShown(page))) fail('mouse move did not show the controls');
      // Keyboard: Space pauses, Esc returns.
      await page.keyboard.press('Space');
      const k0 = await time(page);
      await page.waitForTimeout(200);
      if (Math.abs((await time(page)) - k0) > 1e-9) fail('Space did not pause');
      await page.keyboard.press('Space');
    }

    // Back to the catalogue.
    if (s.touch) {
      await page.touchscreen.tap(s.width / 2, s.height / 2); // show again
      await page.waitForTimeout(100);
      await page.locator('.hud-back').tap();
    } else await page.locator('.hud-back').click();
    await page.waitForURL((u) => !u.search.includes('scene='));
    await page.waitForSelector('.case.is-ready', { timeout: 30_000 });
    await page.waitForTimeout(1500);
    const after = await page.evaluate(() => {
      let y = 0;
      for (let n: HTMLElement | null = document.querySelectorAll<HTMLElement>('.case')[2]; n; n = n.offsetParent as HTMLElement | null) y += n.offsetTop;
      return y - scrollY;
    });
    if (before.top === undefined || Math.abs(after - before.top) > 4) fail(`scroll not restored (case at ${before.top} → ${after})`);

    // A reload keeps the catalogue where it was.
    await page.evaluate(() => window.scrollTo(0, 600));
    await page.waitForTimeout(1500); // (any pending re-placement from the way back lands first)
    const yBefore = await page.evaluate(() => scrollY);
    await page.reload({ waitUntil: 'load' });
    await page.waitForSelector('.case.is-ready', { timeout: 30_000 });
    await page.waitForTimeout(1500);
    const yAfter = await page.evaluate(() => scrollY);
    if (Math.abs(yAfter - yBefore) > 4) fail(`reload lost the scroll position (${yBefore} → ${yAfter})`);

    // A catalogue URL with tracking parameters still counts as the catalogue on the way back.
    await page.goto(`${BASE}?utm_source=check`, { waitUntil: 'load' });
    await page.waitForSelector('.case.is-ready', { timeout: 30_000 });
    const histBefore = await page.evaluate(() => history.length);
    if (s.touch) await page.locator('.case .vitrine').first().tap();
    else await page.locator('.case .vitrine').first().click();
    await page.waitForSelector('.hud', { timeout: 30_000 });
    if (s.touch) await page.locator('.hud-back').tap();
    else await page.locator('.hud-back').click();
    await page.waitForURL(/utm_source=check/);
    if ((await page.evaluate(() => history.length)) !== histBefore + 1) fail('back from a tagged catalogue URL added a history entry');

    // Straight to a scene by link (no catalogue in history): back still lands on the catalogue.
    await page.goto(`${BASE}?scene=dragon-oven`, { waitUntil: 'load' });
    await page.waitForSelector('.hud');
    if (s.touch) await page.locator('.hud-back').tap();
    else await page.locator('.hud-back').click();
    await page.waitForURL((u) => !u.search.includes('scene='));

    // The starter is still playable by URL.
    await page.goto(`${BASE}?scene=starter`, { waitUntil: 'load' });
    await page.waitForSelector('.hud');
    if (await page.locator('.player-error').count()) fail('starter no longer plays');
    // Pinch-zoom is the page's, not Pixi's.
    if ((await page.evaluate(() => getComputedStyle(document.querySelector('canvas')!).touchAction)) !== 'manipulation') fail('canvas blocks pinch-zoom');

    } catch (err) {
      fail(`stopped: ${String(err).split('\n')[0]}`);
    }
    if (errors.length) fail(`errors ${errors.join(' | ')}`);
    console.log(`${key.padEnd(26)} ${problems.some((p) => p.startsWith(`${key}:`)) ? 'PROBLEMS' : 'ok'}`);
    await page.unrouteAll({ behavior: 'ignoreErrors' });
    await ctx.close();
  }
  await browser.close();
}

console.log(problems.length ? `\nPROBLEMS:\n  ${problems.join('\n  ')}` : '\nNo problems found.');
process.exitCode = problems.length ? 1 : 0;
