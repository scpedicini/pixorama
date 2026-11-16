/**
 * Shared geometry. A dry savannah at midday; the sun hangs over the right of
 * the frame, so shadows fall toward us and to the left. The giraffe stands in
 * profile facing left, under the spot where the cloud comes to rest.
 *
 *   ┌──────────────────────────────────────────────────────────────┐
 *   │   vultures ⌄ ⌄          ( ☁ cloud )                  ☀ sun   │
 *   │                            ↓ stream     head                 │
 *   │  ▔▔▔▔ acacia ▔▔▔          ┊           ╱ neck                 │
 *   │      ╿  nest ◍            ┊         ╱                        │
 *   │ dunes ∿∿∿∿∿∿∿∿∿∿∿∿∿∿∿∿∿∿∿∿┊∿∿∿∿∿∿∿▟███▙ body ∿∿ antelope ∿∿∿∿∿ │
 *   │  cracked clay ⬡⬡⬡      ( puddle )  ║║   ║║        devil 𝟄   │
 *   │  shadow ▓▓▓▓▓▓▓    frog    beetle ●                  grass   │
 *   └──────────────────────────────────────────────────────────────┘
 */
export const W = 640;
export const H = 360;

/** Where the plain meets the sky. */
export const HORIZON = 210;

export const SUN = { x: 566, y: 46, r: 17 } as const;

/** Ground contact of the giraffe's hooves. */
export const GY = 316;

/** Where the neck leaves the shoulders (before the tiptoe lift). */
export const NECK_BASE = { x: 397, y: 213 } as const;
/** The skull joint at rest: head low, drooping in the heat. */
export const HEAD_REST = { x: 353, y: 122 } as const;

/** Where the cloud comes to rest (its centre), its size, and its notch-to-be in cloud space. */
export const CLOUD_SCALE = 1.2;
export const CLOUD = { x: 292, y: 44 } as const;
export const NOTCH = { x: 16, y: 15 } as const;

/** Where the water lands. The puddle forms around it. */
export const PUDDLE = { x: 310, y: 322, rx: 44, ry: 11 } as const;

/** Shadows: a point h px above the ground lands this far left and down. */
export const SHADOW = { dx: -0.42, dy: 0.17 } as const;

export const ACACIA = { x: 96, y: 234 } as const;
export const NEST = { x: 118, y: 186 } as const;

/** The giraffe sprite's scratch-buffer box. */
export const GBOX = { x: 250, y: 14, w: 260, h: 312 } as const;
