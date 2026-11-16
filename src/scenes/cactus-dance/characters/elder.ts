import type { PixelBuffer } from '../../../engine/buffer';
import { mix } from '../../../engine/color';
import { clamp, lerp, smoothstep, track, TAU } from '../../../engine/math';
import { Sprite } from '../../../engine/pen';
import { rand } from '../../../engine/rng';
import { dot } from '../halftone';
import { W } from '../layout';
import { P, RAMPS } from '../palette';
import { beats, local } from '../timing';
import { column, face, shadow, SUNWARD, tube } from './kit';

/** The elder's routine, in seconds of a 16 s cycle (twice a loop). */
const AT = {
  bendIn: [0, 1.0],
  pour: [1.3, 3.0],
  bendOut: [3.2, 4.2],
  toast: [4.2, 5.4],
  drink: [5.4, 8.0],
  hiccups: [9.0, 10.2],
  swirl: [10.6, 11.6],
  fling: [11.6, 12.0],
} as const;

/**
 * Don Barbas, an old-man cactus shaggy with white hair, keeper of the cask
 * of colonche (prickly-pear wine). He fills his cup, toasts the band,
 * drinks it to the lees, hiccups, flings the dregs out onto the sand and
 * conducts the music with his empty cup till it's time for another.
 */
export class Elder {
  private s = new Sprite(76, 70, 30, 62);
  private cask = new Sprite(36, 36, 18, 30);

  constructor(
    readonly x: number,
    readonly y: number,
    readonly caskX: number,
    readonly caskY: number,
  ) {}

  /** The spigot, in screen coordinates. */
  private get spigot() {
    return { x: this.caskX + 10, y: this.caskY - 6 };
  }

  drawShadow(out: PixelBuffer): void {
    shadow(out, this.x - 1, this.y + 1, 10, 3, 0.85);
    shadow(out, this.caskX + 1, this.caskY + 1, 11, 3.2, 0.85);
  }

  /** The cask, with its spigot and the puddle of lees beneath. Drawn behind the elder. */
  drawCask(out: PixelBuffer, t: number): void {
    const u = local(t, 2);
    const pen = this.cask.begin(false);
    // Body: bulging staves between iron hoops.
    for (let y = -20; y <= 0; y++) {
      const f = (y + 20) / 20;
      const hw = 7.5 + 1.6 * Math.sin(Math.PI * f);
      for (let x = Math.ceil(-hw); x <= Math.floor(hw); x++) {
        const n = x / hw;
        let c = n > 0.45 ? RAMPS.stave.hi : n < -0.5 ? RAMPS.stave.lo : RAMPS.stave.mid;
        if ((x + 20) % 3 === 0) c = mix(c, RAMPS.woodDark.lo, 0.35);
        if (y === -17 || y === -16 || y === -3 || y === -2) c = n > 0.4 ? RAMPS.iron.hi : RAMPS.iron.mid;
        pen.px(x, y, c);
      }
    }
    // The lid.
    pen.ellipse(0, -20.5, 7.5, 2, RAMPS.wood, { ...SUNWARD, ink: false });
    // A prickly pear painted on the side, Art Brut style: a green blob with fruit.
    pen.ellipse(-1, -10, 3, 3.6, RAMPS.pear, { ink: false });
    pen.ellipse(-3.5, -14, 1.8, 2.2, RAMPS.pear, { ink: false });
    pen.px(-2, -11, P.white);
    pen.px(0, -9, P.white);
    pen.px(-4, -16, P.tuna);
    pen.px(-1, -14, P.tuna);
    pen.px(1, -13, P.tuna);
    this.cask.finish({ ink: P.ink });
    // Spigot: a brass tap whose handle turns upright while it runs.
    const open = smoothstep(AT.pour[0] - 0.3, AT.pour[0], u) * (1 - smoothstep(AT.pour[1], AT.pour[1] + 0.3, u));
    pen.px(9, -6, P.gold);
    pen.px(10, -6, P.gold);
    pen.px(11, -5, mix(P.gold, P.ink, 0.3));
    pen.px(10, -7 - Math.round(open), P.gold);
    pen.px(10, -8 - Math.round(open), open > 0.5 ? P.gold : P.ink);
    this.cask.drawTo(out, this.caskX, this.caskY);

    // The puddle of lees, where the tap has always dripped.
    const px = this.spigot.x + 1;
    const py = this.caskY + 2;
    for (let y = py - 1; y <= py + 1; y++)
      for (let x = px - 4; x <= px + 4; x++) {
        const d = Math.hypot((x - px) / 4.5, (y - py) / 1.6);
        if (d < 1) out.set(x, y, d < 0.5 ? P.dregs : mix(P.dregs, P.sandShadow, 0.5));
      }
    // One slow drip.
    const dp = local(t, 8) / 4;
    if (dp > 0.6 && dp < 0.95) {
      const k = (dp - 0.6) / 0.35;
      const yy = this.spigot.y + 2 + k * k * 9;
      out.set(this.spigot.x + 1, Math.round(yy), P.wine);
    }
  }

