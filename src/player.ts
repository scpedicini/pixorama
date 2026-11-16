import { Application, Sprite, Texture, TextureSource } from 'pixi.js';
import { PixelBuffer } from './engine/buffer';
import { createLoop } from './engine/loop';
import { pixelArrow } from './pixel-icon';
import { fontsReady, PLAYER_FONTS } from './fonts';
import { createControls } from './player-controls';
import { DEFAULT_SCENE_ID, loadScene, sceneIds } from './scenes/registry';
import type { SceneDefinition } from './scenes/types';

/**
 * The full-screen player. A scene rasterises itself in software into a framebuffer at
 * its native resolution (deterministic, testable, pixel-exact), and PixiJS
 * puts it on screen at the largest whole-number scale that fits (640×360 and
 * 480×270 both land exactly on 1080p) with nearest-neighbour sampling, so
 * every art pixel stays a crisp square. Where the best whole-number scale
 * would fill under 75% of the window (phones, small windows), the frame is
 * scaled to fit instead.
 *
 * URL:  ?scene=<id>  the scene to play
 *       ?t=12.5      freeze at a loop time
 * Keys: Space pause · ←/→ step 1/30 s (pauses) · F fullscreen · Esc back to the picker
 * The same actions are on screen (see player-controls.ts), for touch screens.
 */
