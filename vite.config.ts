import { realpathSync } from 'node:fs';
import { basename, join, relative, sep } from 'node:path';
import type { Plugin } from 'vite';
import { defineConfig } from 'vitest/config';

/**
 * The woff2 files each view draws its text in. Keep in step with FACES in
 * src/fonts.ts and the @font-face rules in src/styles/fonts.css.
 */
const FONT_FILES = {
  fell: '@fontsource/im-fell-english/files/im-fell-english-latin-400-normal.woff2',
  fellItalic: '@fontsource/im-fell-english/files/im-fell-english-latin-400-italic.woff2',
  fellSC: '@fontsource/im-fell-english-sc/files/im-fell-english-sc-latin-400-normal.woff2',
  mono: '@fontsource/cutive-mono/files/cutive-mono-latin-400-normal.woff2',
};
const VIEW_FONTS: Record<string, (keyof typeof FONT_FILES)[]> = {
  picker: ['fell', 'fellItalic', 'fellSC', 'mono'],
  player: ['fellSC', 'mono'],
};

/**
 * Preloads the current view's fonts from the top of index.html, so they
 * download alongside the scripts instead of after them, and are usually in
 * hand by the time the view has text to draw. Both views share index.html, so
 * an inline script picks the list by data-view (set by the script above it);
 * it sits before the font stylesheet's <link>, which an inline script would
 * otherwise have to wait for. The URLs are exactly the ones the stylesheet asks
 * for (hashed in a build, /node_modules/.pnpm/… in dev), or the browser would
 * fetch each font twice; likewise `crossorigin`, which font requests always use.
 */
function fontPreloads(): Plugin {
  let root = '';
  return {
    name: 'font-preloads',
    configResolved(config) {
      root = config.root;
    },
    transformIndexHtml: {
      order: 'post',
      handler(html, ctx) {
        const url = (spec: string): string => {
          if (!ctx.bundle) return '/' + relative(root, realpathSync(join(root, 'node_modules', spec))).split(sep).join('/');
          const stem = basename(spec, '.woff2');
          const asset = Object.values(ctx.bundle).find((f) => new RegExp(`^assets/${stem}-[\\w-]+\\.woff2$`).test(f.fileName));
          if (!asset) throw new Error(`font-preloads: ${spec} is not in the build (is it still used in fonts.css?)`);
          return '/' + asset.fileName;
        };
        const lists = Object.fromEntries(Object.entries(VIEW_FONTS).map(([view, keys]) => [view, keys.map((k) => url(FONT_FILES[k]))]));
        const script = `<script>
      (function (fonts) {
        for (const href of fonts[document.documentElement.dataset.view] || []) {
          const link = document.createElement('link');
          Object.assign(link, { rel: 'preload', as: 'font', type: 'font/woff2', crossOrigin: 'anonymous', href });
          document.head.appendChild(link);
        }
      })(${JSON.stringify(lists)});
    </script>`;
        if (!html.includes('<!--font-preloads-->')) throw new Error('font-preloads: index.html has no <!--font-preloads--> marker');
        return html.replace('<!--font-preloads-->', script);
      },
    },
  };
}

export default defineConfig({
  plugins: [fontPreloads()],
  // A fixed, out-of-the-way port (5173 is shared with too many other projects).
  server: { port: 6132, strictPort: true },
  preview: { port: 6132, strictPort: true },
  test: {
    environment: 'node',
    include: ['tests/**/*.test.ts', 'src/**/*.test.ts'],
    testTimeout: 60_000,
  },
});
