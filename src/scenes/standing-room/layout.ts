/*
 * Layout: one camera, one disc.
 *
 *            ✹ sun                                   ◯ relief moon
 *                      windmill   church   cottage
 *        . · ˙ ˙ ˙ ˙ ˙ ˙ ˙ ˙ ˙ ˙ ˙ ˙ ˙ ˙ ˙ ˙ ˙ ˙ ˙ ˙ · .          far rim  y ≈ 88
 *     (  cottage ·:·:·:·:·:·:·:·:·:·:·:·:·:·: townhouse  )
 *      ( ·:·:·:·:·:·:·:·:· hut ·:·:·:·:·:·:·:·:·:·:·:·: )         near rim y ≈ 197
 *        `~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~´           wall + belly → 245
 *            ↓  ↓      ↓    people, books, hats    ↓  ↓
 *                     ~ the whirlpool below ~
 *
 * The world is the disc's plane: X to the right, Y up, Z away from the lens.
 * The disc has radius 1 and its centre is at depth Z0. The camera looks level
 * from CAM_H above the plane, with a wide lens, so the near rim is 2.6× the
 * scale of the far rim: the "slightly exaggerated perspective" of the brief.
 * Verticals stay vertical, which keeps every sprite upright.
 */
export const W = 640;
export const H = 360;

export const CX = 320;
/** Screen row of the horizon (everything at camera height projects here). */
export const HORIZON = 20;
/** Focal length in pixels: a world unit at depth 1 covers this many pixels. */
export const FOCAL = 433;
export const CAM_H = 0.51;
export const Z0 = 2.25;

/** A standing adult, in disc radii. */
export const PERSON = 0.075;

export interface Proj {
  x: number;
  y: number;
  /** Pixels per world unit at this depth. */
  s: number;
}

export function project(X: number, Y: number, Z: number): Proj {
  const s = FOCAL / Z;
  return { x: CX + X * s, y: HORIZON + (CAM_H - Y) * s, s };
}

/** The ground point under a screen pixel, or null above the horizon. */
export function ground(x: number, y: number): { X: number; Z: number } | null {
  if (y <= HORIZON + 1) return null;
  const Z = (CAM_H * FOCAL) / (y - HORIZON);
  return { X: ((x - CX) * Z) / FOCAL, Z };
}

/** Disc polar → world. Angle 0 is screen-right, π/2 is the far rim, 3π/2 the near rim. */
export function polar(r: number, a: number): { X: number; Z: number } {
  return { X: r * Math.cos(a), Z: Z0 + r * Math.sin(a) };
}

/** The rim wall faces the lens only where sin(a) is below this (the silhouette tangent). */
export const TANGENT = -1 / Z0;

/** Unit vector toward the sun on the ground plane: shadows fall along its opposite. */
export const SUN = { x: -0.92, z: -0.22 };

export type Ridge = 'x' | 'z';

export interface BuildingSpec {
  id: string;
  X: number;
  Z: number;
  w: number;
  d: number;
  wall: number;
  roof: number;
  ridge: Ridge;
  wallC: string;
  roofC: string;
  trimC: string;
  /** Who is up on the ridge: fractions along it. */
  sitters: number[];
  chimney?: number;
  kind?: 'house' | 'tower' | 'mill';
}

/** A few small buildings, kept to the middle and back so the near crowd stays open. */
export const BUILDINGS: BuildingSpec[] = [
  { id: 'mill', kind: 'mill', X: -0.37, Z: 2.9, w: 0.13, d: 0.13, wall: 0.3, roof: 0.07, ridge: 'z', wallC: '#e9dfc6', roofC: '#7a4a8a', trimC: '#c8402f', sitters: [] },
  { id: 'nave', X: -0.02, Z: 2.84, w: 0.24, d: 0.26, wall: 0.16, roof: 0.1, ridge: 'z', wallC: '#ece4cf', roofC: '#5b6f9a', trimC: '#d19a3d', sitters: [0.75] },
  { id: 'tower', kind: 'tower', X: -0.02, Z: 2.64, w: 0.105, d: 0.105, wall: 0.34, roof: 0.17, ridge: 'z', wallC: '#f1ead9', roofC: '#d2452f', trimC: '#d19a3d', sitters: [] },
  { id: 'rose', X: 0.43, Z: 2.76, w: 0.23, d: 0.2, wall: 0.11, roof: 0.1, ridge: 'z', wallC: '#f2b6a0', roofC: '#3f8f7a', trimC: '#fff3d6', sitters: [0.3, 0.7], chimney: 0.7 },
  { id: 'blue', X: -0.54, Z: 2.32, w: 0.27, d: 0.2, wall: 0.11, roof: 0.095, ridge: 'x', wallC: '#f4e7b8', roofC: '#d2452f', trimC: '#3b62d9', sitters: [0.14, 0.4, 0.62, 0.88], chimney: 0.78 },
  { id: 'tall', X: 0.66, Z: 2.2, w: 0.17, d: 0.17, wall: 0.25, roof: 0.085, ridge: 'z', wallC: '#8ec3e6', roofC: '#e08a2c', trimC: '#fff3d6', sitters: [0.5], chimney: 0.3 },
  { id: 'hut', X: 0.2, Z: 1.84, w: 0.17, d: 0.14, wall: 0.115, roof: 0.065, ridge: 'x', wallC: '#f5efe0', roofC: '#3b62d9', trimC: '#d2452f', sitters: [0.2, 0.5, 0.8] },
];

export const TREES: Array<{ X: number; Z: number; h: number; r: number }> = [
  { X: -0.76, Z: 2.1, h: 0.2, r: 0.095 },
  { X: 0.2, Z: 2.42, h: 0.22, r: 0.105 },
];

export const SIGN = { X: -0.16, Z: 1.4 };
export const BALLOON = { X: -0.12, Z: 1.62 };

/** The chain of three hangs from the near-left rim; a lone clinger from the near-right. */
export const CHAIN = { a: 4.22, links: 3 };
export const CLINGER = { a: 5.27, links: 1 };

/** True if a ground point is under a building or a tree trunk (plus a little elbow room). */
export function blocked(X: number, Z: number, pad = 0.012): boolean {
  for (const b of BUILDINGS) if (Math.abs(X - b.X) < b.w / 2 + pad && Math.abs(Z - b.Z) < b.d / 2 + pad) return true;
  for (const t of TREES) if (Math.hypot(X - t.X, Z - t.Z) < 0.022 + pad) return true;
  if (Math.hypot(X - SIGN.X, Z - SIGN.Z) < 0.02) return true;
  return false;
}

/** How deep in a building's cast shadow a ground point is (0 = sunlit, 1 = shaded). */
export function shadowAt(X: number, Z: number): number {
  for (const b of BUILDINGS) {
    const reach = (b.wall + b.roof * 0.5) * 1.15;
    for (let i = 1; i <= 6; i++) {
      const k = (i / 6) * reach;
      const x = X + SUN.x * k;
      const z = Z + SUN.z * k;
      if (Math.abs(x - b.X) < b.w / 2 && Math.abs(z - b.Z) < b.d / 2) return 1;
    }
  }
  for (const t of TREES) {
    const k = t.h * 0.9;
    if (Math.hypot(X + SUN.x * k - t.X, (Z + SUN.z * k - t.Z) * 1.6) < t.r) return 1;
  }
  return 0;
}