  draw(out: PixelBuffer, t: number): void {
    const u = local(t, 2);
    const b = beats(t);
    const pen = this.s.begin(true);
    const sp = this.spigot;
    // Authoring space faces +x (toward the cask); the pen mirrors it to face left.
    const spX = this.x - sp.x;
    const spY = sp.y - this.y;

    const bend = track([[0, 0], [1.0, 1], [3.2, 1], [4.2, 0], [16, 0]], u);
    const headBack = track([[5.4, 0], [6.0, 1], [7.6, 1], [8.0, 0], [16, 0]], u);
    const hic = [AT.hiccups[0], AT.hiccups[1]].reduce((m, h) => Math.max(m, Math.exp(-((u - h) ** 2) / 0.004)), 0);
    const conduct = smoothstep(12.2, 12.8, u) * (1 - smoothstep(15.6, 16, u));
    const sway = Math.sin(TAU * (b / 8)) * 1.2 * (1 - bend) + Math.sin(Math.PI * b) * conduct * 0.6;

    const hipY = -9 - hic * 2;
    const height = 28;
    const lean = bend * 9 - headBack * 2.5 + sway;
    const topX = lean;
    const topY = hipY - height + bend * 3;
    const r = 7;

    // Hand target through the routine.
    const rest = { x: 9, y: hipY - 10 };
    const tap = { x: spX - 1, y: spY + 6 };
    const high = { x: 12, y: topY - 8 };
    const mouth = { x: topX + 6, y: topY + 9 };
    const swirlA = TAU * 3 * clamp((u - AT.swirl[0]) / (AT.swirl[1] - AT.swirl[0]));
    const swirl = { x: 12 + Math.cos(swirlA) * 2, y: hipY - 12 + Math.sin(swirlA) * 1.2 };
    const fling = { x: -6, y: topY + 4 };
    const beat = { x: 11, y: hipY - 16 - Math.abs(Math.sin(Math.PI * b)) * 4 };
    const key = (k: { x: number; y: number }[], ts: number[]) => ({
      x: track(ts.map((tt, i) => [tt, k[i].x] as const), u),
      y: track(ts.map((tt, i) => [tt, k[i].y] as const), u),
    });
    let hand = key(
      [rest, tap, tap, rest, high, high, mouth, mouth, rest, rest, swirl, fling, rest, rest],
      [0, 1.0, 3.1, 4.0, 4.6, 5.3, 6.0, 7.7, 8.4, 10.6, 10.65, 11.85, 12.6, 16],
    );
    if (u >= AT.swirl[0] && u < AT.swirl[1]) hand = swirl;
    if (conduct > 0) hand = { x: lerp(hand.x, beat.x, conduct), y: lerp(hand.y, beat.y, conduct) };
    const cupTilt = track([[5.6, 0], [6.4, 1.1], [7.5, 1.5], [8.0, 0], [11.6, 0], [11.8, -2.2], [12.3, 0], [16, 0]], u);
    const fill = track([[1.3, 0], [3.0, 1], [5.6, 1], [7.8, 0.18], [11.6, 0.18], [11.8, 0], [16, 0]], u);

    // Legs.
    tube(pen, [[-2.5, hipY, 2.6], [-3, -1, 2.4]], RAMPS.elder);
    tube(pen, [[2.5, hipY, 2.6], [3, -1, 2.4]], RAMPS.elder);
    // The far arm hangs on his hip.
    tube(pen, [[topX * 0.5 - 6, hipY - 14, 2.4], [-9, hipY - 8, 2.2], [-6, hipY - 4, 2.2]], RAMPS.elder);

    column(pen, { x0: 0, y0: hipY + 2, x1: topX, y1: topY, r, ramp: RAMPS.elder, ribs: 10, areole: false });
    this.hair(pen, topX, topY, hipY, r, u);

    // Face: squinting, a red nose, brows like snowdrifts, hiding in the beard.
    const fx = topX + 3;
    const fy = topY + 5;
    const happy = u > AT.toast[0] && u < AT.drink[1] + 0.6;
    face(pen, fx, fy, { mouth: headBack > 0.5 ? 0.4 : 0, happy: happy || headBack > 0.3, blink: !happy && (u % 5.3) < 0.15, span: 5 });
    for (let i = -1; i <= 6; i++) pen.px(Math.round(fx - 4 + i), Math.round(fy - 2 + (i === 2 || i === 3 ? 1 : 0)), P.hair);
    const blush = smoothstep(6, 8.6, u) * (1 - smoothstep(13, 16, u));
    pen.px(Math.round(fx), Math.round(fy + 2), mix(P.tuna, P.wineHi, blush));
    pen.px(Math.round(fx + 1), Math.round(fy + 2), mix(P.tunaHi, P.wineHi, blush));
    if (blush > 0.4) {
      pen.px(Math.round(fx - 4), Math.round(fy + 2), P.blush);
      pen.px(Math.round(fx + 5), Math.round(fy + 2), P.blush);
    }

    // The cup arm, then the clay cup with its wine.
    const shX = topX * 0.45 + 5;
    const shY = hipY - 15 + bend * 2;
    tube(pen, [[shX, shY, 2.5], [lerp(shX, hand.x, 0.5) + 1, lerp(shY, hand.y, 0.5) + 3, 2.3], [hand.x, hand.y, 2.2]], RAMPS.elder);
    const c = Math.cos(cupTilt);
    const s = Math.sin(cupTilt);
    const cupAt = (dx: number, dy: number) => [Math.round(hand.x + 1 + dx * c - dy * s), Math.round(hand.y - 2 + dx * s + dy * c)] as const;
    for (let dy = -3; dy <= 1; dy++)
      for (let dx = -2; dx <= 2; dx++) {
        if (dy === 1 && Math.abs(dx) === 2) continue;
        const [px, py] = cupAt(dx, dy);
        const lvl = 1 - (dy + 3) / 4;
        const wine = dy === -3 && Math.abs(dx) < 2 ? fill > 0.05 : false;
        pen.px(px, py, wine ? (fill < 0.3 ? P.dregs : P.wine) : dx > 0 ? RAMPS.clay.hi : lvl > 0.9 ? RAMPS.clay.lo : RAMPS.clay.mid);
      }
    this.s.finish({ ink: P.ink, rimColor: P.sunHalo, rimDir: [1, 0], rimK: 0.25 });
    this.s.drawTo(out, this.x, this.y);

    // The pour: a thin rope of wine from the tap into the cup.
    if (u > AT.pour[0] && u < AT.pour[1]) {
      const y1 = this.y + hand.y - 5;
      for (let y = sp.y + 1; y <= y1; y++) out.set(sp.x + 1, y, (y + Math.floor(u * 20)) % 3 === 0 ? P.wineHi : P.wine);
    }
    // Hiccup bubbles, rising and wobbling.
    for (const h of AT.hiccups) {
      const age = u - h;
      if (age < 0 || age > 1.6) continue;
      const bx = this.x - (topX + 7) + Math.sin(age * 7) * 1.5;
      const by = this.y + topY + 6 - age * 16;
      const rr = 1 + age * 1.2;
      for (let a = 0; a < 12; a++) {
        const ang = (a / 12) * TAU;
        out.set(Math.round(bx + Math.cos(ang) * rr), Math.round(by + Math.sin(ang) * rr), a < 3 ? P.white : P.flower);
      }
    }
    this.lees(out, u);
  }

