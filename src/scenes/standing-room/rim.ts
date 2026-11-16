/*
 * The rim: where the crowd runs out of land.
 *
 * A hundred and fifty "slots" ring the disc. Each holds two people, one on the very
 * edge and one a step behind, and works like a slow conveyor:
 *
 *   squeezed up out of the crowd → a step behind → shuffled onto the edge →
 *   the next pressure wave arrives → teeter, arms windmilling → over.
 *
 * Every slot repeats a whole number of times per loop and each person is a
 * pure function of loop time, so nothing is remembered between frames. A
 * faller's whole flight (drift, drag-limited drop, tumble, flailing) is a
 * closed-form function of the seconds since they tipped.
 */
import type { PixelBuffer } from '../../engine/buffer';
import { mix } from '../../engine/color';
import { clamp, lerp, smoothstep, TAU } from '../../engine/math';
import { rand } from '../../engine/rng';
import { bakeFrames, crestTime, type Frames, shove } from './crowd';
import { beginFigure, blitBaked, C0, drawFigure, J, legLength, type Look, makeLook, type Pose, pose, quad, scratchSet, stamp } from './figure';
import { CHAIN, CLINGER, H, PERSON, project, TANGENT, W, Z0 } from './layout';
import { P, SHIRTS, T, type Tone } from './palette';
import { cyc, LOOP, WAVE, WAVES } from './timing';

const R_RIM = 0.985;
const R_BACK = 0.948;
/** Seconds of windmilling before the tip. */
const TEETER = 0.9;
/** Terminal fall speed in disc radii per second, and how quickly it is reached. */
const VT = 0.3;
const DRAG = 1.5;
/** Nobody is still visible this long after tipping (faded into the void or off the frame). */
export const LIFE = 7.5;

const mod = (k: number, n: number) => ((k % n) + n) % n;

interface Resident {
  look: Look;
  h: number;
  f: Frames;
  seed: number;
  /** 0 flail, 1 swim for it, 2 resigned, 3 swan dive. */
  kind: number;
}

export interface Slot {
  a: number;
  cos: number;
  sin: number;
  /** Depth of the rim here: the draw-order key. */
  z: number;
  /** Falls per loop, and the seconds between them. */
  n: number;
  period: number;
  /** Loop time of one of the falls. */
  t0: number;
  /** In front of the island (true) or behind it. */
  front: boolean;
  /** Which way "outward" leans on screen. */
  dir: number;
  vr: number;
  pop: number;
  /** Heroes are flung up and toward the lens. */
  vz: number;
  omega: number;
  s0: number;
  who: Resident[];
}

/** Height (disc radii) of a faller's feet, `g` seconds after tipping. */
export function drop(g: number, pop: number, vt = VT): number {
  const e = (1 - Math.exp(-DRAG * g)) / DRAG;
  return pop * e - vt * (g - e);
}

function angDist(a: number, b: number): number {
  return Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));
}

function mixPose(a: Pose, b: Pose, w: number): Pose {
  if (w >= 1) return b;
  return { ...b, stretch: lerp(a.stretch, b.stretch, w), rot: lerp(a.rot, b.rot, w), tilt: lerp(a.tilt, b.tilt, w), aL: lerp(a.aL, b.aL, w), eL: lerp(a.eL, b.eL, w), aR: lerp(a.aR, b.aR, w), eR: lerp(a.eR, b.eR, w), lL: lerp(a.lL, b.lL, w), kL: lerp(a.kL, b.kL, w), lR: lerp(a.lR, b.lR, w), kR: lerp(a.kR, b.kR, w) };
}

export class Rim {
  readonly slots: Slot[] = [];
  /** Set by the scene: true where the island covers a screen pixel, so fallers wholly behind it can be skipped. */
  covered: (x: number, y: number) => boolean = () => false;

