import { PixelBuffer } from '../engine/buffer';
import { hex } from '../engine/color';
import { createLoop } from '../engine/loop';
import { pixelArrow, pixelIcon } from '../pixel-icon';
import { catalogueIds, loadScene } from '../scenes/registry';
import type { SceneDefinition, SceneInstance } from '../scenes/types';
import './picker.css';

/**
 * The catalogue: every registered scene shown as a specimen in a vitrine, at
 * actual pixel size, with a typewritten accession tag. Hovering (or focusing)
 * a case wakes its diorama; it freezes where you leave it. Opening a case
 * plays the scene full-screen.
 */
export async function runPicker(): Promise<void> {
  document.body.className = 'picker';
  document.title = 'Pixel Dioramas';
  document.body.style.setProperty('--dither', `url(${ditherTile()})`);

  const page = el('div', 'catalogue is-loading');
  page.innerHTML = `
    <div class="sidebar">
      <header class="masthead">
        <h1>Pixel<br /><em>Dioramas</em></h1>
        <p class="lede">
          A handful of tiny pixel-art scenes, each one playing on an endless loop.
          <span class="hint">Hover over a case to start it moving, or open it to watch full screen.</span>
        </p>
        <dl class="keys" aria-label="Keys inside a scene">
          <dt>Space</dt><dd>pause</dd>
          <dt><span class="sr-only">Left and right arrows</span>${pixelArrow('left')} ${pixelArrow('right')}</dt><dd>step a frame</dd>
          <dt>F</dt><dd>full screen</dd>
          <dt>Esc</dt><dd>return here</dd>
        </dl>
      </header>
      <aside class="colophon" aria-label="About these dioramas">
        <section class="making" aria-labelledby="making-title">
          <h2 id="making-title">How these were made</h2>
          <p>
            Each one was effectively a zero-shot prompt handled by Claude Opus 5.5.
            There are no sprite sheets or image files behind them, just TypeScript that
            Claude wrote to draw every pixel.
          </p>
        </section>
        <section class="making" aria-labelledby="eval-title">
          <h2 id="eval-title">Evaluation</h2>
          <p>
            Are they great? No. Many of them have pretty goofy-looking rigging on their
            articulated limbs, and the more naturally organic the creature, the blobbier
            the result. This was more a test of how far LLMs have come at procedural
            graphics with no outside help.
          </p>
        </section>
        <nav class="elsewhere" aria-labelledby="elsewhere-title">
          <h2 id="elsewhere-title">Elsewhere</h2>
          <ul>${LINKS.map(linkItem).join('')}</ul>
        </nav>
      </aside>
    </div>
    <main class="cases" aria-label="Scenes"></main>
  `;
  document.body.appendChild(page);
  const sidebar = page.querySelector<HTMLElement>('.sidebar')!;
  pinMasthead(sidebar);
  const cases = page.querySelector<HTMLElement>('.cases')!;

  // The colophon (how they were made, links) rides in the sidebar on wide screens
  // and follows the scenes on narrow ones. Moving it in the DOM, not just visually,
  // keeps tab and screen-reader order the same as what's on screen.
  const colophon = page.querySelector<HTMLElement>('.colophon')!;
  const wide = window.matchMedia('(min-width: 62.5em)'); // = the CSS breakpoint
  const placeColophon = () => {
    const focused = colophon.contains(document.activeElement) ? (document.activeElement as HTMLElement) : null;
    if (wide.matches) sidebar.append(colophon);
    else page.append(colophon);
    focused?.focus();
  };
  wide.addEventListener('change', placeColophon);
  placeColophon();

  // Touch screens can't hover: the case being looked at plays instead (see
  // followGaze), and the hint says so.
  const canHover = window.matchMedia('(hover: hover)').matches;
  if (!canHover) page.querySelector('.hint')!.textContent = 'Whichever case you are looking at plays as you scroll. Tap one to watch it full screen.';

  // Fetch every scene's code at once, but put each case up as soon as it and
  // the ones above it have arrived, rather than waiting for the slowest.
  const ids = catalogueIds();
  const pending = ids.map((id) => loadScene(id).catch((err: unknown) => err as Error));

  const cards: Card[] = [];
  try {
    for (const [i, p] of pending.entries()) {
      const def = await p;
      if (def instanceof Error) {
        const broken = el('div', 'case case--broken');
        broken.textContent = `${ids[i]}: ${def.message}`;
        cases.appendChild(broken);
        continue;
      }
      const c = card(def, i, !canHover);
      cases.appendChild(c.node);
      cards.push(c);
      c.showPoster(POSTERS[def.id]);
    }
  } finally {
    page.classList.remove('is-loading'); // even if a card throws, never leave the colophon hidden
  }

  restoreScroll(cards);

  // Each canvas is drawn crisp (nearest-neighbour) only where every art pixel
  // lands on a whole number of device pixels; at in-between scales nearest-
  // neighbour drops or doubles whole rows, so those are smoothed instead.
  const refit = () => {
    for (const c of cards) c.fit();
  };
  const ro = new ResizeObserver(refit);
  for (const c of cards) ro.observe(c.canvas);
  window.addEventListener('resize', refit); // also fires on zoom, which changes devicePixelRatio

  // A live scene is expensive to build (a few hundred milliseconds of main
  // thread each), so cases first show a poster rendered at build time, and the
  // scenes are built afterwards, one at a time, once the entrance has played.
  // Building them all straight away froze the page long enough that the
  // entrance never got to play. A case that's hovered before then builds on
  // the spot. Without posters (the dev server) the scenes paint their own
  // first frame, so they start building at once.
  const posters = cards.some((c) => c.hasPoster);
  if (posters) await new Promise((r) => setTimeout(r, ENTRANCE_MS));
  const watched = canHover ? null : followGaze(cards);
  const order = cards.map((_, i) => i);
  const near = watched?.() ?? 0; // build outward from the case being looked at
  order.sort((a, b) => Math.abs(a - near) - Math.abs(b - near));
  for (const i of order) {
    await idle();
    cards[i].build();
  }
}

