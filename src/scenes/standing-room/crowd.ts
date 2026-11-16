/*
 * The crowd: over a thousand people on a jittered hexagonal grid, with
 * no room between them. Every one is an individual (the naive painter gives
 * the thousandth face the same care as the first), baked into three small
 * sprites at start-up and drawn far-to-near.
 *
 * Eight times a loop a pressure wave rolls out from the middle. People are
 * shoved outward as the crest passes and throw their arms up; when it reaches
 * the rim, somebody goes over (see rim.ts).
 */
import type { PixelBuffer } from '../../engine/buffer';
import { clamp, smoothstep, TAU } from '../../engine/math';
import { rand } from '../../engine/rng';
import { type Baked, bake, beginFigure, blitBaked, C0, drawFigure, legLength, type Look, makeLook, type Pose, pose } from './figure';
import { blocked, FOCAL, PERSON, project, shadowAt, Z0 } from './layout';
import { P } from './palette';
import { cyc, LOOP, WAVES } from './timing';

/** Radial wavenumber of the pressure wave: crests are 1 / KR disc-radii apart. */
const KR = 1.6;
/** How far a crest shoves someone, in disc radii. */
const SHOVE = 0.011;

/** The wave is not a perfect ring: it leads and lags round the compass. */
function lead(a: number): number {
  return 0.11 * Math.sin(3 * a + 0.6) + 0.07 * Math.sin(5 * a + 2);
}

/** Phase of the pressure wave at a point on the disc; the crest is at π/2 (mod 2π). */
export function wavePhase(t: number, r: number, a: number): number {
  return TAU * ((WAVES * t) / LOOP - KR * r + lead(a));
}

/** The moment (mod the wave period) a crest reaches radius `r` at bearing `a`. */
export function crestTime(r: number, a: number): number {
  return (LOOP / WAVES) * (0.25 + KR * r - lead(a));
}

/** Outward shove, in disc radii, of someone at radius r as the wave passes. */
export function shove(t: number, r: number, a: number): number {
  return SHOVE * Math.sin(wavePhase(t, r, a)) * smoothstep(0.04, 0.6, r);
}

export interface Frames {
  idle: Baked;
  chat: Baked;
  up: Baked;
  /** The arms-up pose, kept so a teeter can start from it. */
  upPose: Pose;
}

/** Bake the three standing sprites of one person, `h` pixels tall, at depth `Z`. */
export function bakeFrames(h: number, look: Look, seed: number, Z: number, shaded: boolean, panic: number, X = 0): Frames {
  const r = (n: number) => rand(seed, n, 991);
  const depth = clamp((Z - 1.5) / 1.9);
  const inkK = 1 - depth * 0.22;
  // Distance hazes; a building's shadow cools; and the far side from the sun sits a shade darker.
  const lee = clamp(X) * 0.16;
  const tint = shaded || lee > depth * 0.2 ? P.coolShadow : P.haze;
  const tintK = shaded ? 0.42 : Math.max(depth * 0.2, lee);
  const back = r(1) < 0.2;
  const gaze = r(2) < 0.5 ? 0 : r(3) < 0.5 ? -1 : 1;
  const feet = legLength(h);
  const draw = (p: Pose): Baked => {
    beginFigure();
    drawFigure(C0, C0, h, look, p);
    return bake(0, feet, inkK, tint, tintK);
  };
  const worried = panic > 0.5;
  const idleP = pose({ aL: 0.1 + r(4) * 0.3, aR: 0.1 + r(5) * 0.3, eL: r(6) * 0.5, eR: r(7) * 0.5, lL: 0.03 + r(8) * 0.1, lR: 0.03 + r(9) * 0.1, tilt: (r(10) - 0.5) * 0.3, mouth: worried ? 1 : r(11) < 0.3 ? 1 : 0, eyes: worried ? 1 : 0, gaze, back });
  // Chatting: one arm up and bent (a wave, a phone held high, a point at the sky).
  const lifts = r(12) < 0.5;
  const chatP = pose({ ...idleP, aL: lifts ? 2.2 + r(13) * 0.6 : idleP.aL, eL: lifts ? 0.5 * (r(14) - 0.3) : idleP.eL, aR: lifts ? idleP.aR : 2.2 + r(13) * 0.6, eR: lifts ? idleP.eR : 0.5 * (r(14) - 0.3), mouth: 1, tilt: (r(15) - 0.5) * 0.5, gaze: r(16) < 0.5 ? -1 : 1 });
  const upPose = pose({ aL: 2.45 + r(17) * 0.55, aR: 2.45 + r(18) * 0.55, eL: (r(19) - 0.5) * 0.9, eR: (r(20) - 0.5) * 0.9, lL: idleP.lL, lR: idleP.lR, tilt: (r(21) - 0.5) * 0.35, mouth: 2, eyes: 1, gaze, back });
  return { idle: draw(idleP), chat: draw(chatP), up: draw(upPose), upPose };
}

