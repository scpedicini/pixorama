/**
 * Shared geometry. The fiesta happens on a floating mesa: a slab of desert
 * cut out like a diorama, seen from above at an angle, with its strata
 * (the settled lees of the desert) exposed on the two near faces.
 *
 *   ┌──────────────────────────────────────────────────────────────┐
 *   │  hawk                 ♪ ♫  ♪                    ( sun )      │
 *   │      ☁ cloud bank ☁   ┌B┐ ~~~bunting~~~~~ ¥ pole             │
 *   │ mesa   wagon  ▣  pan ◎  violin ♪      maracas   mesa camels  │
 *   │ L◇   sombrero trio  ¥ ¥ ¥    pear-dancer   limbo ═╪═        ◇R│
 *   │      babies ·  ·    elder + cask  ·   ·                       │
 *   │        ╲▒▒▒▒ strata ▒▒▒▒▒▒▒▒▒ F ▒▒▒▒ strata ▒▒▒▒╱ lizard      │
 *   │  cream plain  ░░ halftone shadow ░░        tumbleweed →       │
 *   └──────────────────────────────────────────────────────────────┘
 */
export const W = 640;
export const H = 360;

/** Where the haze meets the cream plain. */
export const HORIZON = 178;

type XY = { readonly x: number; readonly y: number };

/** The slab's top face is a parallelogram: left, front and right corners, the back one implied. */
export const L: XY = { x: 34, y: 204 };
export const F: XY = { x: 344, y: 284 };
export const R: XY = { x: 608, y: 190 };
export const B: XY = { x: L.x + R.x - F.x, y: L.y + R.y - F.y };
/** Height of the exposed cliff, then the band of turf hanging beneath it. */
export const CLIFF = 32;
export const UNDER = 7;

function along(a: XY, b: XY, x: number): number {
  return a.y + ((x - a.x) / (b.x - a.x)) * (b.y - a.y);
}

/** y of the slab's near (front) edge at screen x. */
export function frontY(x: number): number {
  return x <= F.x ? along(L, F, x) : along(F, R, x);
}

/** y of the slab's far (back) edge at screen x. */
export function backY(x: number): number {
  return x <= B.x ? along(L, B, x) : along(B, R, x);
}

/** Is this point on the slab's top face? */
export function onTop(x: number, y: number): boolean {
  return x >= L.x && x <= R.x && y >= backY(x) && y <= frontY(x);
}

/** Unit vector along the ground from the front corner toward the right one. */
const ul = Math.hypot(R.x - F.x, R.y - F.y);
export const AXIS_U = { x: (R.x - F.x) / ul, y: (R.y - F.y) / ul };

/* Where everybody stands (feet). */
export const WAGON = { x: 178, y: 174 };
export const POLE = { x: 504, y: 182 };
export const PAN = { x: 300, y: 158 };
export const VIOLIN = { x: 374, y: 166 };
export const MARACAS = { x: 552, y: 202 };
export const SOMBREROS = [
  { x: 96, y: 210 },
  { x: 160, y: 226 },
  { x: 226, y: 244 },
] as const;
export const PEAR = { x: 300, y: 222 };
export const ELDER = { x: 362, y: 268 };
export const CASK = { x: 336, y: 258 };
/** Middle of the limbo bar, on the ground. */
export const LIMBO = { x: 438, y: 214 };
/** Centre of the waltzing couple's little orbit. */
export const COUPLE = { x: 368, y: 214 };

/** Little cacti with no part in the show, and the babies who bob along. */
export const PLANTS = [
  [52, 204, 'mini'], [120, 190, 'barrel'], [262, 150, 'mini'], [240, 168, 'bloom'], [402, 188, 'barrel'],
  [420, 168, 'mini'], [482, 230, 'bunny'], [585, 194, 'mini'], [318, 272, 'bloom'], [190, 236, 'mini'],
  [290, 140, 'mini'], [150, 196, 'bunny'], [270, 256, 'barrel'],
] as const;
export const BABIES = [
  [70, 200], [256, 198], [522, 214], [292, 262], [205, 192], [395, 258],
] as const;