  constructor() {
    const N = 150;
    for (let i = 0; i < N; i++) {
      const a = ((i + 0.5 + (rand(i, 1) - 0.5) * 0.5) * TAU) / N;
      if (angDist(a, CHAIN.a) < 0.06 || angDist(a, CLINGER.a) < 0.05) continue;
      const cos = Math.cos(a);
      const sin = Math.sin(a);
      const front = sin < TANGENT;
      const hero = front && Math.abs(cos) > 0.2 && Math.abs(cos) < 0.84 && rand(i, 2) < 0.26;
      const nr = rand(i, 3);
      const n = hero ? 2 : nr < 0.42 ? 2 : nr < 0.86 ? 4 : 8;
      const dir = cos > 0.15 ? 1 : cos < -0.15 ? -1 : rand(i, 4) < 0.5 ? 1 : -1;
      const z = Z0 + R_RIM * sin;
      const s0 = project(0, 0, z).s;
      const who: Resident[] = [];
      for (let k = 0; k < n; k++) {
        const seed = 50000 + i * 16 + k;
        const look = makeLook(seed);
        const h = Math.max(6, Math.round(PERSON * look.tall * s0));
        const kr = rand(seed, 5);
        who.push({ look, h, seed, f: bakeFrames(h, look, seed, z, false, 1, R_RIM * cos), kind: kr < 0.58 ? 0 : kr < 0.74 ? 1 : kr < 0.86 ? 2 : 3 });
      }
      this.slots.push({
        a,
        cos,
        sin,
        z,
        n,
        period: LOOP / n,
        // Tip just after a crest arrives; which crests is this slot's own business.
        t0: crestTime(R_RIM, a) + WAVE * Math.floor(rand(i, 6) * (WAVES / n)) + 0.1 + (rand(i, 7) - 0.5) * 1.1,
        front,
        dir,
        vr: 0.06 + rand(i, 8) * 0.16,
        pop: hero ? 0.72 + rand(i, 9) * 0.22 : 0.04 + rand(i, 9) * 0.22,
        vz: hero ? 0.26 + rand(i, 10) * 0.14 : 0,
        omega: (1.1 + rand(i, 11) * 2.6) * (rand(i, 12) < 0.8 ? dir : -dir),
        s0,
        who,
      });
    }
  }

  /** The teeter: `k` runs 0 → 1 over the last moments on the edge. */
  private teeter(s: Slot, who: Resident, k: number): Pose {
    const w = smoothstep(0, 0.22, k);
    const up = who.f.upPose;
    const out = s.dir > 0;
    return pose({
      rot: s.dir * (0.16 * Math.sin(k * 13) * (1 - k) + 0.42 * k * k),
      tilt: -s.dir * 0.25 * k,
      aL: lerp(up.aL, 1.7 + 1.25 * Math.sin(k * 19), w),
      aR: lerp(up.aR, 1.7 + 1.25 * Math.sin(k * 19 + 2.2), w),
      eL: lerp(up.eL, 0.4, w),
      eR: lerp(up.eR, 0.4, w),
      lL: out ? 0.05 : 0.05 + 0.6 * k * k,
      lR: out ? 0.05 + 0.6 * k * k : 0.05,
      kL: out ? 0 : 0.5 * k,
      kR: out ? 0.5 * k : 0,
      mouth: 2,
      eyes: 1,
      gaze: s.dir,
      back: up.back,
    });
  }

  private flight(s: Slot, who: Resident, g: number): Pose {
    const r = (n: number) => rand(who.seed, n, 313) * TAU;
    const settle = 1 - Math.exp(-2 * g);
    let p: Pose;
    switch (who.kind) {
      case 1: {
        // Swimming for it: a frantic breaststroke back toward the land.
        const w = g * 9;
        p = pose({ rot: -s.dir * 1.15 * settle + s.dir * 0.42 * (1 - settle) + 0.15 * Math.sin(g * 3), aL: 1.9 + 1.1 * Math.sin(w), aR: 1.9 + 1.1 * Math.sin(w), eL: 0.9 * Math.cos(w), eR: 0.9 * Math.cos(w), lL: 0.4 + 0.35 * Math.sin(w + 1), lR: 0.4 + 0.35 * Math.sin(w + 1), kL: 0.9 + 0.7 * Math.sin(w + 2), kR: 0.9 + 0.7 * Math.sin(w + 2), mouth: 2, eyes: 1, gaze: -s.dir, tilt: s.dir * 0.5 });
        break;
      }
      case 2:
        // Resigned: arms folded, eyes shut, gently rocking all the way down.
        p = pose({ rot: s.dir * 0.42 * (1 - settle) + 0.3 * Math.sin(g * 1.4 + r(1)), aL: 0.55, aR: 0.55, eL: 2.1, eR: 2.1, lL: 0.04, lR: 0.04, kL: 0.1, kR: 0.1, mouth: 0, eyes: 2 });
        break;
      case 3:
        // The swan dive.
        p = pose({ rot: s.dir * (0.42 + (Math.PI - 0.42) * smoothstep(0, 0.9, g)) + 0.08 * Math.sin(g * 5), aL: 2.95, aR: 2.95, eL: 0.05, eR: 0.05, lL: 0.03, lR: 0.03, kL: 0, kR: 0, mouth: 1, eyes: 1 });
        break;
      default:
        p = pose({
          rot: s.dir * 0.42 + s.omega * (g - settle / 2),
          aL: 1.8 + 1.15 * Math.sin(g * 7.3 + r(1)),
          aR: 1.8 + 1.15 * Math.sin(g * 6.1 + r(2)),
          eL: 0.6 * Math.sin(g * 9 + r(3)),
          eR: 0.6 * Math.sin(g * 8 + r(4)),
          lL: 0.45 + 0.42 * Math.sin(g * 5.7 + r(5)),
          lR: 0.45 + 0.42 * Math.sin(g * 6.6 + r(6)),
          kL: 0.65 + 0.6 * Math.sin(g * 7.7 + r(7)),
          kR: 0.65 + 0.6 * Math.sin(g * 6.9 + r(8)),
          mouth: 2,
          eyes: 1,
          gaze: Math.sin(g * 4 + r(9)) > 0 ? 1 : -1,
        });
    }
    p.back = who.f.upPose.back;
    p.wind = g > 0.3 ? -Math.PI / 2 + 0.25 * Math.sin(g * 11 + r(10)) : NaN;
    return mixPose(this.teeter(s, who, 1), p, smoothstep(0, 0.3, g));
  }

