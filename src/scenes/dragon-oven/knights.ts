import type { PixelBuffer } from '../../engine/buffer';
import { type Color, mix, type Ramp } from '../../engine/color';
import { bump, clamp, lerp, smoothstep, track } from '../../engine/math';
import { Sprite } from '../../engine/pen';
import { rand } from '../../engine/rng';
import { drawSmoke } from '../../fx/smoke';
import { BELLY, KNIGHTS } from './layout';
import { P, RAMPS } from './palette';
import { clock, cyc, local, OFFER, osc, since, wrapTime } from './timing';

type XY = readonly [number, number];

/** Rotate (x, y) about (px, py). */
function rotate(x: number, y: number, px: number, py: number, a: number): [number, number] {
  const c = Math.cos(a);
  const s = Math.sin(a);
  const dx = x - px;
  const dy = y - py;
  return [px + dx * c - dy * s, py + dx * s + dy * c];
}

/** Interpolate between frame points by an eased keyframe track of indices. */
function path(keys: ReadonlyArray<readonly [number, number]>, pts: readonly XY[], t: number): [number, number] {
  const f = track(keys, t);
  const i = Math.min(pts.length - 2, Math.floor(f));
  const k = f - i;
  return [lerp(pts[i][0], pts[i + 1][0], k), lerp(pts[i][1], pts[i + 1][1], k)];
}

export type Marsh = 'none' | 'raw' | 'fire' | 'char';

export interface Plan {
  /** Stick tip in frame coords (where the marshmallow sits). */
  tip: [number, number];
  /** How cooked: 0 white … 1 deep gold; 'char' overrides. */
  toast: number;
  marsh: Marsh;
  /** Upper-body lean (radians; + leans back, away from the fire). */
  lean: number;
  /** Head turn toward the camera (0..1) and nod (px). */
  look: number;
  nod: number;
  /** Lifted visor / open mouth, for eating or blowing. */
  mouth: number;
  /** Little hop (px). */
  hop: number;
}

export interface KnightStyle {
  cape: Ramp;
  plume: Ramp | null;
  /** Bare-headed knights show hair and beard; their helmet sits in the snow. */
  helmet: boolean;
  /** Seated on something rather than kneeling. */
  seated: boolean;
  /** Scale (the squire is smaller). */
  size: number;
  /** Armour: plate or the squire's padded gambeson. */
  plate: boolean;
}

/**
 * A knight seen from behind, toasting a marshmallow on a long stick. Authored
 * facing right (toward the hearth) and mirrored for the knights on the right.
 */
export class Knight {
  private s: Sprite;
  constructor(
    readonly x: number,
    readonly y: number,
    readonly flip: boolean,
    readonly style: KnightStyle,
    readonly plan: (t: number) => Plan,
  ) {
    this.s = new Sprite(112, 116, 56, 104);
  }

  /** Frame position of a local point. */
  private F(lx: number, ly: number, hop = 0): [number, number] {
    const k = this.style.size;
    return [this.x + (this.flip ? -lx : lx) * k, this.y + ly * k - hop];
  }

  /** Where the near hand grips the stick, in local coords (before lean). */
  private grip(pl: Plan): [number, number] {
    // Aim the forearm along the stick: grip on the line toward the tip.
    const sh = this.style.seated ? [8, -30] : [8, -34];
    const [fx, fy] = this.F(sh[0], sh[1], pl.hop);
    let dx = pl.tip[0] - fx;
    const dy = pl.tip[1] - fy;
    if (this.flip) dx = -dx;
    const l = Math.hypot(dx, dy) || 1;
    const reach = 10;
    return [sh[0] + (dx / l) * reach, sh[1] + (dy / l) * reach];
  }

  drawShadow(out: PixelBuffer): void {
    const k = this.style.size;
    const rx = Math.round(22 * k);
    for (let x = -rx; x <= rx; x++)
      for (let y = -4; y <= 4; y++) {
        const q = (x * x) / (rx * rx) + (y * y) / 16;
        if (q > 1) continue;
        out.blend(this.x + x + (this.flip ? 5 : -5) * k, this.y + y + 1, P.snowDeep, 0.5 * (1 - q * 0.5));
      }
  }