  /** Long white hair over everything: a mop on top, brows, and a beard to his middle. */
  private hair(pen: ReturnType<Sprite['begin']>, topX: number, topY: number, hipY: number, r: number, u: number): void {
    const swing = Math.sin(u * ((6 * TAU) / 16)) * 0.6; // 6 whole swings per 16 s phrase
    for (let i = -r; i <= r; i++) {
      if (rand(i, 51) < 0.35) continue;
      const len = 4 + Math.floor(rand(i, 52) * 6);
      const k = Math.abs(i) / r;
      // Mop of hair hanging from the crown.
      const y0 = topY - r * 0.9 * Math.sqrt(1 - Math.min(1, k * k)) + 1;
      for (let j = 0; j < len; j++) {
        const x = topX + i + (j > 3 ? swing : 0);
        pen.px(Math.round(x), Math.round(y0 + j), i < -2 ? P.hairShade : P.hair);
      }
    }
    // Beard from under the nose to the belly, fanning a little.
    for (let i = -3; i <= 6; i++) {
      if (rand(i, 53) < 0.25) continue;
      const len = 9 + Math.floor(rand(i, 54) * 8) - Math.abs(i - 2);
      for (let j = 0; j < len; j++) {
        const fan = (i - 2) * j * 0.06 + (j > 6 ? swing : 0);
        pen.px(Math.round(topX + 1 + i + fan), Math.round(topY + 10 + j), j > len - 3 || i < 0 ? P.hairShade : P.hair);
      }
    }
    // Wisps down the trunk.
    for (let i = -r + 1; i < r; i += 2) {
      const n = 3 + Math.floor(rand(i, 55) * 4);
      for (let j = 0; j < n; j++) {
        const y = topY + 14 + rand(i, j, 56) * (hipY - topY - 14);
        pen.px(Math.round(topX * 0.5 + i), Math.round(y), mix(P.hair, RAMPS.elder.mid, 0.3));
      }
    }
  }

