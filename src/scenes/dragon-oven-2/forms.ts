import { Mask, type StrokePt } from '../../engine/mask';
import { forNormals } from '../../engine/shade';

/**
 * Solid forms. Every big shape in this scene is painted as a volume rather
 * than a silhouette: a form knows, for each of its pixels, which way the
 * surface faces and where on the surface that pixel is, so scales and plates
 * can wrap round it and bunch up toward the edge the way they do on a real
 * rounded thing.
 */
export interface Sample {
  x: number;
  y: number;
  /** Unit surface normal; z is toward the viewer. */
  nx: number;
  ny: number;
  nz: number;
  /** Surface coordinates in pixels, for textures that wrap the form. */
  u: number;
  v: number;
  /** 0 on the silhouette → 1 in the middle. */
  k: number;
}

export type Visit = (s: Sample) => void;

export interface Form {
  mask: Mask;
  /** Fill in the normal and surface coordinates of the pixel at (x, y). */
  at(x: number, y: number, s: Sample): void;
}

const S: Sample = { x: 0, y: 0, nx: 0, ny: 0, nz: 1, u: 0, v: 0, k: 1 };

export function each(f: Form, fn: Visit): void {
  f.mask.forEach((x, y) => {
    f.at(x, y, S);
    S.x = x;
    S.y = y;
    fn(S);
  });
}

/** The same form, seen only through `m`. */
export function clip(f: Form, m: Mask): Form {
  return { mask: f.mask.intersect(m), at: f.at };
}

/** The same form with `m` cut out of it. */
export function cut(f: Form, m: Mask): Form {
  return { mask: f.mask.subtract(m), at: f.at };
}

/** The same form, keeping only the pixels `keep` accepts. */
export function only(f: Form, keep: (x: number, y: number) => boolean): Form {
  const m = new Mask(f.mask.x0, f.mask.y0, f.mask.w, f.mask.h);
  f.mask.forEach((x, y) => {
    if (keep(x, y)) m.bits[(y - m.y0) * m.w + (x - m.x0)] = 1;
  });
  return { mask: m, at: f.at };
}

/**
 * An ellipsoid. `rz` is its depth radius: smaller is a flatter cushion whose
 * face looks straight at us. Surface coordinates are azimuthal, so a texture
 * laid on them compresses evenly toward the rim.
 */
export function ball(cx: number, cy: number, rx: number, ry: number, rot = 0, rz = Math.min(rx, ry)): Form {
  const c = Math.cos(rot);
  const sn = Math.sin(rot);
  return {
    mask: Mask.ellipse(cx, cy, rx, ry, rot),
    at(x, y, s) {
      const dx = x + 0.5 - cx;
      const dy = y + 0.5 - cy;
      let a = (dx * c + dy * sn) / rx;
      let b = (-dx * sn + dy * c) / ry;
      let q = a * a + b * b;
      if (q > 0.998) {
        const f = Math.sqrt(0.998 / q);
        a *= f;
        b *= f;
        q = 0.998;
      }
      const zc = Math.sqrt(1 - q);
      const lx = a / rx;
      const ly = b / ry;
      const lz = zc / rz;
      const nx = lx * c - ly * sn;
      const ny = lx * sn + ly * c;
      const len = Math.hypot(nx, ny, lz);
      s.nx = nx / len;
      s.ny = ny / len;
      s.nz = lz / len;
      const r = Math.sqrt(q);
      const wrap = r > 1e-4 ? Math.asin(r) / r : 1;
      s.u = a * rx * wrap;
      s.v = b * ry * wrap;
      s.k = 1 - r;
    },
  };
}

/**
 * A tapered tube through [x, y, radius] points: limbs, horns, tails. `u` runs
 * along it and `v` wraps round it.
 */