  draw(out: PixelBuffer, t: number, heat: number): void {
    const pl = this.plan(t);
    const st = this.style;
    const pen = this.s.begin(this.flip);
    const k = st.size;
    // Draw at unit size into the sprite, then scale by drawing positions only: the squire is authored small.
    const S = (v: number) => v * k;
    const g = this.grip(pl);
    const hip: XY = st.seated ? [0, -14] : [0, -17];
    const R = (x: number, y: number) => rotate(x, y, hip[0], hip[1], -pl.lean);
    const steel = st.plate ? RAMPS.steel : RAMPS.leather;
    const dark = st.plate ? RAMPS.steelDark : RAMPS.wood;
    const hop = pl.hop;
    const py = (v: number) => S(v) - hop;
    const px = (v: number) => S(v);

    // ── Legs ──
    if (st.seated) {
      // Sitting: thighs forward, shins down, feet planted.
      pen.limb(px(0), py(-12), px(14), py(-10), S(4.6), S(4), dark);
      pen.limb(px(14), py(-10), px(17), py(-1), S(3.4), S(2.8), steel);
      pen.ellipse(px(19), py(-1), S(4), S(2), dark);
      pen.limb(px(-2), py(-12), px(10), py(-8), S(4.4), S(4), steel);
      pen.limb(px(10), py(-8), px(12), py(0), S(3.2), S(2.8), steel);
      pen.ellipse(px(14), py(0), S(4), S(2), dark);
    } else {
      // Kneeling on the near knee, far foot planted ahead.
      pen.limb(px(13), py(-13), px(14), py(-2), S(3), S(2.6), dark);
      pen.ellipse(px(16), py(-1), S(4), S(2), dark);
      pen.limb(px(3), py(-17), px(13), py(-13), S(4.4), S(3.6), dark);
      pen.limb(px(-3), py(-2), px(-15), py(-2), S(3.2), S(2.4), steel);
      pen.ellipse(px(-18), py(-2), S(3.4), S(2), dark);
      pen.limb(px(-2), py(-4), px(1), py(-16), S(4), S(4.6), steel);
      // Poleyn (knee cop).
      pen.ellipse(px(-2), py(-4), S(3), S(2.4), steel);
    }

    // ── Sword at the hip, scabbard trailing behind. ──
    const [sx0, sy0] = R(-4, hip[1] + 2);
    pen.limb(px(sx0), py(sy0), px(sx0 - 14), py(sy0 + 13), S(1.4), S(1.2), RAMPS.leather);
    pen.limb(px(sx0 + 1), py(sy0 - 1), px(sx0 + 4), py(sy0 - 5), S(1), S(1), RAMPS.gold);

    // ── Torso: back plate under a cape. ──
    const sh: XY = st.seated ? [2, -30] : [2, -34];
    const [shx, shy] = R(sh[0], sh[1]);
    const [hx, hy] = R(hip[0], hip[1]);
    pen.ellipse(px((shx + hx) / 2), py((shy + hy) / 2), S(8), S(10), steel);
    // Cape: hangs from the shoulders down past the hips, draped toward the back.
    const capeSway = Math.sin(cyc(t, 4) * Math.PI * 2 + this.x) * 0.6;
    pen.poly(
      [
        [px(shx - 7), py(shy - 1)],
        [px(shx + 6), py(shy - 2)],
        [px(hx + 4), py(hy + 6)],
        [px(hx - 4 + capeSway), py(hy + 12)],
        [px(hx - 12 + capeSway), py(hy + 9)],
      ],
      st.cape,
      { light: [1, -1] },
    );
    // A stripe of heraldry down the cape.
    pen.line(px(shx - 1), py(shy + 1), px(hx - 5 + capeSway), py(hy + 10), st.cape.hi);
    // Belt.
    pen.limb(px(hx - 7), py(hy - 1), px(hx + 6), py(hy - 2), S(1.2), S(1.2), RAMPS.leather);

    // ── Far arm (mostly hidden), then pauldrons. ──
    const [gx, gy] = R(g[0], g[1]);
    pen.limb(px(shx + 7), py(shy + 2), px(gx + 2), py(gy + 2), S(2.4), S(2), dark);
    pen.ellipse(px(shx - 6), py(shy + 1), S(4.4), S(3.6), steel);
    pen.ellipse(px(shx + 7), py(shy + 1), S(4), S(3.4), steel);

    // ── Head ──
    const [nx, ny] = R(sh[0] + 1, sh[1] - 6);
    const hdx = nx + pl.look * 2;
    const hdy = ny + pl.nod;
    if (st.helmet) {
      // A great helm, round-topped, seen from behind with the visor slot on the fire side.
      // (The squire wears a kettle hat with a broad brim.)
      pen.ellipse(px(hdx), py(hdy), S(6), S(6.6), RAMPS.steel);
      pen.limb(px(hdx - 2), py(hdy + 5), px(hdx + 4), py(hdy + 5), S(2.6), S(2.6), st.plate ? dark : RAMPS.steelDark);
      if (!st.plate) pen.ellipse(px(hdx), py(hdy - 1), S(9), S(2.2), RAMPS.steel);
      // Visor slit (or a lifted visor while eating/blowing).
      if (pl.mouth > 0.5) {
        pen.limb(px(hdx + 3), py(hdy - 2), px(hdx + 7), py(hdy - 6), S(1.6), S(1.4), dark);
        pen.px(px(hdx + 5), py(hdy + 1), P.skin);
        pen.px(px(hdx + 5), py(hdy + 2), mix(P.skin, P.ink, 0.4));
      } else {
        pen.line(px(hdx + 2), py(hdy - 1), px(hdx + 6), py(hdy - 1), P.visor);
        pen.px(px(hdx + 6), py(hdy), P.visor);
      }
      // Crest ridge and plume.
      pen.line(px(hdx - 5), py(hdy - 2), px(hdx + 1), py(hdy - 6), RAMPS.steel.hi);
      if (st.plume) {
        const sw = osc(t, 8, this.x / 97) * 1.2;
        pen.stroke(
          [
            [px(hdx), py(hdy - 6), S(2.2)],
            [px(hdx - 6), py(hdy - 9 + sw * 0.5), S(2.6)],
            [px(hdx - 13), py(hdy - 6 + sw), S(1.8)],
            [px(hdx - 16), py(hdy - 1 + sw), S(0.8)],
          ],
          st.plume,
        );
      }
    } else {
      // Bare head: tousled hair, ear, beard edge on the fire side.
      pen.ellipse(px(hdx), py(hdy), S(5.4), S(6), RAMPS.leather);
      pen.ellipse(px(hdx + 4), py(hdy + 1), S(2.4), S(3.2), { lo: mix(P.skin, P.ink, 0.3), mid: P.skin, hi: mix(P.skin, P.orb, 0.3) });
      pen.ellipse(px(hdx + 4), py(hdy + 5 + pl.mouth), S(3), S(2.6), { lo: mix(P.beard, P.ink, 0.35), mid: P.beard, hi: mix(P.beard, P.flame, 0.3) });
      pen.px(px(hdx + 1), py(hdy), mix(P.skin, P.ink, 0.35));
      for (let i = -4; i <= 2; i += 2) pen.px(px(hdx + i), py(hdy - 6), RAMPS.leather.hi);
    }

    // ── Near arm, reaching along the stick. ──
    // Elbows tucked low: holding a stick, not aiming a crossbow.
    const [ex, ey] = R((shx + g[0]) / 2 - 2, (shy + g[1]) / 2 + 5);
    pen.limb(px(shx - 3), py(shy + 2), px(ex), py(ey), S(2.8), S(2.6), steel);
    pen.limb(px(ex), py(ey), px(gx), py(gy), S(2.6), S(2.2), steel);
    pen.ellipse(px(gx), py(gy), S(2.2), S(2), dark);

    // Snow settled on the shoulders and helm.
    pen.px(px(shx - 7), py(shy - 3), P.snowHi);
    pen.px(px(shx - 6), py(shy - 3), P.snowHi);
    pen.px(px(shx - 5), py(shy - 3), P.snow);
    if (st.helmet) {
      pen.px(px(hdx - 1), py(hdy - 7), P.snowHi);
      pen.px(px(hdx), py(hdy - 7), P.snowHi);
    }

    const rimK = clamp(0.35 + 0.25 * heat);
    this.s.finish({ ink: P.ink, rimColor: P.glow, rimDir: [1, -1], rimK });
    this.s.drawTo(out, this.x, this.y);

    // ── The stick and marshmallow, in frame space. ──
    const [hfx, hfy] = this.F(gx, gy, hop);
    this.drawStick(out, t, hfx, hfy, pl);
  }