  /** The two people standing in a slot: one on the edge, one a step behind. */
  drawStanding(out: PixelBuffer, s: Slot, t: number): void {
    const u = (t - s.t0) / s.period;
    const k0 = Math.floor(u);
    const tau = (u - k0) * s.period;
    const left = s.period - tau;
    const edge = s.who[mod(k0 + 1, s.n)];
    const next = s.who[mod(k0 + 2, s.n)];

    const drawEdge = () => {
      // Shuffled out from the second row once the last one has gone.
      const step = smoothstep(0.25, 0.95, tau);
      const r = lerp(R_BACK, R_RIM, step) + shove(t, R_RIM, s.a) * 0.5;
      const q = project(r * s.cos, 0, Z0 + r * s.sin);
      const y = q.y - Math.sin(Math.PI * step) * 2;
      if (left < TEETER) {
        const p = this.teeter(s, edge, 1 - left / TEETER);
        const leg = legLength(edge.h);
        beginFigure();
        drawFigure(C0, C0, edge.h, edge.look, p);
        stamp(out, q.x + Math.sin(p.rot) * leg, y - Math.cos(p.rot) * leg);
        if (left < 0.7 && edge.h >= 12) alarm(out, q.x, y - edge.h - 3, left);
        return;
      }
      const whim = rand(edge.seed, Math.floor(cyc(t, 1, rand(edge.seed, 1)) * 16), 2);
      const f = left < 2.2 || whim < 0.4 ? edge.f.up : whim > 0.75 ? edge.f.chat : edge.f.idle;
      blitBaked(out, f, q.x, y - (f === edge.f.up && cyc(t, 72, rand(edge.seed, 4)) < 0.5 ? 1 : 0));
    };

    const drawNext = () => {
      // Popped up out of the press like a cork, a second after the row moved out.
      if (tau < 1.1) return;
      const k = clamp((tau - 1.1) / 0.45);
      const r = R_BACK + shove(t, R_BACK, s.a) * 0.8;
      const q = project(r * s.cos, 0, Z0 + r * s.sin);
      const sunk = next.h * 0.6 * (1 - k) * (1 - k) - Math.sin(Math.PI * k) * 2.5;
      const whim = rand(next.seed, Math.floor(cyc(t, 1, rand(next.seed, 1)) * 12), 3);
      const f = k < 1 || whim < 0.3 ? next.f.up : whim > 0.7 ? next.f.chat : next.f.idle;
      blitBaked(out, f, q.x, q.y + sunk, q.y);
    };

    if (s.sin < 0) {
      drawNext();
      drawEdge();
    } else {
      drawEdge();
      drawNext();
    }
  }

  /** Everyone currently in the air on one side of the island. */
  drawFalling(out: PixelBuffer, t: number, front: boolean): void {
    for (const s of this.slots) {
      if (s.front !== front) continue;
      const u = (t - s.t0) / s.period;
      const k0 = Math.floor(u);
      const tau = (u - k0) * s.period;
      for (let m = 0, g = tau; g < LIFE; m++, g += s.period) this.drawFaller(out, s, s.who[mod(k0 - m, s.n)], g);
    }
  }

