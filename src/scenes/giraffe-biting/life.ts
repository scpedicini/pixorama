/**
 * Everything else that lives here: heat shimmer, vultures riding a thermal,
 * sociable weavers commuting to their haystack, a grazing herd on the
 * horizon, a dust devil, a bullfrog that hops over to the puddle, a dung beetle rolling
 * its ball (an assemblage of its own), drifting dust and dry grass.
 */
import type { PixelBuffer } from '../../engine/buffer';
import { type Color, mix } from '../../engine/color';
import { dpass } from '../../engine/dither';
import { bump, clamp, fract, lerp, smoothstep, TAU, track } from '../../engine/math';
import { Sprite } from '../../engine/pen';
import { rand } from '../../engine/rng';
import { HORIZON, NEST, PUDDLE, W } from './layout';
import { P } from './palette';
import { cyc, EV, LOOP, local, osc, step } from './timing';

/* ───────────── heat ───────────── */

const SHIMMER_Y0 = HORIZON - 16;
const SHIMMER_Y1 = HORIZON + 12;
const row = new Uint32Array(W);
// sin/cos of the two wave phases along x, so each row needs only multiplies.
const SA = Float32Array.from({ length: W }, (_, x) => Math.sin(x * 0.045));
const CA = Float32Array.from({ length: W }, (_, x) => Math.cos(x * 0.045));
const SB = Float32Array.from({ length: W }, (_, x) => Math.sin(x * 0.012));
const CB = Float32Array.from({ length: W }, (_, x) => Math.cos(x * 0.012));

/** Rows near the horizon wobble a pixel sideways in drifting cells. */
export function drawShimmer(out: PixelBuffer, t: number): void {
  const a = cyc(t, 5) * TAU;
  const b = cyc(t, 2) * TAU;
  for (let y = SHIMMER_Y0; y < SHIMMER_Y1; y++) {
    const prof = bump((y - SHIMMER_Y0) / (SHIMMER_Y1 - SHIMMER_Y0));
    const thr = 1 - prof * 0.75;
    const o = y * W;
    row.set(out.data.subarray(o, o + W));
    const pa = y * 1.7 + a;
    const pb = -y * 0.31 - b;
    const spa = Math.sin(pa);
    const cpa = Math.cos(pa);
    const spb = Math.sin(pb);
    const cpb = Math.cos(pb);
    for (let x = 1; x < W - 1; x++) {
      const f = (SA[x] * cpa + CA[x] * spa) * (SB[x] * cpb + CB[x] * spb);
      if (f > thr) out.data[o + x] = row[x + 1];
      else if (f < -thr) out.data[o + x] = row[x - 1];
    }
  }
}

/* ───────────── sky ───────────── */

const VULTURES = [
  { cx: 150, cy: 66, r: 34, n: 3, off: 0 },
  { cx: 192, cy: 50, r: 24, n: 4, off: 0.4 },
  { cx: 118, cy: 40, r: 18, n: 5, off: 0.7 },
];

export function drawVultures(out: PixelBuffer, t: number): void {
  for (let i = 0; i < VULTURES.length; i++) {
    const v = VULTURES[i];
    const ph = cyc(t, v.n, v.off) * TAU;
    const x = Math.round(v.cx + Math.cos(ph) * v.r);
    const y = Math.round(v.cy + Math.sin(ph) * v.r * 0.32);
    // Moving right on the near half of the circle, left on the far half.
    const dir = -Math.sin(ph) > 0 ? 1 : -1;
    const near = Math.sin(ph) > 0;
    const body = near ? P.vulture : mix(P.vulture, P.sky2, 0.3);
    // An occasional slow flap.
    const flap = step(t, 8, 12, i * 0.3) < 2 ? step(t, 96, 2) : -1;
    const tip = flap === 0 ? 1 : -1;
    const span = near ? 6 : 5;
    for (let k = -span; k <= span; k++) {
      const ak = Math.abs(k);
      const yy = y + (ak > span - 2 ? tip : 0);
      out.set(x + k, yy, body);
      // Fingered primaries and a pale underwing bar.
      if (ak > 1 && ak < span - 1) out.set(x + k, yy + 1, ak === 2 ? body : mix(body, P.vultureLit, 0.6));
    }
    out.set(x, y + 1, body);
    out.set(x - dir, y + 1, body);
    out.set(x + dir * 2, y, P.ruff);
    out.set(x + dir * 3, y, P.vultureLit);
  }
}