  private drawStick(out: PixelBuffer, t: number, hx: number, hy: number, pl: Plan): void {
    const [tx, ty] = pl.tip;
    const dx = tx - hx;
    const dy = ty - hy;
    const len = Math.hypot(dx, dy) || 1;
    // The butt pokes out behind the hand.
    const bx = hx - (dx / len) * 6;
    const by = hy - (dy / len) * 6;
    const n = Math.ceil(len + 6);
    for (let i = 0; i <= n; i++) {
      const k = i / n;
      const x = Math.round(lerp(bx, tx, k));
      const y = Math.round(lerp(by, ty, k));
      // Lit warmer as it nears the coals.
      const near = clamp(1 - Math.hypot(x - BELLY.x, y - BELLY.y) / 90);
      out.set(x, y, mix(P.stick, P.stickLit, near));
    }
    this.drawMarsh(out, t, tx, ty, pl);
  }

  private drawMarsh(out: PixelBuffer, t: number, x: number, y: number, pl: Plan): void {
    if (pl.marsh === 'none') return;
    x = Math.round(x);
    y = Math.round(y);
    const turn = Math.floor(cyc(t, 16, rand(this.x)) * 4);
    let body: Color;
    let side: Color;
    if (pl.marsh === 'char') {
      body = P.char;
      side = mix(P.char, P.ink, 0.5);
    } else {
      // Never darker than a good golden brown: these knights know what they're doing.
      const k = clamp(pl.toast) * 0.8;
      body = k < 0.5 ? mix(P.marsh, P.toast, k * 2) : mix(P.toast, P.toastDeep, (k - 0.5) * 2);
      side = mix(body, P.toastDeep, 0.25 + k * 0.4);
    }
    const edge = mix(body, P.ink, 0.65);
    // A plump 6×5 pillow with an inked edge, the toasted face turning with the stick.
    for (let j = -3; j <= 2; j++)
      for (let i = -3; i <= 3; i++) {
        const corner = (i === -3 || i === 3) && (j === -3 || j === 2);
        if (corner) continue;
        const rim = i === -3 || i === 3 || j === -3 || j === 2;
        const toastedSide = (i + 3 + turn * 2) % 7 < 3;
        out.set(x + i, y + j, rim ? edge : toastedSide ? side : body);
      }
    if (pl.marsh !== 'char') {
      // A soft highlight on top, and the fire's glow on the underside.
      out.set(x - 1 + (turn % 2), y - 2, mix(body, P.orb, 0.7));
      out.set(x + (turn % 2), y - 2, mix(body, P.orb, 0.5));
      out.set(x - 1, y + 1, mix(body, P.glow, 0.35));
      out.set(x + 1, y + 1, mix(body, P.glow, 0.35));
    } else if ((cyc(t, 32, 0.3) * 4) % 1 < 0.5) out.set(x, y - 1, P.fire3);
    if (pl.marsh === 'fire') this.drawFlame(out, t, x, y - 1);
  }

