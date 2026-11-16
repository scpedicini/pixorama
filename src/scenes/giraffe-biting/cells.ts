import { rand } from '../../engine/rng';

/**
 * Jittered-grid Voronoi with true edge distance (the two-pass method: find
 * the nearest site, then the nearest bisector). The same cells crack the
 * clay and lay out the giraffe's reticulated coat.
 */
export interface CellHit {
  /** Distance to the nearest cell edge, in cell units. */
  e: number;
  /** Unit direction from this cell's site toward the edge. */
  ex: number;
  ey: number;
  /** Stable id of the cell, for per-cell tone variation. */
  id: number;
}

const hit: CellHit = { e: 0, ex: 0, ey: 0, id: 0 };

/** Returns a shared object: read it before calling again. */
export function voronoi(x: number, y: number, seed: number, jitter = 0.85): CellHit {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  let best = Infinity;
  let bx = 0;
  let by = 0;
  let bi = 0;
  let bj = 0;
  for (let j = -1; j <= 1; j++)
    for (let i = -1; i <= 1; i++) {
      const cx = ix + i;
      const cy = iy + j;
      const sx = cx + 0.5 + (rand(cx, cy, seed) - 0.5) * jitter;
      const sy = cy + 0.5 + (rand(cx, cy, seed + 1) - 0.5) * jitter;
      const d = (sx - x) ** 2 + (sy - y) ** 2;
      if (d < best) {
        best = d;
        bx = sx;
        by = sy;
        bi = cx;
        bj = cy;
      }
    }
  let e = Infinity;
  let ex = 0;
  let ey = 0;
  for (let j = -2; j <= 2; j++)
    for (let i = -2; i <= 2; i++) {
      const cx = bi + i;
      const cy = bj + j;
      if (cx === bi && cy === bj) continue;
      const sx = cx + 0.5 + (rand(cx, cy, seed) - 0.5) * jitter;
      const sy = cy + 0.5 + (rand(cx, cy, seed + 1) - 0.5) * jitter;
      const dx = sx - bx;
      const dy = sy - by;
      const l = Math.hypot(dx, dy) || 1e-6;
      // Distance from the point to the bisector of the two sites.
      const d = ((sx + bx) * 0.5 - x) * (dx / l) + ((sy + by) * 0.5 - y) * (dy / l);
      if (d < e) {
        e = d;
        ex = dx / l;
        ey = dy / l;
      }
    }
  hit.e = e;
  hit.ex = ex;
  hit.ey = ey;
  hit.id = (Math.imul(bi, 73856093) ^ Math.imul(bj, 19349663) ^ seed) >>> 0;
  return hit;
}