/* ───────────── the acacia ───────────── */

const WEAVERS = 5;

export function drawWeavers(out: PixelBuffer, t: number): void {
  for (let i = 0; i < WEAVERS; i++) {
    const n = 3 + (i % 2);
    const p = cyc(t, n, rand(i, 120));
    const trip = Math.floor((t * n) / LOOP + rand(i, 120)) % n;
    const hole = { x: NEST.x - 11 + 7 * (i % 4), y: NEST.y + 7 };
    const gx = 40 + rand(i, trip, 121) * 140;
    const gy = HORIZON + 26 + rand(i, trip, 122) * 16;
    if (p > 0.82) continue; // at home
    let x: number;
    let y: number;
    let flying = true;
    let dir = gx > hole.x ? 1 : -1;
    if (p < 0.14) {
      const k = p / 0.14;
      x = lerp(hole.x, gx, k);
      y = lerp(hole.y, gy, k) - Math.sin(k * Math.PI) * 14;
    } else if (p < 0.62) {
      // Hopping about on the ground, pecking.
      const k = (p - 0.14) / 0.48;
      const hop = Math.floor(k * 6);
      x = gx + (hop % 3) * 2 * (hop % 2 ? -1 : 1);
      y = gy - (fract(k * 6) < 0.3 ? 1 : 0);
      flying = false;
      dir = hop % 2 ? -1 : 1;
      if (fract(k * 6) > 0.6) {
        out.set(Math.round(x) + dir, Math.round(y), P.bird);
        out.set(Math.round(x), Math.round(y) - 1, P.bird);
        continue;
      }
    } else {
      const k = (p - 0.62) / 0.2;
      x = lerp(gx, hole.x, k);
      y = lerp(gy, hole.y, k) - Math.sin(k * Math.PI) * 18;
      dir = -dir;
    }
    const X = Math.round(x);
    const Y = Math.round(y);
    out.set(X, Y, P.bird);
    out.set(X + dir, Y, P.birdLit);
    out.set(X - dir, Y, P.bird);
    if (flying) {
      const up = step(t, 240, 2, i * 0.25) === 0;
      out.set(X, Y + (up ? -1 : 1), P.bird);
      out.set(X - dir, Y + (up ? -1 : 1), P.birdLit);
    } else {
      out.set(X, Y - 1, P.bird);
      out.set(X + dir, Y - 1, P.birdLit);
    }
  }
}

/* ───────────── far plain ───────────── */

const HERD = [
  [478, HORIZON + 6, 1],
  [486, HORIZON + 7, -1],
  [497, HORIZON + 5, 1],
  [512, HORIZON + 8, 1],
  [527, HORIZON + 6, -1],
  [536, HORIZON + 9, 1],
] as const;

export function drawHerd(out: PixelBuffer, t: number): void {
  for (let i = 0; i < HERD.length; i++) {
    const [x, y, d] = HERD[i];
    const grazing = step(t, 6 + (i % 3), 3, rand(i, 130)) !== 0;
    const c = mix(P.antelope, P.hillFar, 0.25);
    const lit = mix(P.antelopeLit, P.hillFar, 0.25);
    for (let k = -2; k <= 2; k++) out.set(x + k, y - 3, k > 0 ? lit : c);
    for (let k = -2; k <= 2; k++) out.set(x + k, y - 2, mix(c, P.dust, 0.35));
    out.set(x - 2, y - 1, c);
    out.set(x + 2, y - 1, c);
    out.set(x - 1, y, c);
    out.set(x + 2, y, c);
    // Head: up and alert, or down in the grass.
    if (grazing) {
      out.set(x + 3 * d, y - 2, c);
      out.set(x + 4 * d, y - 1, c);
    } else {
      out.set(x + 3 * d, y - 4, c);
      out.set(x + 3 * d, y - 5, c);
      out.set(x + 4 * d, y - 5, c);
      out.set(x + 2 * d, y - 6, c);
    }
    if (step(t, 20, 4, rand(i, 131)) === 0) out.set(x - 3 * d, y - 3, c);
  }
}