export function pipe(pts: readonly StrokePt[]): Form {
  const P = pts.length === 1 ? [pts[0], pts[0]] : pts;
  const cum: number[] = [0];
  for (let i = 1; i < P.length; i++) cum.push(cum[i - 1] + Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]));
  return {
    mask: Mask.stroke(pts),
    at(x, y, s) {
      const px = x + 0.5;
      const py = y + 0.5;
      let best = Infinity;
      let bx = 0;
      let by = 0;
      let br = 1;
      let bu = 0;
      let side = 1;
      for (let i = 1; i < P.length; i++) {
        const [x0, y0, r0] = P[i - 1];
        const [x1, y1, r1] = P[i];
        const sx = x1 - x0;
        const sy = y1 - y0;
        const l2 = sx * sx + sy * sy || 1e-6;
        const k = Math.max(0, Math.min(1, ((px - x0) * sx + (py - y0) * sy) / l2));
        const r = r0 + (r1 - r0) * k;
        const qx = px - (x0 + sx * k);
        const qy = py - (y0 + sy * k);
        const ratio = Math.hypot(qx, qy) / r;
        if (ratio < best) {
          best = ratio;
          bx = qx;
          by = qy;
          br = r;
          bu = cum[i - 1] + (cum[i] - cum[i - 1]) * k;
          side = sx * qy - sy * qx >= 0 ? 1 : -1;
        }
      }
      const q = Math.min(0.999, best);
      const d = Math.hypot(bx, by) || 1;
      s.nx = (bx / d) * q;
      s.ny = (by / d) * q;
      s.nz = Math.sqrt(1 - q * q);
      s.u = bu;
      s.v = side * Math.asin(q) * br;
      s.k = 1 - q;
    },
  };
}

/**
 * Any silhouette at all, puffed up from its own outline (the engine's
 * distance-field normals). `depth` is how far in the edge takes to roll round
 * and face us. Surface coordinates are just screen coordinates.
 */
export function blob(mask: Mask, depth: number): Form {
  const { w, h, x0, y0 } = mask;
  const n = new Float32Array(w * h * 4);
  forNormals(mask, depth, (p) => {
    const i = ((p.y - y0) * w + (p.x - x0)) * 4;
    n[i] = p.nx;
    n[i + 1] = p.ny;
    n[i + 2] = p.nz;
    n[i + 3] = Math.min(1, p.d / depth);
  });
  return {
    mask,
    at(x, y, s) {
      const i = ((y - y0) * w + (x - x0)) * 4;
      s.nx = n[i];
      s.ny = n[i + 1];
      s.nz = n[i + 2] || 1;
      s.u = x;
      s.v = y;
      s.k = n[i + 3];
    },
  };
}

/**
 * Visit every pixel of a form straight off its bounding box, with no mask in
 * between: for the few forms that are redrawn every frame.
 */
export function scan(f: Pick<Form, 'at'>, x0: number, y0: number, x1: number, y1: number, w: number, h: number, inside: (x: number, y: number) => boolean, fn: Visit): void {
  x0 = Math.max(0, Math.floor(x0));
  y0 = Math.max(0, Math.floor(y0));
  x1 = Math.min(w - 1, Math.ceil(x1));
  y1 = Math.min(h - 1, Math.ceil(y1));
  for (let y = y0; y <= y1; y++)
    for (let x = x0; x <= x1; x++) {
      if (!inside(x, y)) continue;
      f.at(x, y, S);
      S.x = x;
      S.y = y;
      fn(S);
    }
}

/** Where on an overlapping, downward-pointing scale a surface point falls. */
export const scale = {
  /** A stable id for this scale (−1 in the gaps). */
  id: 0,
  /** −1..1 across the scale, 0..1 from its buried crown to its free tip. */
  dx: 0,
  dy: 0,
  /** 0 in the middle → 1 on the rim. */
  q: 0,
};

/** Look up the scale at surface point (u, v); the answer is left in `scale`. */
export function scaleAt(u: number, v: number, sw: number, sh: number): void {
  const row = Math.floor(v / sh);
  // Like roof tiles, the row above lies on top: test it first.
  for (let r = row - 1; r <= row; r++) {
    const shift = (r & 1) * sw * 0.5;
    const col = Math.floor((u - shift) / sw);
    for (let j = 0; j < 3; j++) {
      const c = j === 0 ? col : j === 1 ? col + 1 : col - 1;
      const dx = (u - ((c + 0.5) * sw + shift)) / (sw * 0.58);
      const dy = (v - r * sh) / (sh * 1.4);
      if (dy < 0) continue;
      const q = dx * dx + dy * dy;
      if (q > 1) continue;
      scale.id = (Math.imul(c, 73856093) ^ Math.imul(r, 19349663)) & 0xffff;
      scale.dx = dx;
      scale.dy = dy;
      scale.q = q;
      return;
    }
  }
  scale.id = -1;
  scale.dx = 0;
  scale.dy = 1;
  scale.q = 1;
}