  private drawFlame(out: PixelBuffer, t: number, x: number, y: number): void {
    const f = Math.floor(cyc(t, 160) * 4);
    const h = [8, 11, 9, 12][f];
    for (let j = 0; j < h; j++) {
      const w = Math.max(0, Math.round((1 - j / h) * 3.2));
      const sway = Math.round(Math.sin(j * 0.9 + f) * 0.8);
      for (let i = -w; i <= w; i++) {
        const core = Math.abs(i) < w * 0.5 && j < h * 0.6;
        out.set(x + i + sway, y - 2 - j, core ? P.fire6 : j > h * 0.6 ? P.fire3 : P.fire4);
      }
    }
  }
}

/* ────────────────────────────────────────────────────────────────────────
 * The four knights' choreography. Each plan is a pure function of loop time.
 * ──────────────────────────────────────────────────────────────────────── */

/** A fixed point to toast at, with a lazy turning wobble. */
function toasting(t: number, at: XY, seed: number): [number, number] {
  return [at[0] + Math.round(osc(t, 8, seed) * 1.2), at[1] + Math.round(osc(t, 6, seed + 0.3) * 0.8)];
}

/** Startle reaction to the flare: a quick lean back that settles. */
function startle(t: number, amount: number): number {
  const d = since(t, OFFER.flare);
  return d < 2.5 ? amount * Math.exp(-d * 1.6) * Math.min(1, d / 0.12) : 0;
}

