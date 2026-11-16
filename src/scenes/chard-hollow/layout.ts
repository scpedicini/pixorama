/**
 * Shared scene geometry. Everything that more than one layer needs to agree
 * on (where the ground meets the sky, where the great branch runs, where the
 * water is) lives here.
 *
 *   ┌──────────────────────────────────────────────────────────────┐
 *   │ canopy ░░░░░  great branch ═════════════╗ lantern            │
 *   │ ▓▓ oak      kites ¦ ¦ ¦ ¦     squirrel  ┃      misty forest  │
 *   │ ▓▓ trunk    ¦ ¦ ¦ ¦ ¦ ¦                 ◇   village on hill  │
 *   │ ▓▓ owl        ¦ ¦ ¦                            ⌂ ⌂ ♜ ⌂       │
 *   │ ▓▓ door  hedgehog  badger+pot   ── path ──── bridge ── hare  │
 *   │ grass blades     frog ~~~~ pond ~~~~ stream    chard + mouse │
 *   └──────────────────────────────────────────────────────────────┘
 */
export const W = 640;
export const H = 360;

export const HORIZON = 206;

/** The footpath the traveller walks: y of the feet at screen x. */
export function pathY(x: number): number {
  return 263 + Math.sin(x * 0.018) * 1.5 + (x < 200 ? (200 - x) * 0.03 : 0) - bridgeHump(x);
}

export const BRIDGE = { x0: 482, x1: 552, deckY: 252 };

/** Extra height of the bridge deck over the path at x. */
export function bridgeHump(x: number): number {
  const { x0, x1 } = BRIDGE;
  if (x <= x0 || x >= x1) return 0;
  const k = (x - x0) / (x1 - x0);
  return Math.round(Math.sin(k * Math.PI) * 6);
}

/** Stream centreline: x, y, half-width. Flows from the far hill down into the pond. */
export const STREAM: ReadonlyArray<readonly [number, number, number]> = [
  [626, 207, 1.2],
  [606, 213, 2.2],
  [584, 222, 3.5],
  [562, 233, 5],
  [540, 245, 7],
  [520, 257, 9],
  [500, 270, 12],
  [476, 285, 15],
  [448, 298, 18],
];

export const POND = { cx: 362, cy: 318, rx: 104, ry: 25 };

/** The great branch: a quadratic bezier from the trunk out over the scene. */
export const BRANCH = {
  p0: [150, 122] as const,
  p1: [318, 26] as const,
  p2: [508, 84] as const,
  r0: 21,
  r1: 3.5,
};

export function branchAt(s: number): { x: number; y: number; r: number } {
  const { p0, p1, p2, r0, r1 } = BRANCH;
  const a = (1 - s) * (1 - s);
  const b = 2 * (1 - s) * s;
  const c = s * s;
  return {
    x: a * p0[0] + b * p1[0] + c * p2[0],
    y: a * p0[1] + b * p1[1] + c * p2[1],
    r: r0 + (r1 - r0) * Math.pow(s, 0.8),
  };
}

/** Branch centre and radius at screen x (nearest sample). */
export function branchAtX(x: number): { x: number; y: number; r: number } {
  let best = branchAt(0);
  let bestD = Infinity;
  for (let i = 0; i <= 200; i++) {
    const p = branchAt(i / 200);
    const d = Math.abs(p.x - x);
    if (d < bestD) {
      bestD = d;
      best = p;
    }
  }
  return best;
}

export const DOOR = { x0: 107, x1: 139, top: 222, bottom: 270 };
export const LANTERN_ANCHOR = { x: 432, y: 0 }; // y resolved from the branch at runtime
export const OWL_HOLLOW = { x: 58, y: 142 };
export const CHIMNEY = { x: 174, y: 166 };

export const GARDEN = { x0: 520, x1: 640, y0: 286, y1: 360 };
