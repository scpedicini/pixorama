/**
 * Holding text back until it can be drawn in its own type (see the notes at the
 * top of src/styles/fonts.css). vite.config.ts preloads the same faces.
 */

/** Each family's faces (as FontFaceSet.load() wants them) and its local fallback families. */
const FAMILIES = {
  fell: {
    faces: ['16px "IM Fell English"', 'italic 16px "IM Fell English"'],
    fallbacks: ['IM Fell English Fallback', 'IM Fell English Noto Fallback'],
  },
  fellSC: { faces: ['16px "IM Fell English SC"'], fallbacks: ['IM Fell English SC Fallback', 'IM Fell English SC Noto Fallback'] },
  mono: { faces: ['16px "Cutive Mono"'], fallbacks: ['Cutive Mono Fallback'] },
} as const;
type Family = keyof typeof FAMILIES;
/** Class names on <html> that switch a family's stack in src/styles/fonts.css. */
const CLASS: Record<Family, string> = { fell: 'fell', fellSC: 'fell-sc', mono: 'mono' };

export const PICKER_FONTS: Family[] = ['fell', 'fellSC', 'mono'];
export const PLAYER_FONTS: Family[] = ['fellSC', 'mono'];

/**
 * Resolves when the families' web fonts have loaded, or after `maxMs`; never
 * rejects. Any family not loaded by then is committed to its local fallback
 * for the rest of this page view (font-fallback-*), so the web font has
 * nothing to replace when it does arrive. Starts the downloads if index.html's
 * preloads haven't. Only the Latin subsets are asked for (the sample text is a
 * plain letter), which covers every title and label on the site.
 */
export async function fontsReady(families: readonly Family[], maxMs: number): Promise<void> {
  const ready = new Set<Family>();
  let styled = false;
  // load() before the @font-face rules exist matches nothing and resolves at
  // once, so wait for the stylesheet. Success is judged from what load()
  // returns, not document.fonts.check(), which is also true for a family that
  // hasn't been declared (a stylesheet slower than the deadline) and, in
  // WebKit, for a face it has given up on.
  const loads = stylesheetsReady().then(() => {
    styled = true;
    return Promise.allSettled(
      families.map(async (family) => {
        const groups = await Promise.all(FAMILIES[family].faces.map((face) => document.fonts.load(face, 'A')));
        if (groups.every((faces) => faces.length > 0 && faces.every((f) => f.status === 'loaded'))) ready.add(family);
      }),
    );
  });
  await Promise.race([loads, wait(maxMs)]);
  const late = families.filter((f) => !ready.has(f));
  if (!late.length) return;
  document.documentElement.classList.add(...late.map((f) => `font-fallback-${CLASS[f]}`));
  // No stylesheet yet means no fallback faces either, and they'd swap in when it
  // came: go straight to the plain system font.
  if (!styled) return void document.documentElement.classList.add(...late.map((f) => `font-system-${CLASS[f]}`));

  // The fallbacks are local() faces, which also load asynchronously: Firefox
  // would draw a plain system font first and then swap to the size-matched one
  // (bug 1887575), so load them before any text goes up. They take
  // milliseconds; a family whose fallbacks somehow haven't settled in 300 ms
  // gets the plain system font instead, which needs no loading at all.
  const faces = (f: Family) => [...document.fonts].filter((ff) => (FAMILIES[f].fallbacks as readonly string[]).includes(unquote(ff.family)));
  await Promise.race([Promise.allSettled(late.flatMap(faces).map((ff) => ff.load())), wait(300)]);
  const unsettled = late.filter((f) => faces(f).some((ff) => ff.status === 'loading' || ff.status === 'unloaded'));
  document.documentElement.classList.add(...unsettled.map((f) => `font-system-${CLASS[f]}`));
}

const wait = (ms: number) => new Promise((done) => setTimeout(done, ms));
const unquote = (family: string) => family.replace(/^["']|["']$/g, '');

/**
 * Resolves when every stylesheet linked so far has loaded or failed. A module
 * script can run before the page's stylesheets have arrived (WebKit does), and
 * a stylesheet always fires load or error.
 */
function stylesheetsReady(): Promise<unknown> {
  const pending = [...document.querySelectorAll<HTMLLinkElement>('link[rel="stylesheet"]')]
    .filter((link) => !link.sheet)
    .map((link) => new Promise((done) => {
      link.addEventListener('load', done, { once: true });
      link.addEventListener('error', done, { once: true });
    }));
  return Promise.all(pending);
}
