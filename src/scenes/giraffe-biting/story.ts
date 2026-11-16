/**
 * The story as pure functions of loop time: where the cloud is and how full,
 * and what the giraffe is doing. Every module reads from here so the bite,
 * the stream and the mouth always agree.
 */
import { bump, clamp, lerp, ring, smoothstep, track } from '../../engine/math';
import { CLOUD, CLOUD_SCALE, HEAD_REST, NOTCH } from './layout';
import { cyc, EV, osc } from './timing';

export interface CloudState {
  x: number;
  y: number;
  /** Overall size, 1 = full. It deflates as it drains. */
  s: number;
  /** How rain-heavy it looks, 1 = dark belly, 0 = spent and pale. */
  wet: number;
  /** 0 solid … 1 dissolved into nothing. */
  fade: number;
  /** The notch has been bitten out. */
  bitten: boolean;
}

export function cloudAt(t: number): CloudState {
  // Blown in from the left, eased to a stop over the giraffe.
  const x = track(
    [
      [0, -74],
      [EV.arrive, CLOUD.x],
      [EV.vanish, CLOUD.x + 8],
    ],
    t,
  );
  // The bite knocks it upward; it shivers back.
  const hit = t >= EV.bite ? ring(t - EV.bite, 2.2, 3.2) : 0;
  const y = CLOUD.y + osc(t, 8) * 1.2 - hit * 3 - 4 * smoothstep(EV.thin, EV.vanish, t);
  const s = CLOUD_SCALE * (1 - 0.42 * smoothstep(EV.pour, EV.drips + 0.6, t));
  const wet = 1 - smoothstep(EV.pour + 2, EV.drips, t);
  const fade = smoothstep(EV.last - 0.6, EV.vanish, t);
  return { x, y, s, wet, fade, bitten: t >= EV.bite + 0.05 && t < EV.vanish };
}

/** The bite notch (its centre on the cloud's underside) in screen space. */
export function notchAt(c: CloudState): { x: number; y: number } {
  return { x: c.x + NOTCH.x * c.s, y: c.y + NOTCH.y * c.s };
}

/** Where the stream leaves the cloud: the roof of the notch. */
export function spoutAt(c: CloudState): { x: number; y: number } {
  return { x: Math.round(c.x + NOTCH.x * c.s), y: Math.round(c.y + (NOTCH.y - 10.5) * c.s) };
}

/** Stream width in px over the loop (0 = no stream). */
export function streamWidth(t: number): number {
  if (t < EV.pour || t > EV.drips) return 0;
  const open = smoothstep(EV.pour, EV.pour + 0.8, t);
  const close = 1 - smoothstep(EV.thin, EV.drips, t);
  return 0.6 + 3.6 * open * close + 0.35 * osc(t, 40) * open * close;
}

export interface Pose {
  /** Skull joint (where the neck enters the head), screen px. */
  jx: number;
  jy: number;
  /** Direction the muzzle points, radians (screen space, y down). */
  ang: number;
  /** 0 shut … 1 wide open. */
  jaw: number;
  /** Tongue hanging out, 0..1. */
  tongue: number;
  /** Lip-lick phase 0..1, or −1. */
  lick: number;
  /** Eyelid: 0 wide … 1 shut. */
  lid: number;
  /** Shut in a contented smile rather than a blink. */
  happy: boolean;
  /** Where the pupil looks, −1..1 in screen x and y. */
  lookX: number;
  lookY: number;
  /** Ears: 0 drooping in the heat … 1 pricked. */
  ear: number;
  /** Body raised onto its toes (negative = up), px. */
  lift: number;
  /** Mouthful of cloud, 0..1. */
  fluff: number;
  /** Swallows travelling down the throat: 0 at the head … 1 at the chest. */
  gulps: number[];
}

const D = Math.PI / 180;

/** The head is authored in its own units and drawn this much larger. */
export const HEAD_SCALE = 1.4;
/** Mouth point in head space (along the muzzle, toward the jaw) used to drink. */
export const MOUTH = { x: 23, y: 3 } as const;
const DRINK_ANG = 256 * D;

/** Skull joint that puts the open mouth under the spout. */
function drinkJoint(t: number): { x: number; y: number } {
  const sp = spoutAt(cloudAt(t));
  const dx = Math.cos(DRINK_ANG);
  const dy = Math.sin(DRINK_ANG);
  // Each swallow dips the head a pixel.
  const bob = gulpsAt(t).some((g) => g < 0.15) ? 1 : 0;
  const mx = sp.x;
  const my = sp.y + 11 + bob;
  const k = HEAD_SCALE;
  return { x: mx - k * (MOUTH.x * dx + MOUTH.y * dy), y: my - k * (MOUTH.x * dy - MOUTH.y * dx) };
}

const GULP_START = EV.drink + 0.3;
const GULP_EVERY = 0.9;
const GULP_RUN = 1.15;

/** Positions of the swallows currently in the throat. */
export function gulpsAt(t: number): number[] {
  const out: number[] = [];
  for (let s = GULP_START; s < EV.last + 0.2; s += GULP_EVERY) {
    const a = (t - s) / GULP_RUN;
    if (a >= 0 && a < 1) out.push(a);
  }
  // The cloud fluff goes down too.
  const f = (t - (EV.pull + 1.3)) / GULP_RUN;
  if (f >= 0 && f < 1) out.push(f);
  return out;
}

const BLINKS = [1.9, 4.4, 7.9, 16.6, 20.3, 26.0, 29.6];