/**
 * Coming back from a scene (the player's back button, or the browser's), land
 * where you left: the case you opened at the same height on screen. A reload
 * keeps its place too. The browser can't do either alone, because
 * the cases are built after the page loads and it gives up on a page that's
 * still too short.
 */
const RETURN_KEY = 'catalogue-return';
function restoreScroll(cards: Card[]): void {
  history.scrollRestoration = 'manual';
  // Layout position, not getBoundingClientRect: the cases' entrance animation moves them.
  const pageTop = (e: HTMLElement) => {
    let y = 0;
    for (let n: HTMLElement | null = e; n; n = n.offsetParent as HTMLElement | null) y += n.offsetTop;
    return y;
  };
  // Positions are kept relative to a case, not as a raw scroll offset, so they
  // survive the page reflowing as it loads (web fonts growing the masthead).
  const remember = (node: HTMLElement) =>
    sessionStorage.setItem(RETURN_KEY, JSON.stringify({ href: node.getAttribute('href'), top: pageTop(node) - scrollY }));
  for (const c of cards) c.node.addEventListener('click', () => remember(c.node));
  // While scrolling (debounced), remember the first case still on screen, for a
  // reload. Not on pagehide, which mobile browsers don't reliably fire.
  let saveTimer = 0;
  window.addEventListener(
    'scroll',
    () => {
      clearTimeout(saveTimer);
      saveTimer = window.setTimeout(() => {
        const first = cards.find((c) => pageTop(c.node) + c.node.offsetHeight > scrollY) ?? cards.at(-1);
        if (first) remember(first.node);
      }, 150);
    },
    { passive: true },
  );

  const nav = performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming | undefined;
  if (nav?.type !== 'back_forward' && nav?.type !== 'reload') return;
  let saved: { href: string; top: number } | null = null;
  try {
    saved = JSON.parse(sessionStorage.getItem(RETURN_KEY) ?? 'null');
  } catch {}
  const target = saved && cards.find((c) => c.node.getAttribute('href') === saved.href)?.node;
  const place = target && saved ? () => window.scrollTo(0, pageTop(target) - saved.top) : null;
  if (!place) return;
  const go = place;
  go();
  // Place it again once layout has settled (WebKit can get here before the
  // stylesheet and fonts have, and then resets the scroll), unless the reader
  // has already started scrolling.
  let moved = false;
  const mine = () => {
    moved = true;
  };
  for (const ev of ['wheel', 'touchstart', 'keydown', 'pointerdown'] as const) window.addEventListener(ev, mine, { once: true, passive: true });
  const loaded = document.readyState === 'complete' ? Promise.resolve() : new Promise((r) => window.addEventListener('load', r, { once: true }));
  void loaded
    .then(() => document.fonts.ready)
    .then(() => new Promise(requestAnimationFrame))
    .then(() => {
      if (!moved) go();
    });
}