export async function runPlayer(params: URLSearchParams): Promise<void> {
  document.body.className = 'player';
  const id = params.get('scene') ?? DEFAULT_SCENE_ID;
  // The controls wait for their fonts (already preloaded by index.html), so they
  // appear in their own type; the scene itself doesn't wait.
  const fonts = fontsReady(PLAYER_FONTS, 3000);
  let def: SceneDefinition;
  try {
    def = await loadScene(id);
  } catch (err) {
    await fonts; // its text, like the controls', goes up in its own type
    showError(err instanceof Error ? err.message : String(err));
    return;
  }
  document.title = def.title;
  const { width: W, height: H } = def;
  const loop = createLoop(def.loopSeconds);

  TextureSource.defaultOptions.scaleMode = 'nearest';
  const app = new Application();
  await app.init({
    resizeTo: window,
    background: '#161a17',
    antialias: false,
    resolution: window.devicePixelRatio || 1,
    autoDensity: true,
  });
  document.body.appendChild(app.canvas);
  // Pixi's event system claims every touch (touch-action: none) for its own
  // interaction, which this canvas doesn't use; give pinch-zoom back to the
  // page so a phone can zoom in on the pixels. (Double-tap zoom stays off.)
  app.renderer.events.autoPreventDefault = false;
  app.canvas.style.touchAction = 'manipulation';

  const art = document.createElement('canvas');
  art.width = W;
  art.height = H;
  const ctx = art.getContext('2d')!;
  const image = ctx.createImageData(W, H);
  const fb = new PixelBuffer(W, H, new Uint32Array(image.data.buffer));

  const scene = def.create();
  const texture = Texture.from(art);
  texture.source.scaleMode = 'nearest';
  const sprite = new Sprite(texture);
  app.stage.addChild(sprite);

  const layout = () => {
    const dpr = app.renderer.resolution;
    const devW = app.screen.width * dpr;
    const devH = app.screen.height * dpr;
    // Whole-number scale in *device* pixels keeps every art pixel identical in size.
    // When that would leave the art much smaller than the screen (a 393px phone at
    // 3× DPR only fits 1 device pixel per art pixel: a 213px-wide picture), fit the
    // screen instead. On those dense screens the uneven rows are a fraction of a
    // CSS pixel; below 1× the frame is smoothed rather than having rows dropped.
    const fitScale = Math.min(devW / W, devH / H);
    const whole = Math.floor(fitScale);
    const s = whole >= 1 && whole / fitScale >= 0.75 ? whole : fitScale;
    const mode = s < 1 ? 'linear' : 'nearest';
    if (texture.source.scaleMode !== mode) {
      texture.source.scaleMode = mode;
      texture.source.style.update(); // the setter alone doesn't reach the GPU sampler
    }
    sprite.scale.set(s / dpr);
    sprite.position.set(Math.floor((devW - W * s) / 2) / dpr, Math.floor((devH - H * s) / 2) / dpr);
  };
  layout();
  app.renderer.on('resize', layout);
  // Browser zoom, or dragging the window to another monitor, changes devicePixelRatio;
  // the renderer's resolution is fixed at init, so re-apply it (which re-runs layout).
  const watchDpr = () => {
    const mq = window.matchMedia(`(resolution: ${window.devicePixelRatio}dppx)`);
    mq.addEventListener(
      'change',
      () => {
        app.renderer.resize(window.innerWidth, window.innerHeight, window.devicePixelRatio || 1);
        watchDpr();
      },
      { once: true },
    );
  };
  watchDpr();

  const frozen = Number(params.get('t'));
  let paused = params.has('t') && Number.isFinite(frozen);
  let t = paused ? loop.wrap(frozen) : 0;
  let last = performance.now();

  const draw = () => {
    scene.render(t, fb);
    ctx.putImageData(image, 0, 0);
    texture.source.update();
  };

  app.ticker.add(() => {
    const now = performance.now();
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    if (!paused) t = loop.wrap(t + dt);
    draw();
  });

  const step = (dir: 1 | -1) => {
    paused = true; // a frame step only means something with the clock stopped
    t = loop.wrap(t + dir / 30);
  };
  const toggleFullscreen = () =>
    void (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen()).catch(() => {});
  const title = def.title.split(/\s+[—–-]\s+/, 2)[0];
  await fonts;
  const controls = createControls(title, {
    isPaused: () => paused,
    togglePause: () => {
      paused = !paused;
    },
    step,
    toggleFullscreen,
    back: backToCatalogue,
  });

  window.addEventListener('keydown', (e) => {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    // A focused on-screen button handles its own Space/Enter.
    if ((e.code === 'Space' || e.code === 'Enter') && (e.target as Element).closest?.('button, a')) return;
    // A held key autorepeats; only the frame steps should. (Still swallow it so Space can't scroll.)
    if (e.repeat && e.code !== 'ArrowRight' && e.code !== 'ArrowLeft') {
      if (e.code === 'Space') e.preventDefault();
      return;
    }
    if (e.code === 'Space') paused = !paused;
    else if (e.code === 'ArrowRight') step(1);
    else if (e.code === 'ArrowLeft') step(-1);
    else if (e.code === 'KeyF' && document.fullscreenEnabled) toggleFullscreen();
    else if (e.code === 'Escape' && !document.fullscreenElement) backToCatalogue();
    else return;
    e.preventDefault();
    controls.sync();
  });

  // Hooks for automated screenshots / inspection.
  Object.assign(window, {
    diorama: {
      scene: def.id,
      scenes: sceneIds(),
      loopSeconds: loop.seconds,
      setTime: (v: number) => {
        if (!Number.isFinite(v)) return;
        paused = true;
        t = loop.wrap(v);
        draw();
        controls.sync(false);
      },
      play: () => {
        paused = false;
        controls.sync(false);
      },
      get time() {
        return t;
      },
    },
  });
}

/**
 * Back to the catalogue. If we came from it, go back in history instead of
 * loading it afresh, so the browser restores the scroll position.
 */
function backToCatalogue(): void {
  const ref = document.referrer ? new URL(document.referrer) : null;
  // The same test as the router in main.ts: no scene and no t means the catalogue.
  const fromCatalogue =
    ref && ref.origin === location.origin && ref.pathname === location.pathname && !ref.searchParams.has('scene') && !ref.searchParams.has('t');
  if (fromCatalogue && history.length > 1) history.back();
  else location.href = location.pathname;
}

function showError(message: string): void {
  const el = document.createElement('div');
  el.className = 'player-error';
  const msg = document.createElement('pre');
  msg.textContent = message;
  const back = document.createElement('a');
  back.href = location.pathname;
  back.innerHTML = `${pixelArrow('left')} back to the catalogue`;
  el.append(msg, back);
  document.body.appendChild(el);
  console.error(message);
}