export interface Person {
  X: number;
  Z: number;
  r: number;
  a: number;
  seed: number;
  /** 0 calm … 1 can see the edge from here. */
  panic: number;
  /** Crest height at which this one's arms go up. */
  nerve: number;
  /** Hops per loop, and how high in pixels (0 for most). */
  hops: number;
  hop: number;
  f: Frames;
}

export class Crowd {
  readonly people: Person[] = [];

  constructor() {
    const d = 0.05;
    const dz = d * 0.866;
    let seed = 1;
    for (let j = 0; ; j++) {
      const Zr = Z0 - 0.94 + j * dz;
      if (Zr > Z0 + 0.94) break;
      for (let i = 0; ; i++) {
        const Xr = -0.94 + i * d + (j & 1 ? d / 2 : 0);
        if (Xr > 0.94) break;
        seed++;
        const X = Xr + (rand(seed, 1) - 0.5) * d * 0.55;
        const Z = Zr + (rand(seed, 2) - 0.5) * d * 0.55;
        const r = Math.hypot(X, Z - Z0);
        if (r > 0.915 || blocked(X, Z)) continue;
        const look = makeLook(seed);
        const h = Math.max(6, Math.round((PERSON * look.tall * FOCAL) / Z));
        const panic = smoothstep(0.62, 0.9, r);
        this.people.push({
          X,
          Z,
          r,
          a: Math.atan2(Z - Z0, X),
          seed,
          panic,
          nerve: 0.5 + rand(seed, 3) * 0.75 - panic * 0.35,
          hops: [24, 36, 48][Math.floor(rand(seed, 4) * 3)],
          hop: rand(seed, 5) < 0.2 + panic * 0.35 ? 1 + Math.round(h / 16) : 0,
          f: bakeFrames(h, look, seed, Z, shadowAt(X, Z) > 0, panic, X),
        });
      }
    }
    this.people.sort((p, q) => q.Z - p.Z);
  }

  /** Where someone's feet land on screen when nothing is pushing them. */
  feet(p: Person): { x: number; y: number; s: number } {
    return project(p.X, 0, p.Z);
  }

  draw(out: PixelBuffer, p: Person, t: number): void {
    const push = Math.sin(wavePhase(t, p.r, p.a));
    const dr = SHOVE * push * smoothstep(0.04, 0.6, p.r);
    const sway = 0.004 * Math.sin(TAU * (cyc(t, p.hops / 6) + rand(p.seed, 6)));
    const c = Math.cos(p.a);
    const s = Math.sin(p.a);
    const q = project(p.X + c * dr + sway, 0, p.Z + s * dr);
    // A different whim every two seconds: stand, chat, or (near the edge) panic.
    const slot = Math.floor(cyc(t, 1, rand(p.seed, 7)) * 12);
    const whim = rand(p.seed, slot, 8);
    let f = p.f.idle;
    if (push > p.nerve || whim < p.panic * 0.45) f = p.f.up;
    else if (whim > 0.74) f = p.f.chat;
    const hop = p.hop > 0 ? Math.round(p.hop * Math.max(0, Math.sin(TAU * (cyc(t, p.hops) + rand(p.seed, 9))))) : 0;
    blitBaked(out, f, q.x, q.y - hop - (f === p.f.up && p.hop ? 1 : 0));
  }
}