const OFFER_FIRE: XY = [362, 266];
const OFFER_UP: XY = [198, 204];
const OFFER_REST: XY = [276, 292];
const OFFER_LOAD: XY = [240, 300];

export function offererPlan(t: number): Plan {
  const tt = wrapTime(t);
  const pts: XY[] = [toasting(t, OFFER_FIRE, 0.1), OFFER_UP, OFFER_REST, OFFER_LOAD, OFFER_FIRE];
  // 0 fire → 1 held up → 2 lowered → 3 reloading → 4 back in the fire.
  const keys: Array<[number, number]> = [
    [0, 0],
    [OFFER.reach - 1, 0],
    [OFFER.reach + 1.4, 1],
    [OFFER.snap + 0.3, 1],
    [OFFER.snap + 1.6, 2],
    [22, 2],
    [23, 3],
    [24.4, 3],
    [26, 4],
    [32, 4],
  ];
  let tip = path(keys, pts, tt);
  if (tt > 26) tip = toasting(t, OFFER_FIRE, 0.1);
  // A nervous tremble while the dragon looms.
  if (tt > OFFER.reach + 1.4 && tt < OFFER.snap) tip = [tip[0] + Math.round(osc(t, 96) * 0.6), tip[1]];
  const eaten = tt >= OFFER.snap - 0.05 && tt < 23.7;
  const toast = clamp(since(t, 26) / 17);
  return {
    tip,
    toast,
    marsh: eaten ? 'none' : 'raw',
    lean: smoothstep(OFFER.reach, OFFER.reach + 1.5, tt) * (1 - smoothstep(OFFER.snap + 0.5, OFFER.snap + 2, tt)) * 0.18 + startle(t, 0.25),
    look: 0,
    nod: 0,
    mouth: 0,
    hop: Math.round(startle(t, 2)),
  };
}

