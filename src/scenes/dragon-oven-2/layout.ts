import { smoothstep } from '../../engine/math';

/**
 * Shared geometry, traced from the reference painting
 * (assets/dragon-oven/cannulated-dragon.webp, 1376×768 → 640×360).
 *
 *   ┌──────────────────────────────────────────────────────────────┐
 *   │ ✦ · ✦ horns ≈≈╮   ( moon ) ·  ✦   cumulus ☁☁☁     thigh ◜◝  │
 *   │ ruin ⌂  ◖ HEAD (asleep) ◗ paw ⌇⌇  belly dome      ◜ foot ◝   │
 *   │ hills   frills  ╰‿‿‿‿╯   ╭── stones ──╮                      │
 *   │ meadow  shoulder  arm    (  HEARTH ▫▫▫ )  belly bands   foot │
 *   │ ✿ ✿   K-left ⟋───────────╯          ╰──────⟍ K-right         │
 *   │  ·fireflies·        K-back (Rückenfigur)           tail ≋≋≋  │
 *   └──────────────────────────────────────────────────────────────┘
 */
export const W = 640;
export const H = 360;

/** Where the far meadow meets the hills (only visible at the far left). */
export const HORIZON = 190;

/** The ground line under the dragon: higher (farther) at the left, nearer under the belly. */
export function floorY(x: number): number {
  return 262 + 28 * smoothstep(150, 330, x);
}

/** The opening in the belly. Its edge wanders (see `holeR`). */
export const HOLE = { x: 353, y: 188, rx: 76, ry: 59 } as const;

/** The belly dome and the scaled shoulder: the two big forms of the body. */
export const BELLY = { x: 410, y: 210, rx: 265, ry: 126 } as const;
export const SHOULDER = { x: 120, y: 195, rx: 88, ry: 100 } as const;

/** Where each knight sits (ground contact under the hips). */
export const KNIGHTS = {
  left: { x: 188, y: 304 },
  back: { x: 352, y: 332 },
  right: { x: 505, y: 309 },
} as const;

/** Where each marshmallow toasts, at rest: all three well inside the opening. */
export const TIPS = {
  left: [310, 200],
  back: [327, 205],
  right: [398, 202],
} as const;

/** The full moon, low over the dragon's brow. */
export const MOON = { x: 268, y: 30, r: 12 } as const;

/** The nostril, where the dragon's sleeping breath comes out. */
export const NOSTRIL = { x: 257, y: 76 } as const;

