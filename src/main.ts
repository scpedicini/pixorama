// Self-hosted web fonts, plus metric-matched fallbacks so the swap doesn't
// reflow the page. (Preloading them was tried and made first paint later: they
// took bandwidth from the picker chunk.)
import '@fontsource/im-fell-english/400.css';
import '@fontsource/im-fell-english/400-italic.css';
import '@fontsource/im-fell-english-sc/400.css';
import '@fontsource/cutive-mono/400.css';
import './styles/fonts.css';
import './styles/base.css';

/**
 * Firefox doesn't load a local() fallback face by itself while the web font
 * ahead of it in the stack is still downloading (Mozilla bug 1887575); it skips
 * to the plain system font instead, which defeats the size matching. So load
 * them up front. They're local, so this takes milliseconds; the ones a device
 * doesn't have just fail. The faces only exist once the entry stylesheet has
 * loaded (WebKit can run this module before it has), so wait for that first;
 * the picker needs it anyway, and a stylesheet always fires load or error.
 * The font loads themselves get at most `maxMs`, so first paint never hangs on
 * the font system.
 */
function loadFallbackFonts(maxMs: number): Promise<unknown> {
  const sheets = [...document.querySelectorAll<HTMLLinkElement>('link[rel="stylesheet"]')]
    .filter((link) => !link.sheet)
    .map((link) => new Promise((done) => {
      link.addEventListener('load', done, { once: true });
      link.addEventListener('error', done, { once: true });
    }));
  return Promise.all(sheets).then(() =>
    Promise.race([
      Promise.allSettled([...document.fonts].filter((f) => f.family.endsWith('Fallback')).map((f) => f.load())),
      new Promise((done) => setTimeout(done, maxMs)),
    ]),
  );
}

/**
 * Router: the root URL shows the scene picker; `?scene=<id>` (or a bare
 * `?t=…`, for old links) plays a scene full-screen. Each half is loaded on
 * demand so the picker doesn't pull in PixiJS and the player doesn't pull in
 * the catalogue.
 */
const params = new URLSearchParams(location.search);

// A deploy swaps the whole release, so a page loaded just before one can ask for
// a lazy chunk (picker, player, a scene) that is no longer on the server. When a
// chunk fails, reload, but only if a different release is now live (the served
// page names a different entry bundle than ours). A chunk also "fails" when the
// browser cancels it because the visitor is navigating away (Firefox does this);
// then the check's own fetch is cancelled too and nothing happens. The error
// still surfaces as usual meanwhile, and a 10 s guard prevents reload loops.
const ourEntry = document.querySelector<HTMLScriptElement>('script[type="module"][src]')?.src;
window.addEventListener('vite:preloadError', () => {
  if (!ourEntry) return;
  void fetch(location.pathname, { cache: 'no-store' })
    .then((r) => r.text())
    .then((html) => {
      if (html.includes(new URL(ourEntry).pathname)) return; // same release: a real error, not a deploy
      const key = 'reloaded-for-new-release';
      if (Date.now() - Number(sessionStorage.getItem(key) ?? 0) < 10_000) return;
      sessionStorage.setItem(key, String(Date.now()));
      location.reload();
    })
    .catch(() => {}); // navigating away, offline, or no sessionStorage: leave the page as it is
});

if (params.has('scene') || params.has('t')) void import('./player').then((m) => m.runPlayer(params));
else {
  const picker = import('./picker/picker'); // start the download before the font work
  void Promise.all([picker, loadFallbackFonts(200)]).then(([m]) => m.runPicker());
}