  /** Screen position and size of a faller, or null once out of sight. Exposed for the tests. */
  where(s: Slot, who: Resident, g: number): { x: number; y: number; h: number; fade: number } | null {
    const Y = drop(g, s.pop);
    const rho = R_RIM + (s.vr * (1 - Math.exp(-1.1 * g))) / 1.1;
    const Z = Math.max(0.3, Z0 + rho * s.sin - s.vz * g);
    const q = project(rho * s.cos, Y + legLength(who.h) / s.s0, Z);
    const h = (who.h * q.s) / s.s0;
    const fade = smoothstep(-0.85, -1.85, Y);
    if (fade > 0.97 || q.y - h > H + 6 || q.x < -h || q.x > W + h) return null;
    return { x: q.x, y: q.y, h, fade };
  }

  private drawFaller(out: PixelBuffer, s: Slot, who: Resident, g: number): void {
    const q = this.where(s, who, g);
    if (!q) return;
    const { h, fade } = q;
    if (!s.front) {
      const e = h * 0.8 + 2;
      if (this.covered(q.x, q.y) && this.covered(q.x - e, q.y - e) && this.covered(q.x + e, q.y - e) && this.covered(q.x - e, q.y + e) && this.covered(q.x + e, q.y + e)) return;
    }
    // Speed lines above anyone properly under way.
    if (g > 0.7 && h >= 9) {
      const n = h > 20 ? 3 : 2;
      const fl = Math.floor(g * 10);
      for (let i = 0; i < n; i++) {
        const lx = Math.round(q.x + (i - (n - 1) / 2) * h * 0.34 + (rand(who.seed, fl, i) - 0.5) * 2);
        const top = q.y - h * (1.15 + rand(who.seed, fl, i + 9) * 0.5);
        const len = h * (0.35 + rand(who.seed, fl, i + 5) * 0.45);
        for (let d = 0; d < len; d++) out.blend(lx, top - d, P.starBlue, 0.42 * (1 - fade) * (1 - d / len));
      }
    }
    const p = this.flight(s, who, g);
    beginFigure();
    drawFigure(C0, C0, Math.min(h, 84), who.look, p);
    if (who.look.patch) book(p, h);
    stamp(out, q.x, q.y, 1, fade, P.void, mix(P.ink, P.inkVoid, smoothstep(0.15, 0.7, g)));
  }
}

/** The literary pirate does not drop his book for anything. */
function book(p: Pose, h: number): void {
  const mx = (J.lhx + J.rhx) / 2;
  const my = (J.lhy + J.rhy) / 2;
  const ux = Math.sin(p.rot);
  const uy = -Math.cos(p.rot);
  const vx = -uy;
  const vy = ux;
  const w = Math.max(2, h * 0.16);
  const t = Math.max(1.5, h * 0.11);
  const at = (a: number, b: number): [number, number] => [mx + vx * a + ux * b, my + vy * a + uy * b];
  quad([at(-w, -t), at(w, -t), at(w, t), at(-w, t)], SHIRTS[0].mid);
  quad([at(-w + 1, -t + 1), at(w - 1, -t + 1), at(w - 1, t), at(-w + 1, t)], P.paper);
  const [sx, sy] = at(0, 0);
  scratchSet(sx, sy, P.paperLo);
}

/** A comic "!" over somebody about to go. */
function alarm(out: PixelBuffer, x: number, y: number, left: number): void {
  if (Math.floor(left * 10) % 2 === 1) return;
  const xi = Math.round(x);
  const yi = Math.round(y);
  for (let d = 0; d < 4; d++) out.set(xi, yi - 2 - d, P.starGold);
  out.set(xi, yi, P.starGold);
  for (let d = -1; d < 6; d++) {
    out.set(xi - 1, yi - d, d === 1 ? P.starGold : P.ink);
    out.set(xi + 1, yi - d, d === 1 ? P.starGold : P.ink);
  }
  out.set(xi, yi - 6, P.ink);
  out.set(xi, yi + 1, P.ink);
  out.set(xi, yi - 1, P.ink);
  out.set(xi - 1, yi - 1, P.ink);
  out.set(xi + 1, yi - 1, P.ink);
}

// ── Litter ─────────────────────────────────────────────────────────────────

interface Scrap {
  a: number;
  cos: number;
  sin: number;
  n: number;
  off: number;
  front: boolean;
  /** 0 book, 1 loose page, 2 hat, 3 suitcase. */
  kind: number;
  vr: number;
  pop: number;
  vt: number;
  spin: number;
  c: Tone;
  seed: number;
}

/**
 * What the crowd drops: books and their pages (the literary pirate's haul,
 * going over the side), hats, the odd suitcase. Same flight as the people,
 * but pages flutter and take their time.
 */