/** A dust devil wanders along the far plain early in the loop. */
export function drawDustDevil(out: PixelBuffer, t: number): void {
  const life = smoothstep(1, 3, t) * (1 - smoothstep(11, 13.5, t));
  if (life <= 0) return;
  const bx = lerp(586, 538, clamp((t - 1) / 12.5));
  const by = HORIZON + 10;
  const spin = cyc(t, 48) * TAU;
  const hgt = 50;
  for (let h = 0; h < hgt; h++) {
    const k = h / hgt;
    const rr = 1.2 + k * 8;
    const sway = Math.sin(k * 2.4 + cyc(t, 6) * TAU) * 4 * k;
    const a = (0.55 - k * 0.45) * life;
    for (let j = 0; j < 3; j++) {
      const ang = spin + h * 0.45 + (j * TAU) / 3;
      const x = Math.round(bx + sway + Math.cos(ang) * rr);
      const y = Math.round(by - h + Math.sin(ang) * rr * 0.22);
      if (!dpass(a * 1.4, x, y)) continue;
      out.blend(x, y, Math.sin(ang) > 0 ? P.dust : P.dustLo, a);
    }
  }
  // Skirt of dust kicked up at its foot.
  for (let j = 0; j < 14; j++) {
    const ph = cyc(t, 24, j / 14);
    const x = bx + (rand(j, 140) - 0.5) * 20 * ph;
    const y = by - ph * 6;
    out.blend(x, y, P.dust, 0.5 * (1 - ph) * life);
  }
}

/* ───────────── ground ───────────── */

const frog = new Sprite(28, 20, 13, 16);
const FROG = { lo: P.frog0, mid: P.frog1, hi: P.frog2 };

/** Where the frog lives, and where it sits to drink as the puddle grows and then shrinks. */
const FROG_HOME: readonly [number, number] = [PUDDLE.x - 112, PUDDLE.y + 12];
const FROG_DRINK: readonly [number, number] = [PUDDLE.x - 50, PUDDLE.y + 3];
const FROG_DRINK2: readonly [number, number] = [PUDDLE.x - 42, PUDDLE.y + 2];
const HOP_AIR = 0.26;

interface Hop {
  at: number;
  to: readonly [number, number];
  face: 1 | -1;
}

/** The frog's whole day as a list of hops. It starts and ends at home, facing the water. */
const HOPS: Hop[] = (() => {
  const hops: Hop[] = [];
  const line = (from: readonly [number, number], to: readonly [number, number], n: number, t0: number, face: 1 | -1) => {
    for (let i = 0; i < n; i++)
      hops.push({ at: t0 + i * 0.42, to: [lerp(from[0], to[0], (i + 1) / n), lerp(from[1], to[1], (i + 1) / n)], face });
  };
  line(FROG_HOME, FROG_DRINK, 6, EV.drink + 1.7, 1); // over to the new water
  line(FROG_DRINK, FROG_DRINK2, 1, EV.lick + 2.9, 1); // after the shrinking edge
  hops.push({ at: EV.lick + 3.9, to: FROG_DRINK2, face: -1 }); // turn round
  line(FROG_DRINK2, FROG_HOME, 6, EV.lick + 4.4, -1); // and home
  hops.push({ at: LOOP - 1.2, to: FROG_HOME, face: 1 }); // face the water again
  return hops;
})();

/** Where the frog is at loop time t: on the ground, or partway through a hop. */
export function frogAt(t: number): { x: number; y: number; air: number; face: 1 | -1; drinking: boolean } {
  let from: readonly [number, number] = FROG_HOME;
  let face: 1 | -1 = 1;
  for (const h of HOPS) {
    if (t < h.at) break;
    if (t < h.at + HOP_AIR) {
      const k = (t - h.at) / HOP_AIR;
      // Turning in place: it flips round at the top of the hop.
      const f = h.to === from ? (k < 0.5 ? face : h.face) : h.face;
      return { x: lerp(from[0], h.to[0], k), y: lerp(from[1], h.to[1], k) - Math.sin(k * Math.PI) * 5, air: k, face: f, drinking: false };
    }
    from = h.to;
    face = h.face;
  }
  const atWater = from !== FROG_HOME && face === 1;
  return { x: from[0], y: from[1], air: -1, face, drinking: atWater };
}

