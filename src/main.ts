// The fonts' stylesheet is linked from index.html (see src/styles/fonts.css).
import { fontsReady, PICKER_FONTS } from './fonts';
import './styles/base.css';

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
  // The catalogue is all type, so it waits for its fonts rather than showing a
  // fallback that then swaps. index.html preloads them alongside the picker
  // chunk, so this is usually little or no extra wait; after 3 s, any still
  // missing are replaced by their fallbacks for this visit (src/fonts.ts).
  const picker = import('./picker/picker');
  void Promise.all([picker, fontsReady(PICKER_FONTS, 3000)]).then(([m]) => m.runPicker());
}