export function pose(t: number): Pose {
  // ── Where the head goes: keyframed path, blended into the drinking pose. ──
  const keys = (sel: (k: readonly number[]) => number) =>
    track(
      HEAD_KEYS.map((k) => [k[0], sel(k)] as const),
      t,
    );
  let jx = keys((k) => k[1]);
  let jy = keys((k) => k[2]);
  let ang = keys((k) => k[3]) * D;
  const wDrink = smoothstep(EV.drink - 0.7, EV.drink, t) * (1 - smoothstep(EV.last + 0.1, EV.lick + 0.3, t));
  if (wDrink > 0) {
    const dj = drinkJoint(t);
    jx = lerp(jx, dj.x, wDrink);
    jy = lerp(jy, dj.y, wDrink);
    ang = lerp(ang, DRINK_ANG, wDrink);
  }
  // Heavy panting at rest: the whole head heaves a little.
  const thirst = 1 - smoothstep(EV.notice - 0.4, EV.notice, t) + smoothstep(29, 31.5, t);
  jy += thirst * Math.max(0, osc(t, 48)) * 0.9;

  // ── Mouth ──
  const pant = thirst * (0.28 + 0.12 * osc(t, 48));
  const reach = smoothstep(EV.stretch + 0.6, EV.bite - 0.15, t) * (1 - smoothstep(EV.bite - 0.05, EV.bite + 0.05, t));
  const chewT = t - (EV.pull + 0.1);
  const chew = chewT > 0 && chewT < 1.6 ? 0.28 * bump((chewT * 2.5) % 1) : 0;
  const gulps = gulpsAt(t);
  const drinking = smoothstep(EV.pour, EV.drink, t) * (1 - smoothstep(EV.last, EV.last + 0.4, t));
  const gulpClose = gulps.some((g) => g < 0.12) ? 0.25 : 0;
  const lickT = (t - EV.lick) / 1.1;
  const lick = lickT >= 0 && lickT < 1 ? lickT : -1;
  const jaw = clamp(Math.max(pant, reach * 0.95, chew, drinking * (0.72 - gulpClose), lick >= 0 ? 0.22 * bump(lickT) : 0));

  // ── Eyes and ears ──
  const alert = smoothstep(EV.notice, EV.notice + 0.25, t) * (1 - smoothstep(EV.settle, EV.rest, t));
  let lid = lerp(0.45, 0, alert);
  if (drinking > 0.5) lid = 0.55;
  const happy = (t > EV.last + 0.2 && t < EV.settle + 1.4) || (t > EV.bite + 0.05 && t < EV.pull);
  if (happy) lid = 1;
  for (const b of BLINKS) if (t > b && t < b + 0.14) lid = 1;
  const cl = cloudAt(t);
  const toCloudX = clamp((cl.x - jx) / 120, -1, 1);
  const lookX = lerp(-0.6, toCloudX, alert);
  const lookY = lerp(0.3, -1, alert);
  const flick = Math.max(bump(clamp((t - 2.6) / 0.35)), bump(clamp((t - 17.8) / 0.35)), bump(clamp((t - 30.4) / 0.35)));
  const ear = clamp(lerp(0.15, 1, alert) + flick * 0.5 - (reach > 0.5 ? 0.4 : 0));

  // ── Body and props ──
  const lift = track(
    [
      [0, 0],
      [EV.crouch, 0],
      [EV.stretch, 1],
      [EV.stretch + 0.8, -3],
      [EV.pull + 0.6, -3],
      [EV.drink, -2],
      [EV.last, -2],
      [EV.rest, 0],
      [32, 0],
    ],
    t,
  );
  const fluff = t > EV.bite + 0.08 && t < EV.pull + 1.4 ? 1 - smoothstep(EV.pull, EV.pull + 1.4, t) * 0.7 : 0;
  const tongue = clamp(thirst * 0.9 - reach);

  return { jx: Math.round(jx), jy: Math.round(jy), ang, jaw, tongue, lick, lid, happy, lookX, lookY, ear, lift: Math.round(lift), fluff, gulps };
}

/** [t, skull x, skull y, muzzle angle (deg)]. */
const HEAD_KEYS: ReadonlyArray<readonly number[]> = [
  [0, HEAD_REST.x, HEAD_REST.y, 160],
  [2.2, HEAD_REST.x - 2, HEAD_REST.y + 3, 156],
  [3.8, HEAD_REST.x + 2, HEAD_REST.y - 1, 166],
  [EV.notice, HEAD_REST.x, HEAD_REST.y, 160],
  [EV.notice + 0.45, HEAD_REST.x - 2, HEAD_REST.y - 14, 204],
  [EV.crouch - 0.6, HEAD_REST.x - 5, HEAD_REST.y - 17, 214],
  [EV.crouch, HEAD_REST.x - 3, HEAD_REST.y - 12, 210],
  [EV.stretch, HEAD_REST.x + 5, HEAD_REST.y - 2, 204],
  [EV.stretch + 1.0, 334, 92, 236],
  [EV.bite - 0.2, 329, 79, 244],
  [EV.bite + 0.25, 328, 78, 246],
  [EV.pull, 329, 80, 243],
  [EV.pull + 0.6, 327, 93, 224],
  [EV.pull + 1.1, 329, 96, 220],
  [EV.drink - 0.5, 327, 94, 228],
  [EV.last + 0.2, 322, 90, 236],
  [EV.lick, 330, 98, 216],
  [EV.settle, 333, 99, 212],
  [EV.rest, HEAD_REST.x, HEAD_REST.y, 160],
  [32, HEAD_REST.x, HEAD_REST.y, 160],
];

/** Metronome swing of the tail, −1..1 (a nod to Man Ray's Indestructible Object). */
export function tailSwing(t: number): number {
  const p = cyc(t, 16);
  // Tick… tock: a quick swing, then a pause at each end.
  const k = smoothstep(0.05, 0.4, p) - smoothstep(0.55, 0.9, p);
  return k * 2 - 1;
}