/**
 * On a touch screen, play the one case the reader is looking at, and keep
 * playing it as they scroll. On every scroll frame each case's picture (not
 * its tag) is scored by how much of it is on screen, weighted toward a line a
 * little above the middle of the window, where eyes tend to rest on a
 * scrolling page. So at the top of the page the first case plays even though
 * it sits low, and a picture that is fully in view beats one half off the
 * edge. Near the bottom of the page the line slides down, since the last case
 * may never scroll up as far as the middle. A challenger has to win clearly
 * before it takes over, so two near-equal cases don't flicker back and forth.
 *
 * "On screen" means the visual viewport (what's actually visible when pinch-
 * zoomed, or under the iOS toolbars), not the layout viewport.
 */
const GAZE_LINE = 0.42; // fraction of the visible height, from the top
const GAZE_LINE_AT_END = 0.8; // where it has slid to by the bottom of the page
const GAZE_FALLOFF = 0.6; // how much a picture's score drops at a full window-height from the line
const GAZE_SWITCH = 1.15; // a challenger must outscore the playing case by this factor
function followGaze(cards: Card[]): () => number {
  const vitrines = cards.map((c) => c.node.querySelector<HTMLElement>('.vitrine')!);
  const vv = window.visualViewport;
  let current = -1;
  let queued = 0;

  const pick = () => {
    queued = 0;
    // The visible band, in the same coordinates as getBoundingClientRect.
    const y0 = vv?.offsetTop ?? 0;
    const vh = vv?.height ?? window.innerHeight;
    const x0 = vv?.offsetLeft ?? 0;
    const x1 = x0 + (vv?.width ?? window.innerWidth);
    const doc = document.documentElement;
    const left = doc.scrollHeight - (window.scrollY + y0 + vh); // page still below the visible band
    const end = 1 - Math.min(1, Math.max(0, left / (vh * 0.5)));
    const line = y0 + vh * (GAZE_LINE + (GAZE_LINE_AT_END - GAZE_LINE) * end);

    const scores = vitrines.map((v) => {
      const r = v.getBoundingClientRect();
      const top = Math.max(r.top, y0);
      const bottom = Math.min(r.bottom, y0 + vh);
      if (bottom <= top || r.right <= x0 || r.left >= x1) return 0;
      const off = Math.abs((top + bottom) / 2 - line) / vh;
      return (bottom - top) * (1 - GAZE_FALLOFF * Math.min(1, off));
    });
    let best = -1;
    scores.forEach((s, i) => {
      if (s > 0 && (best < 0 || s > scores[best])) best = i;
    });
    if (current >= 0 && best >= 0 && scores[best] < scores[current] * GAZE_SWITCH) best = current;
    if (best === current) return;
    if (current >= 0) cards[current].setActive(false);
    current = best;
    if (current >= 0) cards[current].setActive(true);
  };

  const queue = () => {
    if (!queued) queued = requestAnimationFrame(pick);
  };
  window.addEventListener('scroll', queue, { passive: true });
  window.addEventListener('resize', queue);
  vv?.addEventListener('scroll', queue); // pinch-zoom panning moves only the visual viewport
  vv?.addEventListener('resize', queue);
  new ResizeObserver(queue).observe(document.documentElement); // fonts and images reflowing the page
  pick();
  return () => current;
}

