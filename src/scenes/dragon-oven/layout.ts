/**
 * Shared geometry. A dragon lies curled in a snowy valley at dusk with its
 * belly open like a hearth; knights kneel in front of it, backs to us,
 * toasting marshmallows in the coals. Pelton's orb floats over its back.
 *
 *   ┌──────────────────────────────────────────────────────────────┐
 *   │  veils ≋≋≋           ✦ star          ( ◎ orb )     ╱wing tip │
 *   │  peaks ▲▲  castle    horns @@             ╱ wing ╱           │
 *   │  pines ♣♣♣      ◣ HEAD  ═neck═  back ridge ^^^^^^ ╲          │
 *   │  ice ring ◯           ║leg      ( BELLY )      haunch  ╲tail │
 *   │  spiral @ banner ¶   K1      K2   ░melt░   K3   squire ~~╯   │
 *   │  cairn ⬮          snow                          ~~~ tail tip  │
 *   └──────────────────────────────────────────────────────────────┘
 */
export const W = 640;
export const H = 360;

/** Where the far valley floor meets the mountains. */
export const HORIZON = 206;

/** Pelton's orb floating above the dragon's back. */
export const ORB = { x: 352, y: 58, r: 15 } as const;
/** The four-pointed star. */
export const STAR = { x: 150, y: 34 } as const;

/** The opening in the dragon's belly: the hearth. */
export const BELLY = { x: 398, y: 250, rx: 46, ry: 44 } as const;
/** Thickness of the fleshy lip around it. */
export const LIP = 7;

/** Where the head hangs at rest (skull centre) and the neck meets the body. */
export const HEAD = { x: 222, y: 142 } as const;
export const NECK_ROOT = { x: 318, y: 190 } as const;

/** The ground line under the dragon. */
export const DRAGON_FLOOR = 316;

/** Bare, melted earth in front of the belly. */
export const MELT = { x: 404, y: 320, rx: 112, ry: 17 } as const;

/** Knights: where they kneel (ground contact). */
export const KNIGHTS = {
  offerer: { x: 186, y: 352 },
  sitter: { x: 292, y: 356 },
  burner: { x: 494, y: 352 },
  squire: { x: 590, y: 357 },
} as const;

/** Props. */
export const BANNER = { x: 128, y: 342 } as const;
export const CAIRN = { x: 34, y: 362 } as const;
export const ICE_RING = { x: 84, y: 244, r: 14 } as const;
export const SPIRAL = { x: 66, y: 300 } as const;
/** The warm stone the snail lives on. */
export const SNAIL_STONE = { x: 340, y: 330 } as const;