const SIT_FIRE: XY = [380, 280];
export function sitterPlan(t: number): Plan {
  const u = local(t, 2); // 16 s cycle
  const face: XY = [KNIGHTS.sitter.x + 15, KNIGHTS.sitter.y - 46];
  const load: XY = [KNIGHTS.sitter.x + 36, KNIGHTS.sitter.y - 30];
  const pts: XY[] = [toasting(t, SIT_FIRE, 0.6), face, load, SIT_FIRE];
  const keys: Array<[number, number]> = [
    [0, 0],
    [9, 0],
    [10.4, 1],
    [12, 1],
    [12.8, 2],
    [13.8, 2],
    [15.4, 3],
    [16, 3],
  ];
  let tip = path(keys, pts, u);
  if (u > 15.4 || u < 9) tip = toasting(t, SIT_FIRE, 0.6);
  const eating = u > 10.4 && u < 12;
  const eaten = u > 11 && u < 13.4;
  const chew = eating ? Math.round(bump(((u - 10.4) * 3) % 1)) : 0;
  return {
    tip,
    toast: clamp(((u + 2) % 16) / 10),
    marsh: eaten ? 'none' : 'raw',
    lean: startle(t, 0.2) + (eating ? -0.08 : 0),
    look: eating ? 0.5 : 0,
    nod: 0,
    mouth: chew,
    hop: 0,
  };
}

const BURN_FIRE: XY = [430, 268];
export function burnerPlan(t: number): Plan {
  const tt = wrapTime(t);
  const H = KNIGHTS.burner;
  const up: XY = [H.x - 18, H.y - 128];
  const blow: XY = [H.x - 28, H.y - 64];
  const pts: XY[] = [BURN_FIRE, up, blow, [H.x - 19, H.y - 58], [H.x - 38, H.y - 30], BURN_FIRE];
  const keys: Array<[number, number]> = [
    [0, 0],
    [7.6, 0],
    [8.3, 1],
    [10.2, 1],
    [10.8, 2],
    [12, 2],
    [12.8, 3],
    [14.6, 3],
    [15.4, 4],
    [16.8, 4],
    [18.4, 5],
    [32, 5],
  ];
  let tip = path(keys, pts, tt);
  if (tt < 7.6 || tt > 18.4) tip = toasting(t, BURN_FIRE, 0.35);
  // Waving the flaming marshmallow about in a panic.
  if (tt > 8.3 && tt < 10.4) {
    const w = smoothstep(8.3, 8.6, tt) * (1 - smoothstep(10, 10.4, tt));
    tip = [tip[0] + Math.round(Math.sin(cyc(t, 40) * Math.PI * 2) * 14 * w), tip[1] + Math.round(Math.cos(cyc(t, 40) * Math.PI * 4) * 4 * w)];
  }
  let marsh: Marsh = 'raw';
  if (tt >= 7.5 && tt < 11.4) marsh = 'fire';
  else if (tt >= 11.4 && tt < 14.2) marsh = 'char';
  else if (tt >= 14.2 && tt < 16.2) marsh = 'none';
  const blowing = tt > 10.8 && tt < 11.6;
  const eating = tt > 12.8 && tt < 14.4;
  return {
    tip,
    toast: clamp(since(t, 18.4) / 18),
    marsh,
    lean: smoothstep(7.5, 7.9, tt) * (1 - smoothstep(10.2, 10.8, tt)) * 0.22 + startle(t, 0.22),
    look: tt > 8 && tt < 14.6 ? 0.6 : 0,
    nod: blowing ? 1 : 0,
    mouth: blowing || eating ? 1 : 0,
    hop: Math.round(bump(clamp((tt - 7.55) / 0.6)) * 3),
  };
}

const SQUIRE_FIRE: XY = [440, 282];
export function squirePlan(t: number): Plan {
  const wake = since(t, OFFER.flare);
  const awake = wake < 4 ? 1 - smoothstep(2.5, 4, wake) : 0;
  // Dozing: the stick sags and the head nods, slowly.
  const doze = 1 - awake;
  const nod = doze * (1.5 + osc(t, 8, 0.2) * 1.5);
  const sag = doze * (3 + osc(t, 4, 0.1) * 2);
  const jolt = wake < 0.6 ? Math.round((1 - wake / 0.6) * 12) : 0;
  return {
    tip: [SQUIRE_FIRE[0], SQUIRE_FIRE[1] + Math.round(sag) - jolt],
    toast: 1,
    marsh: 'char',
    lean: doze * 0.12 - startle(t, 0.15),
    look: awake,
    nod: Math.round(nod),
    mouth: 0,
    hop: wake < 0.5 ? Math.round(bump(wake / 0.5) * 4) : 0,
  };
}

