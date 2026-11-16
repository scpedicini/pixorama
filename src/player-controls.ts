import { isTouchFirst } from './input';
import { pixelIcon } from './pixel-icon';

/**
 * The player's on-screen controls: a way back to the catalogue, and pause /
 * step / full screen for anyone without a keyboard. They show on arrival,
 * fade after a few idle seconds, and come back on a tap (touch), on mouse
 * movement, or on keyboard focus; a tap on the scene also hides them. They
 * stay up while pointed at or keyboard-focused. The keyboard shortcuts work
 * either way.
 */
export type Controls = {
  /** Reflect the play state (after Space, say) and, unless `show` is false, show the controls briefly. */
  sync: (show?: boolean) => void;
  /** Show the controls, and let them fade again after the idle delay. */
  poke: () => void;
};

type Actions = {
  isPaused: () => boolean;
  togglePause: () => void;
  step: (dir: 1 | -1) => void;
  toggleFullscreen: () => void;
  back: () => void;
};

const IDLE_MS = 2800;

// 9×9 glyphs on the same pixel grid as the scenes, drawn in currentColor.
const G = {
  back: ['.........', '...X.....', '..XX.....', '.XXXXXXXX', 'XXXXXXXXX', '.XXXXXXXX', '..XX.....', '...X.....', '.........'],
  play: ['.X.......', '.XXX.....', '.XXXXX...', '.XXXXXXX.', '.XXXXXXXX', '.XXXXXXX.', '.XXXXX...', '.XXX.....', '.X.......'],
  pause: ['XXX...XXX', 'XXX...XXX', 'XXX...XXX', 'XXX...XXX', 'XXX...XXX', 'XXX...XXX', 'XXX...XXX', 'XXX...XXX', 'XXX...XXX'],
  prev: ['XX......X', 'XX.....XX', 'XX....XXX', 'XX...XXXX', 'XX..XXXXX', 'XX...XXXX', 'XX....XXX', 'XX.....XX', 'XX......X'],
  next: ['X......XX', 'XX.....XX', 'XXX....XX', 'XXXX...XX', 'XXXXX..XX', 'XXXX...XX', 'XXX....XX', 'XX.....XX', 'X......XX'],
  full: ['XXX...XXX', 'X.......X', 'X.......X', '.........', '.........', '.........', 'X.......X', 'X.......X', 'XXX...XXX'],
  exit: ['..X...X..', '..X...X..', 'XXX...XXX', '.........', '.........', '.........', 'XXX...XXX', '..X...X..', '..X...X..'],
};

export function canFullscreen(): boolean {
  // False on iPhone, where Safari only lets <video> go full screen.
  return Boolean(document.fullscreenEnabled);
}