/** The first case's entrance (its delay plus the rise in picker.css). */
const ENTRANCE_MS = 1100;

/** Wait for a quiet moment (Safari has no requestIdleCallback). */
function idle(): Promise<void> {
  return new Promise((r) => {
    if ('requestIdleCallback' in window) requestIdleCallback(() => r(), { timeout: 600 });
    else setTimeout(r, 120);
  });
}

/**
 * Poster frames rendered at build time (scripts/posters.build.ts writes them
 * into ./posters before `vite build`), keyed by scene id. The dev server skips
 * them, since they'd be stale the moment a scene changed; there each scene is
 * built straight away to paint its own first frame.
 */
const POSTERS: Record<string, string | undefined> = import.meta.env.PROD
  ? Object.fromEntries(
      Object.entries(import.meta.glob<string>('./posters/*.png', { eager: true, query: '?url', import: 'default' })).map(([path, url]) => [
        path.slice('./posters/'.length, -'.png'.length),
        url,
      ]),
    )
  : {};

/**
 * Keep the sidebar sticky without ever hiding its bottom: if it is taller than
 * the window, pin it by its bottom edge (a negative top) so the page scrolls it
 * fully into view first. (On narrow screens the sidebar is display: contents
 * and this has no effect.)
 */
function pinMasthead(mast: HTMLElement): void {
  const fit = () => {
    const gap = Math.min(80, Math.max(24, window.innerWidth * 0.04));
    mast.style.top = `${Math.min(gap, window.innerHeight - mast.offsetHeight - 32)}px`;
  };
  new ResizeObserver(fit).observe(mast);
  window.addEventListener('resize', fit);
  fit();
}

type Card = {
  node: HTMLElement;
  canvas: HTMLCanvasElement;
  hasPoster: boolean;
  /** Show a pre-rendered poster until the scene is built. */
  showPoster: (url: string | undefined) => void;
  /** Build the live scene if it isn't yet. False if it failed. */
  build: () => boolean;
  fit: () => void;
  setActive: (on: boolean) => void;
};

/**
 * One case. With `gaze` (touch screens) only setActive wakes it, so exactly one
 * plays; otherwise hover and keyboard focus do.
 */