export function makeKnights(): Knight[] {
  const K = KNIGHTS;
  return [
    new Knight(K.offerer.x, K.offerer.y, false, { cape: RAMPS.crimson, plume: RAMPS.plumeWhite, helmet: true, seated: false, size: 1.45, plate: true }, offererPlan),
    new Knight(K.sitter.x, K.sitter.y, false, { cape: RAMPS.cobalt, plume: null, helmet: false, seated: true, size: 1.45, plate: true }, sitterPlan),
    new Knight(K.burner.x, K.burner.y, true, { cape: RAMPS.forest, plume: RAMPS.plume, helmet: true, seated: false, size: 1.45, plate: true }, burnerPlan),
    new Knight(K.squire.x, K.squire.y, true, { cape: RAMPS.gold, plume: null, helmet: true, seated: true, size: 1.15, plate: false }, squirePlan),
  ];
}

/** The burner's breath on the flame, the squire's Zzz and startled "!". */
export function drawKnightFx(out: PixelBuffer, t: number): void {
  const tt = wrapTime(t);
  const B = KNIGHTS.burner;
  if (tt > 10.8 && tt < 11.7) {
    const k = (tt - 10.8) / 0.9;
    for (let i = 0; i < 3; i++) {
      const d = (k * 3 + i * 0.33) % 1;
      out.blend(B.x - 14 - d * 10, B.y - 60 - d * 3, P.steam, 0.75 * (1 - d));
      out.blend(B.x - 14 - d * 10, B.y - 61 - d * 3, P.steam, 0.5 * (1 - d));
    }
  }
  // Smoke off the blown-out marshmallow.
  if (tt > 11.3 && tt < 14) {
    const pl = burnerPlan(t);
    const a = 0.55 * (1 - smoothstep(12.5, 14, tt));
    drawSmoke(out, clock, t, pl.tip[0], pl.tip[1] - 2, { puffs: 5, cycles: 32, rise: 16, drift: -6, r0: 0.6, r1: 2.4, color: P.smoke, alpha: a, seed: 8 });
  }
  // The squire's snores, and the jolt.
  const S = KNIGHTS.squire;
  const wake = since(t, OFFER.flare);
  const dozing = wake > 4.5 || wake < 0;
  const hx = S.x - 4;
  const hy = S.y - 48;
  if (dozing) {
    for (let i = 0; i < 3; i++) {
      const p = cyc(t, 8, i / 3);
      // Fade in with the doze after waking.
      const a = Math.sin(p * Math.PI) * smoothstep(4.5, 6, wake < 0 ? 99 : wake);
      if (a < 0.1) continue;
      drawZ(out, Math.round(hx - 6 - p * 8 + Math.sin(p * 6) * 2), Math.round(hy - 6 - p * 22), p > 0.6 ? 5 : p > 0.3 ? 4 : 3, Math.min(1, a * 1.3));
    }
  }
  if (wake < 1.6) {
    const a = 1 - smoothstep(1, 1.6, wake);
    const yy = hy - 10 - Math.round(Math.min(1, wake / 0.15) * 3);
    for (let j = 0; j < 4; j++) out.blend(hx, yy + j, P.orb, a);
    out.blend(hx, yy + 5, P.orb, a);
  }
}

function drawZ(out: PixelBuffer, x: number, y: number, s: number, a: number): void {
  // An inked "z" so it reads against both the snow and the dragon.
  const pts: Array<[number, number]> = [];
  for (let i = 0; i < s; i++) pts.push([x + i, y], [x + i, y + s - 1], [x + s - 1 - i, y + i]);
  for (const [px, py] of pts) {
    out.blend(px + 1, py + 1, P.ink, a * 0.5);
  }
  for (const [px, py] of pts) out.blend(px, py, P.zzz, a);
}