  /** The flung dregs: an arc of drops, then dark spots on the sand that slowly fade. */
  private lees(out: PixelBuffer, u: number): void {
    const t0 = AT.fling[0] + 0.15;
    const age = u - t0;
    if (age < 0 || age > 4.5) return;
    const ox = this.x + 4;
    const oy = this.y - 22;
    for (let i = 0; i < 7; i++) {
      const vx = 26 + rand(i, 71) * 22;
      const vy = -18 - rand(i, 72) * 12;
      const land = 0.55 + rand(i, 73) * 0.2;
      const gx = ox + vx * land;
      const gy = this.y - 6 + rand(i, 74) * 8;
      if (age < land) {
        const x = ox + vx * age;
        const y = oy + vy * age + 80 * age * age;
        out.set(Math.round(x), Math.round(Math.min(y, gy)), i & 1 ? P.dregs : P.wine);
      } else {
        // Splat, then soak away through the halftone.
        const k = 1 - smoothstep(land + 1, 4.5, age);
        for (const [dx, dy] of [[0, 0], [1, 0], [-1, 0], [0, -1]] as const) {
          const x = Math.round(gx + dx);
          const y = Math.round(gy + dy);
          if (x < 0 || x >= W) continue;
          if (k > dot(x, y) || (dx === 0 && dy === 0 && k > 0.1)) out.set(x, y, mix(P.dregs, P.sandShadow, 0.25));
        }
      }
    }
  }
}