function card(def: SceneDefinition, index: number, gaze: boolean): Card {
  const [title, subtitle] = def.title.split(/\s+[—–-]\s+/, 2);
  const loop = createLoop(def.loopSeconds);

  const a = el('a', 'case') as HTMLAnchorElement;
  a.href = `?scene=${encodeURIComponent(def.id)}`;
  a.style.setProperty('--i', String(index));
  a.style.setProperty('--w', `${def.width}px`);
  a.style.setProperty('--h', `${def.height}px`);
  a.setAttribute('aria-label', `Open ${title}${subtitle ? `, ${subtitle}` : ''}`);
  a.innerHTML = `
    <div class="vitrine">
      <canvas width="${def.width}" height="${def.height}" aria-hidden="true"></canvas>
      <span class="glass" aria-hidden="true"></span>
      <span class="loopbar" aria-hidden="true"><span></span></span>
    </div>
    <div class="tag">
      <span class="hole" aria-hidden="true"></span>
      <div class="tag-in">
      <div class="tag-head">
        <span class="no">No. ${String(index + 1).padStart(3, '0')}</span>
        <h2>${escapeHtml(title)}</h2>
        ${def.description ? `<p class="desc">${escapeHtml(def.description)}</p>` : ''}
      </div>
      <div class="tag-body">
        <dl>
          <div><dt>Stats</dt><dd>${def.width} × ${def.height} px · ${def.loopSeconds} s</dd></div>
        </dl>
        ${def.notes ? notesHtml(def.notes) : ''}
      </div>
      <span class="open">Open the case ${pixelArrow('right')}</span>
      </div>
    </div>
  `;

  const canvas = a.querySelector('canvas')!;
  const bar = a.querySelector<HTMLElement>('.loopbar > span')!;
  const ctx = canvas.getContext('2d')!;
  const image = ctx.createImageData(def.width, def.height);
  const fb = new PixelBuffer(def.width, def.height, new Uint32Array(image.data.buffer));
  let scene: SceneInstance | null = null;
  let t = def.posterTime ?? def.loopSeconds / 2;
  let raf = 0;
  let last = 0;
  let active = false; // held awake by being the case looked at on a touch device
  let hovered = false; // held awake by a mouse or pen over it
  let broken = false;
  let hasPoster = false;

  const paint = () => {
    if (!scene) return;
    scene.render(t, fb);
    ctx.putImageData(image, 0, 0);
    bar.style.transform = `scaleX(${t / def.loopSeconds})`;
  };
  const tick = (now: number) => {
    t = loop.wrap(t + Math.min(0.1, (now - last) / 1000));
    last = now;
    paint();
    raf = requestAnimationFrame(tick);
  };
  const start = () => {
    if (raf || !build()) return;
    a.classList.add('is-awake');
    last = performance.now();
    raf = requestAnimationFrame(tick);
  };
  const stop = () => {
    a.classList.remove('is-awake');
    cancelAnimationFrame(raf);
    raf = 0;
  };
  // Stay awake while anything still holds the card: hover, keyboard focus, or the reader's gaze (touch).
  const sleep = () => {
    if (!active && !hovered && !(!gaze && a.matches(':focus'))) stop();
  };
  // On touch screens the gaze picker (setActive) alone decides, so a case left
  // focused by a tap (and come back to) can't play alongside the watched one.
  if (!gaze) {
    a.addEventListener('pointerenter', (e) => {
      if (e.pointerType === 'touch') return; // a touch on a hover screen is a tap, not a hover
      hovered = true;
      start();
    });
    a.addEventListener('pointerleave', (e) => {
      if (e.pointerType === 'touch') return;
      hovered = false;
      sleep();
    });
    a.addEventListener('focus', start);
    a.addEventListener('blur', sleep);
  }
  const setActive = (on: boolean) => {
    active = on;
    if (on) start();
    else sleep();
  };

  const fit = () => {
    const css = canvas.getBoundingClientRect().width / def.width;
    if (!css) return;
    const dev = css * window.devicePixelRatio;
    const whole = dev >= 1 && Math.abs(dev - Math.round(dev)) < 0.02;
    // From 3 device pixels per art pixel up, nearest-neighbour's uneven rows are too small to see.
    canvas.classList.toggle('is-smooth', !(whole || dev >= 3));
  };

  const build = (): boolean => {
    if (scene) return true;
    if (broken) return false;
    try {
      scene = def.create();
      paint();
      a.classList.add('is-ready');
      return true;
    } catch (err) {
      broken = true;
      a.classList.add('case--broken');
      console.error(`Scene "${def.id}" failed to build`, err);
      return false;
    }
  };

  const showPoster = (url: string | undefined) => {
    if (!url) return; // the build loop paints it instead
    hasPoster = true;
    const img = new Image();
    img.fetchPriority = index === 0 ? 'high' : 'low'; // the first is what's on screen
    img.src = url;
    img
      .decode()
      .then(() => {
        if (scene) return; // already live
        ctx.drawImage(img, 0, 0);
        bar.style.transform = `scaleX(${t / def.loopSeconds})`;
        a.classList.add('is-ready');
      })
      .catch(() => build());
  };

  return {
    node: a,
    canvas,
    get hasPoster() {
      return hasPoster;
    },
    showPoster,
    build,
    fit,
    setActive,
  };
}