export class Litter {
  private scraps: Scrap[] = [];

  constructor() {
    for (let i = 0; i < 64; i++) {
      const a = rand(i, 201) * TAU;
      const kr = rand(i, 202);
      const kind = kr < 0.3 ? 0 : kr < 0.74 ? 1 : kr < 0.9 ? 2 : 3;
      this.scraps.push({
        a,
        cos: Math.cos(a),
        sin: Math.sin(a),
        n: kind === 1 ? 2 : [2, 3, 4][Math.floor(rand(i, 203) * 3)],
        off: rand(i, 204),
        front: Math.sin(a) < TANGENT,
        kind,
        vr: 0.05 + rand(i, 205) * 0.2,
        pop: 0.1 + rand(i, 206) * 0.4,
        vt: kind === 1 ? 0.12 + rand(i, 207) * 0.07 : kind === 2 ? 0.2 : 0.32,
        spin: (rand(i, 208) - 0.5) * 9,
        c: kind === 2 ? [T.black, T.straw, SHIRTS[0], SHIRTS[6]][Math.floor(rand(i, 209) * 4)] : SHIRTS[[0, 1, 4, 6, 7, 3][Math.floor(rand(i, 209) * 6)]],
        seed: i,
      });
    }
  }

  draw(out: PixelBuffer, t: number, front: boolean): void {
    for (const s of this.scraps) {
      if (s.front !== front) continue;
      const period = LOOP / s.n;
      const g = cyc(t, s.n, s.off) * period;
      const Y = drop(g, s.pop, s.vt);
      const flutter = s.kind === 1 ? 0.05 * Math.sin(g * 2.6 + s.seed) : 0;
      const rho = R_RIM + (s.vr * (1 - Math.exp(-1.1 * g))) / 1.1;
      const q = project(rho * s.cos + flutter, Y + 0.05, Z0 + rho * s.sin);
      // Gone into the dark (or simply out of sight) before its cycle comes round again.
      const fade = Math.max(smoothstep(-0.85, -1.85, Y), smoothstep(period - 1.6, period - 0.2, g));
      if (fade > 0.97 || q.y > H + 10) continue;
      const rot = s.spin * g + s.seed;
      const ux = Math.sin(rot);
      const uy = -Math.cos(rot);
      const k = q.s * 0.68;
      const at = (a: number, b: number): [number, number] => [C0 + (-uy * a + ux * b) * k, C0 + (ux * a + uy * b) * k];
      beginFigure();
      if (s.kind === 0) {
        quad([at(-0.02, -0.027), at(0.02, -0.027), at(0.02, 0.027), at(-0.02, 0.027)], s.c.mid);
        quad([at(-0.012, -0.027), at(0.02, -0.027), at(0.02, -0.017), at(-0.012, -0.017)], P.paper);
        quad([at(-0.02, -0.027), at(-0.012, -0.027), at(-0.012, 0.027), at(-0.02, 0.027)], s.c.lo);
      } else if (s.kind === 1) {
        // A page turning over as it falls: its width breathes.
        const w = 0.017 * (0.25 + 0.75 * Math.abs(Math.cos(g * 4.3 + s.seed)));
        quad([at(-w, -0.023), at(w, -0.023), at(w, 0.023), at(-w, 0.023)], Math.cos(g * 4.3 + s.seed) > 0 ? P.paper : P.paperLo);
      } else if (s.kind === 2) {
        quad([at(-0.03, -0.006), at(0.03, -0.006), at(0.03, 0.004), at(-0.03, 0.004)], s.c.mid);
        quad([at(-0.016, 0), at(0.016, 0), at(0.013, 0.026), at(-0.013, 0.026)], s.c.mid);
        quad([at(-0.016, 0.003), at(0.016, 0.003), at(0.015, 0.009), at(-0.015, 0.009)], s.c.lo);
      } else {
        quad([at(-0.034, -0.022), at(0.034, -0.022), at(0.034, 0.022), at(-0.034, 0.022)], T.straw.lo);
        quad([at(-0.034, -0.004), at(0.034, -0.004), at(0.034, 0.003), at(-0.034, 0.003)], P.hullLo);
        quad([at(-0.01, 0.022), at(0.01, 0.022), at(0.01, 0.032), at(-0.01, 0.032)], P.hullLo);
      }
      stamp(out, q.x, q.y, 1, fade, P.void, mix(P.ink, P.inkVoid, smoothstep(0.15, 0.7, g)));
    }
  }
}