/** An African bullfrog that waits for the rain, hops to the puddle, drinks, and hops home. */
export function drawFrog(out: PixelBuffer, t: number): void {
  const f = frogAt(t);
  const airborne = f.air >= 0;
  // Drinking: the head dips to the water every ~1.2 s.
  const dip = f.drinking ? bump(clamp(local(t, 26) / 0.5)) : 0;
  const dy = Math.round(dip * 1.5);
  // At home it croaks, throat sac swelling.
  const croak = !airborne && !f.drinking ? bump(clamp(local(t, 15) / 0.7)) : 0;
  const blink = step(t, 11, 14) === 3;
  const pen = frog.begin(f.face < 0);
  if (airborne) {
    // Mid-leap: long hind legs trailing, forefeet reaching.
    pen.limb(-3, -3, -10, 0, 2.2, 1.1, FROG);
    pen.ellipse(0, -4, 6.5, 3.6, FROG);
    pen.ellipse(4.5, -5, 4, 3.2, FROG);
    pen.ellipse(8, -2, 1.6, 1.1, FROG);
  } else {
    pen.ellipse(-4, -3, 4, 3, FROG); // haunch
    pen.ellipse(0, -4, 6.5, 4, FROG); // body
    pen.ellipse(4.5, -5 + dy, 4, 3.2, FROG); // head
    pen.ellipse(5, -1, 1.6, 1.2, FROG); // forefoot
    pen.ellipse(-7, -1, 2.4, 1.1, FROG); // hind foot
  }
  pen.ellipse(3.5, -8 + dy, 1.6, 1.6, FROG); // eye bumps
  pen.ellipse(6.5, -8 + dy, 1.6, 1.6, FROG);
  // Pale belly along the bottom, mottling on the back.
  for (let x = -3; x <= 7; x++) pen.px(x, -1, P.frogBelly);
  for (let x = 1; x <= 7; x++) pen.px(x, -2, mix(P.frogBelly, P.frog2, 0.4));
  for (const [x, y] of [[-3, -6], [-1, -7], [1, -5], [-5, -4], [2, -7]]) pen.px(x, y, P.frog0);
  pen.px(8, -4 + dy, P.frog0);
  for (let x = 4; x <= 8; x++) pen.px(x, -3 + dy, P.frog0); // mouth line
  // Eyes: gold with a dark bar.
  for (const ex of [3, 6]) {
    pen.px(ex, -9 + dy, blink ? P.frog1 : P.frogBelly);
    pen.px(ex + 1, -9 + dy, blink ? P.frog1 : P.ink);
    pen.px(ex, -8 + dy, blink ? P.frog0 : P.ink);
    pen.px(ex + 1, -8 + dy, blink ? P.frog0 : P.frogBelly);
  }
  if (croak > 0.15) {
    const r = 1 + croak * 2.4;
    pen.ellipse(8 + r * 0.5, -2, r, r * 0.85, { lo: P.frogBelly, mid: mix(P.frogBelly, P.eyeHi, 0.3), hi: P.eyeHi });
  }
  frog.finish({ ink: P.ink, rimColor: P.sun, rimDir: [1, -1], rimK: 0.35 });
  // A small shadow that stays on the ground while it leaps.
  const gy = airborne ? Math.round(f.y + Math.sin(f.air * Math.PI) * 5) : Math.round(f.y);
  for (let x = -6; x <= 6; x++) out.blend(Math.round(f.x) + x - 2, gy + 1, P.shadow, 0.35);
  frog.drawTo(out, f.x, f.y);
  // Rings where it sips.
  if (f.drinking && dip > 0.6) {
    const mx = Math.round(f.x) + 10;
    out.blend(mx, Math.round(f.y) - 2, P.water4, 0.8);
    out.blend(mx - 1, Math.round(f.y) - 2, P.water3, 0.5);
    out.blend(mx + 1, Math.round(f.y) - 2, P.water3, 0.5);
  }
}