export function createControls(title: string, actions: Actions): Controls {
  const touch = isTouchFirst();
  const hud = document.createElement('div');
  hud.className = 'hud';
  // On a keyboard device the buttons say their key; on a phone that's noise.
  const key = (k: string) => (touch ? '' : ` (${k})`);
  hud.innerHTML = `
    <div class="hud-top">
      <a class="hud-btn hud-back" href="${location.pathname}" aria-keyshortcuts="Escape" title="Back to the catalogue${key('Esc')}">
        ${pixelIcon(G.back)}<span>Catalogue</span>
      </a>
      <h1 class="hud-title">${escapeHtml(title)}</h1>
    </div>
    <div class="hud-bar" role="toolbar" aria-label="Playback">
      <button type="button" class="hud-btn" data-act="prev" aria-label="Step back a frame" aria-keyshortcuts="ArrowLeft" title="Step back a frame${key('←')}">${pixelIcon(G.prev)}</button>
      <button type="button" class="hud-btn hud-play" data-act="play" aria-keyshortcuts="Space"></button>
      <button type="button" class="hud-btn" data-act="next" aria-label="Step forward a frame" aria-keyshortcuts="ArrowRight" title="Step forward a frame${key('→')}">${pixelIcon(G.next)}</button>
      ${canFullscreen() ? `<button type="button" class="hud-btn" data-act="full" aria-keyshortcuts="F"></button>` : ''}
    </div>
  `;
  document.body.appendChild(hud);

  const playBtn = hud.querySelector<HTMLButtonElement>('[data-act="play"]')!;
  const fullBtn = hud.querySelector<HTMLButtonElement>('[data-act="full"]');

  let timer = 0;
  let hovering = false;
  const shown = () => hud.classList.contains('is-shown');
  const hide = () => {
    // Never fade out from under the pointer or keyboard focus.
    if (hovering || hud.querySelector(':focus-visible')) return;
    hud.classList.remove('is-shown');
    document.body.classList.add('is-idle');
  };
  const poke = () => {
    hud.classList.add('is-shown');
    document.body.classList.remove('is-idle');
    clearTimeout(timer);
    timer = window.setTimeout(hide, IDLE_MS);
  };
  const sync = (show = true) => {
    const paused = actions.isPaused();
    playBtn.innerHTML = pixelIcon(paused ? G.play : G.pause);
    playBtn.setAttribute('aria-label', paused ? 'Play' : 'Pause');
    playBtn.title = `${paused ? 'Play' : 'Pause'}${key('Space')}`;
    if (fullBtn) {
      const on = Boolean(document.fullscreenElement);
      fullBtn.innerHTML = pixelIcon(on ? G.exit : G.full);
      fullBtn.setAttribute('aria-label', on ? 'Exit full screen' : 'Full screen');
      fullBtn.title = `${on ? 'Exit full screen' : 'Full screen'}${key('F')}`;
    }
    if (show) poke();
  };

  hud.querySelector('.hud-back')!.addEventListener('click', (e) => {
    e.preventDefault();
    actions.back();
  });
  playBtn.addEventListener('click', () => {
    actions.togglePause();
    sync();
  });
  fullBtn?.addEventListener('click', () => actions.toggleFullscreen());
  document.addEventListener('fullscreenchange', () => sync());

  // Step buttons repeat while held, to scrub through the loop a frame at a time.
  for (const btn of hud.querySelectorAll<HTMLButtonElement>('[data-act="prev"], [data-act="next"]')) {
    const dir = btn.dataset.act === 'next' ? 1 : -1;
    let hold = 0;
    const stop = () => {
      clearTimeout(hold);
      clearInterval(hold);
      hold = 0;
    };
    btn.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return;
      actions.step(dir);
      sync();
      stop();
      hold = window.setTimeout(() => {
        hold = window.setInterval(() => actions.step(dir), 1000 / 15);
      }, 400);
    });
    for (const ev of ['pointerup', 'pointercancel', 'pointerleave', 'lostpointercapture'] as const) btn.addEventListener(ev, stop);
    // A held button released somewhere we can't see (app switch, lost focus) must stop too.
    window.addEventListener('blur', stop);
    window.addEventListener('pagehide', stop);
    document.addEventListener('visibilitychange', () => document.hidden && stop());
    // Keyboard activation (Enter/Space on a focused button) arrives as a click with no pointer.
    btn.addEventListener('click', (e) => {
      if (e.detail === 0) {
        actions.step(dir);
        sync();
      }
    });
    btn.addEventListener('contextmenu', (e) => e.preventDefault()); // long-press on touch
  }

  hud.addEventListener('pointerenter', (e) => {
    if (e.pointerType === 'mouse') hovering = true;
  });
  hud.addEventListener('pointerleave', (e) => {
    if (e.pointerType === 'mouse') {
      hovering = false;
      poke();
    }
  });
  // Tabbing in shows them. (Not focusout: a tap on the scene blurs the last
  // button on pointerdown, which would re-show them just before the tap's
  // click toggles them off again.)
  hud.addEventListener('focusin', poke);

  // A tap on the scene toggles the controls; a mouse just has to move. Taps are
  // read from pointer events, not click: iOS Safari sends no click for a tap on
  // a plain canvas. A tap is one finger, briefly, barely moving (not a pinch,
  // a long press or a swipe).
  let down: { id: number; x: number; y: number; t: number } | null = null;
  const fingers = new Set<number>();
  document.addEventListener('pointerdown', (e) => {
    if (e.pointerType === 'mouse') return poke();
    fingers.add(e.pointerId);
    const onHud = e.composedPath().includes(hud);
    down = fingers.size === 1 && !onHud ? { id: e.pointerId, x: e.clientX, y: e.clientY, t: e.timeStamp } : null;
  });
  const lift = (e: PointerEvent) => {
    fingers.delete(e.pointerId);
    const d = down;
    down = null;
    if (e.type !== 'pointerup' || !d || d.id !== e.pointerId) return;
    if (Math.hypot(e.clientX - d.x, e.clientY - d.y) > 10 || e.timeStamp - d.t > 500) return;
    if (shown()) {
      clearTimeout(timer);
      hud.classList.remove('is-shown');
    } else poke();
  };
  document.addEventListener('pointerup', lift);
  document.addEventListener('pointercancel', lift);
  document.addEventListener('pointermove', (e) => {
    if (e.pointerType === 'mouse') poke();
  });

  sync();
  return { sync, poke };
}

function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]!);
}