/**
 * Notes read "Seed: …. Reference(s): <repo path>". Both stay in the scene
 * definition for the record but are left off the tag; anything else shows.
 */
function notesHtml(notes: string): string {
  const rest = notes
    .replace(/^Seed:.*?\.(?=\s+References?:|\s*$)/, '')
    .replace(/\s*References?:.*$/, '')
    .trim();
  return rest ? `<p class="notes">${escapeHtml(rest)}</p>` : '';
}

/**
 * Pixel-art glyphs for the links, drawn on the same grid as the dioramas.
 * X ink · p page · - faded ink · o wing blue · r ribbon crimson · . clear
 */
const ICONS = {
  // The source: GitHub's cat, cut from an ink disc.
  github: [
    '.....XXXXX.....',
    '...XXXXXXXXX...',
    '..XXXXXXXXXXX..',
    '.XXXpXXXXXpXXX.',
    '.XXXpppppppXXX.',
    'XXXpppppppppXXX',
    'XXXpppppppppXXX',
    'XXXpppppppppXXX',
    'XXXXpppppppXXXX',
    'XXXXXpppppXXXXX',
    '.XXpXXpppXXXXX.',
    '.XXXpppppXXXXX.',
    '..XXXXpppXXXX..',
    '...XXXpppXXX...',
    '.....XpppX.....',
  ],
  // The blog: an open field notebook with a crimson ribbon.
  blog: [
    '...............',
    '...............',
    '.XXXX.....XXXX.',
    'XppppXX.XXppppX',
    'XppppppXppppppX',
    'Xp----pXp----pX',
    'XppppppXppppppX',
    'Xp---ppXp---ppX',
    'XppppppXppppppX',
    'Xp----pXp----pX',
    'XppppppXppppppX',
    'XXXXXppXppXXXXX',
    '.....XXrXX.....',
    '.......r.......',
    '......r.r......',
  ],
  // Bluesky: a butterfly, pinned like a specimen.
  bluesky: [
    '.....X...X.....',
    '......X.X......',
    '.XXX...X...XXX.',
    'XoooX..X..XoooX',
    'XooooX.X.XooooX',
    'XoooooXXXoooooX',
    '.XoooooXoooooX.',
    '..XXXXXXXXXXX..',
    '..XoooXXXoooX..',
    '.XooooXXXooooX.',
    '.XoooX.X.XoooX.',
    '..XXX..X..XXX..',
    '...............',
    '...............',
    '...............',
  ],
} satisfies Record<string, string[]>;

const LINKS: Array<{ href: string; name: string; icon: keyof typeof ICONS }> = [
  { href: 'https://github.com/scpedicini/pixorama', name: 'Source code', icon: 'github' },
  { href: 'https://mordenstar.com/blog', name: 'Mordenstar blog', icon: 'blog' },
  { href: 'https://bsky.app/profile/wunderbaba.bsky.social', name: 'Bluesky', icon: 'bluesky' },
];

function linkItem(link: (typeof LINKS)[number]): string {
  return `
    <li><a href="${link.href}" target="_blank" rel="noopener">
      ${pixelIcon(ICONS[link.icon])}
      <span class="name">${escapeHtml(link.name)}</span>
    </a></li>`;
}

/** A 4×4 ordered-dither tile in two close parchment tones: the same stipple the dioramas use. */
function ditherTile(): string {
  const B = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
  const size = 8;
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const ctx = c.getContext('2d')!;
  const img = ctx.createImageData(size, size);
  const px = new Uint32Array(img.data.buffer);
  const a = hex('#e9e1cc');
  const b = hex('#e1d7bd');
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) px[y * size + x] = B[((y & 3) << 2) | (x & 3)] < 3 ? b : a;
  ctx.putImageData(img, 0, 0);
  return c.toDataURL();
}

function el(tag: string, cls: string): HTMLElement {
  const e = document.createElement(tag);
  e.className = cls;
  return e;
}

function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]!);
}