/** A dung beetle walks its ball backwards, from one crack to another. */
export function drawBeetle(out: PixelBuffer, t: number): void {
  const x = track(
    [
      [1.5, 536],
      [15, 488],
      [16.2, 478],
      [16.8, 486],
      [17.6, 484],
      [29.5, 432],
    ],
    t,
  );
  const vis = smoothstep(1.2, 2.2, t) * (1 - smoothstep(29.4, 30.4, t));
  if (vis <= 0) return;
  const y = 348;
  // It rises out of one crack and sinks into another.
  const sink = Math.round((1 - vis) * 5);
  const rr = 3.4;
  const bx = Math.round(x - 4);
  const by = y - rr;
  const roll = -x / rr;
  const clip = (yy: number) => yy <= y;
  for (let j = -4; j <= 4; j++)
    for (let i = -4; i <= 4; i++) {
      const d = Math.hypot(i, j);
      if (d > rr) continue;
      const yy = Math.round(by + j + sink);
      if (!clip(yy)) continue;
      const a = Math.atan2(j, i) + roll;
      let c = d > rr - 1 ? P.dung0 : i + j < -1 ? P.dung2 : P.dung1;
      if (Math.sin(a * 3) > 0.7 && d > 1) c = P.dung0;
      out.set(bx + i, yy, c);
    }
  // The beetle: body, head down, hind legs up on the ball, legs scuttling.
  const leg = step(t, 160, 2);
  const ex = Math.round(x);
  const put = (i: number, j: number, c: Color) => {
    const yy = y + j + sink;
    if (clip(yy)) out.set(ex + i, yy, c);
  };
  for (let i = 0; i <= 3; i++) {
    put(i, -2, P.beetle1);
    put(i, -1, P.beetle0);
  }
  put(1, -3, P.beetle1);
  put(2, -3, P.beetleHi);
  put(4, -1, P.beetle0);
  put(4, 0, P.beetle0);
  put(-1, -3 - leg, P.beetle0);
  put(-1, -2, P.beetle0);
  put(1, 0, leg ? P.beetle0 : P.beetle1);
  put(3, 0, leg ? P.beetle1 : P.beetle0);
}

/* ───────────── air and foreground ───────────── */

export function drawMotes(out: PixelBuffer, t: number): void {
  for (let i = 0; i < 46; i++) {
    const n = 1 + (i % 3);
    const x = fract(rand(i, 150) + cyc(t, n)) * (W + 20) - 10;
    const y0 = HORIZON - 30 + rand(i, 151) * 160;
    const y = y0 + 4 * Math.sin(cyc(t, 3 + (i % 4), rand(i, 152)) * TAU);
    const tw = 0.5 + 0.5 * osc(t, 20 + (i % 7), rand(i, 153));
    out.blend(x, y, i % 5 === 0 ? P.sun : P.dust, 0.25 + 0.4 * tw);
  }
}

export function drawGrass(out: PixelBuffer, t: number, tufts: ReadonlyArray<{ x: number; y: number; n: number; len: number; seed: number }>): void {
  const gust = cyc(t, 4) * TAU;
  for (const tf of tufts) {
    for (let i = 0; i < tf.n; i++) {
      const spread = (i / Math.max(1, tf.n - 1) - 0.5) * 1.2;
      const l = tf.len * (0.55 + 0.45 * rand(i, tf.seed, 160));
      const sway = 0.1 * Math.sin(gust + tf.x * 0.03 + i * 0.4) + 0.06 * osc(t, 13, i * 0.17 + tf.seed);
      const a = -Math.PI / 2 + spread + sway + 0.12;
      // A curved blade: two segments, the tip bending further with the wind.
      const mx = tf.x + Math.cos(a) * l * 0.55;
      const my = tf.y + Math.sin(a) * l * 0.55;
      const a2 = a + sway * 1.6 + 0.15;
      const tx = mx + Math.cos(a2) * l * 0.45;
      const ty = my + Math.sin(a2) * l * 0.45;
      const c = i % 3 === 0 ? P.grass1 : i % 3 === 1 ? P.grass2 : P.grass0;
      // Thick at the root: a second, darker stroke beside the lower half.
      out.line(tf.x + 1, tf.y, mx + 1, my, P.grass0);
      out.line(tf.x, tf.y, mx, my, c);
      out.line(mx, my, tx, ty, i % 2 ? P.grass3 : c);
      // Seed heads on a few stalks.
      if (i % 4 === 1) {
        out.set(Math.round(tx), Math.round(ty) - 1, P.grass3);
        out.set(Math.round(tx) + 1, Math.round(ty), P.grass2);
      }
    }
  }
}

/**
 * A red-billed oxpecker riding the giraffe's back. It hops and pecks, bolts
 * when the giraffe lunges upward, and comes back once the drinking is done.
 */
export function drawOxpecker(out: PixelBuffer, t: number, backY: (x: number) => number): void {
  const LEAVE = EV.stretch + 0.2;
  const BACK = EV.rest + 0.6;
  const perch = (x: number): [number, number] => [x, backY(x) - 1];
  let x: number;
  let y: number;
  let flying = false;
  let dir = -1;
  let peck = false;
  if (t < LEAVE || t > BACK + 0.9) {
    // Hopping along the back between three spots, pecking at ticks.
    const spots = [436, 446, 456];
    const k = step(t, 10, 3, 0.2);
    const hopT = fract(cyc(t, 10, 0.2) * 3);
    [x, y] = perch(spots[k]);
    if (hopT < 0.06) y -= 2;
    dir = k === 1 ? 1 : -1;
    peck = hopT > 0.3 && Math.floor(hopT * 12) % 2 === 0;
  } else if (t < LEAVE + 1.4) {
    // Startled: off to the upper right and out of the picture.
    const k = (t - LEAVE) / 1.4;
    const [sx, sy] = perch(436);
    x = lerp(sx, 680, k * k);
    y = lerp(sy, 120, k) - Math.sin(k * Math.PI) * 20;
    flying = true;
    dir = 1;
  } else if (t > BACK - 1.4 && t <= BACK) {
    // Back in a swoop from the right.
    const k = (t - (BACK - 1.4)) / 1.4;
    const [sx, sy] = perch(456);
    x = lerp(690, sx, 1 - (1 - k) * (1 - k));
    y = lerp(110, sy, k) - Math.sin(k * Math.PI) * 14;
    flying = true;
    dir = -1;
  } else if (t > BACK && t <= BACK + 0.9) {
    [x, y] = perch(456);
    dir = -1;
  } else return;
  const X = Math.round(x);
  const Y = Math.round(y);
  // Facing left; mirrored when it faces right. '.' is empty.
  const flap = flying ? (step(t, 320, 2) === 0 ? OX_UP : OX_DOWN) : peck ? OX_PECK : OX_SIT;
  for (let j = 0; j < flap.length; j++)
    for (let i = 0; i < flap[j].length; i++) {
      const c = OX_COL[flap[j][i]];
      if (c === undefined) continue;
      out.set(X + (dir < 0 ? i - 3 : 3 - i), Y - flap.length + 1 + j, c);
    }
}

const OX_COL: Record<string, Color> = {
  k: P.ink,
  h: hexMix(0),
  b: hexMix(1),
  p: hexMix(2),
  r: P.bill,
  e: P.frogBelly,
  t: hexMix(3),
  f: hexMix(3),
  w: hexMix(4),
};
function hexMix(i: number): Color {
  return [mix(P.bird, P.leaf1, 0.35), P.bird, mix(P.dust, P.eyeHi, 0.3), mix(P.bird, P.ink, 0.5), P.birdLit][i];
}
const OX_SIT = ['.hh....', 'rehbb..', '.ppbbbt', '..pppbt', '...f.f.'];
const OX_PECK = ['.......', '.hhbb..', 'rehbbbt', '.pppbbt', '...f.f.'];
const OX_UP = ['...ww..', '.hhwbw.', 'rehbbbt', '..ppbt.', '.......'];
const OX_DOWN = ['.......', '.hhbb..', 'rehbbbt', '..pwwt.', '...ww..'];
