import { PixelBuffer } from '../../engine/buffer';
import { type Color, hex, mix } from '../../engine/color';
import { dmix } from '../../engine/dither';
import { Mask, paint } from '../../engine/mask';
import { clamp, smoothstep, TAU } from '../../engine/math';
import { Sprite } from '../../engine/pen';
import { fbm2, noise1, Rng } from '../../engine/rng';
import { BANNER, BELLY, CAIRN, DRAGON_FLOOR, H, HORIZON, ICE_RING, KNIGHTS, MELT, SNAIL_STONE, SPIRAL, W } from './layout';
import { P, RAMPS } from './palette';
import { cyc, osc } from './timing';

/** Is (x, y) on the melted patch? Its edge is ragged where the snow has slumped back. */
export function inMelt(x: number, y: number): boolean {
  const u = (x + 0.5 - MELT.x) / MELT.rx;
  const v = (y + 0.5 - MELT.y) / MELT.ry;
  const edge = 1 + (noise1(x / 6, 71) - 0.5) * 0.35;
  return u * u + v * v < edge * edge && y >= DRAGON_FLOOR - 4;
}

const PUDDLE = { x: 414, y: 326, rx: 30, ry: 4 } as const;

function inPuddle(x: number, y: number): boolean {
  const u = (x + 0.5 - PUDDLE.x) / PUDDLE.rx;
  const v = (y + 0.5 - PUDDLE.y) / PUDDLE.ry;
  return u * u + v * v < 1 + (noise1(x / 5, 72) - 0.5) * 0.3;
}

/**
 * The valley floor around the fire: painted into the backdrop (under the
 * dragon), plus a foreground layer of things nearer the lens than the knights.
 */
export class Ground {
  /** How much hearth light each ground pixel takes. */
  readonly glow = new Float32Array(W * H);
  /** In front of everything: cairn, near drifts. */
  readonly fore = new PixelBuffer(W, H);
  private puddle: number[] = [];
  private embers: Array<{ x: number; y: number; n: number; ph: number }> = [];
  private grass: Array<{ x: number; y: number; h: number; ph: number; c: Color }> = [];
  private snail = new Sprite(20, 14, 10, 11);

  constructor(private readonly b: PixelBuffer) {
    this.paintShadows();
    this.paintMelt();
    this.paintSpiral();
    this.paintFootprints();
    this.paintIceRing();
    this.paintGear();
    this.paintSnailStone();
    this.paintCairn();
    this.paintForeDrifts();
    this.buildGlow();
  }

  /** Blue shadow pooled under the dragon's bulk where the coals can't reach. */
  private paintShadows(): void {
    const b = this.b;
    for (let y = DRAGON_FLOOR - 8; y < DRAGON_FLOOR + 22; y++)
      for (let x = 230; x < 640; x++) {
        const u = (x - 430) / 210;
        const v = (y - DRAGON_FLOOR - 2) / 14;
        const q = u * u + v * v;
        if (q > 1) continue;
        const i = y * W + x;
        b.data[i] = dmix(b.data[i], P.snowDeep, (1 - q) * 0.85, x, y, 4);
      }
  }

  private paintMelt(): void {
    const b = this.b;
    const rng = new Rng(12);
    for (let y = MELT.y - MELT.ry - 2; y <= MELT.y + MELT.ry + 3; y++)
      for (let x = MELT.x - MELT.rx - 4; x <= MELT.x + MELT.rx + 4; x++) {
        const i = y * W + x;
        if (!inMelt(x, y)) {
          // Slushy rim: the snow next to the melt is grey and wet.
          if (inMelt(x, y - 2) || inMelt(x, y + 2) || inMelt(x - 2, y) || inMelt(x + 2, y)) b.data[i] = mix(b.data[i], P.snowLo, 0.45);
          continue;
        }
        const n = fbm2(x / 5, y / 3, 81, 1 << 20, 3);
        let c = mix(P.earth, P.earthLit, clamp((n - 0.35) * 1.6));
        // Wet sheen: thin bright streaks.
        if (fbm2(x / 9, y / 1.2, 82, 1 << 20, 2) > 0.66) c = mix(c, P.sky3, 0.25);
        b.data[i] = c;
        if (inPuddle(x, y)) this.puddle.push(i);
      }
    // Pebbles and scorched stones.
    for (let i = 0; i < 46; i++) {
      const x = MELT.x + rng.range(-1, 1) * MELT.rx * 0.9;
      const y = MELT.y + rng.range(-0.6, 1) * MELT.ry * 0.8;
      if (!inMelt(Math.round(x), Math.round(y)) || inPuddle(Math.round(x), Math.round(y))) continue;
      const r = rng.range(1.2, 3);
      paint(b, Mask.ellipse(x, y, r * 1.4, r), RAMPS.stoneWarm, { ink: mix(P.earth, P.ink, 0.5) });
    }
    // Coals that tumbled out, glowing on the wet earth (animated).
    for (let i = 0; i < 14; i++) {
      const x = Math.round(BELLY.x + rng.range(-50, 50));
      const y = Math.round(DRAGON_FLOOR + rng.range(1, 10));
      if (!inMelt(x, y) || inPuddle(x, y)) continue;
      this.embers.push({ x, y, n: rng.int(3, 7), ph: rng.next() });
      b.set(x, y, P.fire1);
      b.set(x + 1, y, P.fire1);
    }
    for (const i of this.puddle) b.data[i] = P.puddle;
  }

  /** A spiral trodden into the snow: a snail's shell drawn at the scale of a field. */
  private paintSpiral(): void {
    const b = this.b;
    const { x: cx, y: cy } = SPIRAL;
    const turns = 3.2;
    let lx = -1;
    let ly = -1;
    for (let a = 0; a < turns * TAU; a += 0.01) {
      const r = 3 + a * 4.2;
      const x = Math.round(cx + Math.cos(a) * r);
      const y = Math.round(cy + Math.sin(a) * r * 0.32);
      if (x === lx && y === ly) continue;
      lx = x;
      ly = y;
      // The groove: shadowed on its far wall, the lip on the near side catches light.
      const i = y * W + x;
      if (y < HORIZON || y >= H || x < 0 || x >= W) continue;
      b.data[i] = mix(b.data[i], P.snowDeep, 0.55);
      b.set(x, y + 1, mix(b.get(x, y + 1), P.snowHi, 0.6));
    }
  }

  /** Bootprints wandering in from the left, the way the knights came. */
  private paintFootprints(): void {
    const b = this.b;
    for (let i = 0; i < 18; i++) {
      const k = i / 18;
      const x = Math.round(10 + k * 160 + (i % 2) * 3);
      const y = Math.round(268 + k * 70 + Math.sin(k * 5) * 6 + (i % 2) * 3);
      const s = 1 + Math.round(k * 2);
      for (let j = 0; j < s + 1; j++) b.set(x + j, y, mix(b.get(x + j, y), P.snowDeep, 0.5));
      b.set(x, y - 1, mix(b.get(x, y - 1), P.snowHi, 0.5));
    }
  }

  /**
   * A Goldsworthy ring of ice: blocks frozen edge to edge, standing upright
   * in the snow. Its glint is drawn per frame.
   */
  private paintIceRing(): void {
    const b = this.b;
    const { x: cx, y: cy, r } = ICE_RING;
    const inner = r * 0.55;
    for (let y = cy - r - 1; y <= cy + r + 1; y++)
      for (let x = cx - r - 1; x <= cx + r + 1; x++) {
        const dx = x + 0.5 - cx;
        const dy = y + 0.5 - cy;
        const d = Math.hypot(dx, dy);
        if (d > r || d < inner) continue;
        const a = Math.atan2(dy, dx);
        // Joints between blocks.
        const seg = ((a / TAU) * 11 + 11) % 1;
        let c: Color = d > r - 1.5 ? P.iceHi : d < inner + 1.2 ? P.iceLo : P.ice;
        if (seg < 0.1) c = P.iceLo;
        // The upper left catches the orb; the right warms from the fire.
        if (dx < 0 && dy < 0 && d > r - 3) c = P.iceHi;
        if (dx > 4) c = mix(c, P.snowWarm, 0.25);
        b.set(x, y, c);
      }
    // Snow piled around its foot.
    paint(b, Mask.ellipse(cx, cy + r - 1, r * 0.8, 2.5), P.snowHi, { ink: false });
    for (let x = cx - 10; x <= cx + 10; x++) b.blend(x, cy + r + 2, P.snowDeep, 0.5);
  }

  /** The bare-headed knight's helm in the snow, a shield, and the marshmallow sack. */
  private paintGear(): void {
    const b = this.b;
    const s = KNIGHTS.sitter;
    // Helm on its side.
    paint(b, Mask.ellipse(s.x - 34, s.y - 7, 7, 6), RAMPS.steel, { ink: P.ink, light: [1, -1] });
    b.line(s.x - 30, s.y - 9, s.x - 30, s.y - 5, P.visor);
    b.set(s.x - 37, s.y - 12, P.snowHi);
    b.set(s.x - 36, s.y - 12, P.snowHi);
    // Shield propped against a drift.
    const shx = 248;
    const shy = 330;
    paint(b, Mask.poly([[shx - 8, shy - 12], [shx + 8, shy - 13], [shx + 7, shy], [shx, shy + 6], [shx - 7, shy]]), RAMPS.crimson, { ink: P.ink });
    // The order's device: a golden spiral shell.
    for (let a = 0; a < TAU * 2.2; a += 0.08) {
      const r = 0.8 + a * 0.7;
      b.set(Math.round(shx + Math.cos(a) * r), Math.round(shy - 4 + Math.sin(a) * r), RAMPS.gold.hi);
    }
    // A sack of marshmallows, mouth open.
    const sx = 452;
    const sy = 340;
    paint(b, Mask.ellipse(sx, sy - 5, 8, 7), RAMPS.leather, { ink: P.ink });
    paint(b, Mask.ellipse(sx, sy - 11, 5, 2), mix(RAMPS.leather.lo, P.ink, 0.4), { ink: false });
    for (const [mx, my] of [[-2, -12], [1, -13], [3, -11]] as const) {
      b.fillRect(sx + mx, sy + my, 3, 2, P.marsh);
      b.set(sx + mx, sy + my + 1, P.marshShade);
    }
  }

  private paintSnailStone(): void {
    const { x, y } = SNAIL_STONE;
    paint(this.b, Mask.ellipse(x, y, 12, 6), RAMPS.stoneWarm, { ink: P.ink });
    paint(this.b, Mask.ellipse(x - 2, y - 3, 7, 2), RAMPS.stoneWarm.hi, { ink: false });
  }

  /** Stacked stones: an egg-shaped cairn, each stone capped with snow. */
  private paintCairn(): void {
    const f = this.fore;
    const { x, y } = CAIRN;
    const rng = new Rng(3);
    let yy = y;
    const stones: Array<[number, number, number]> = [];
    // Widest at a third of the way up, tapering to a point: the egg profile.
    for (let i = 0; i < 9; i++) {
      const k = i / 8;
      const w = 6 + Math.sin(Math.min(1, k * 1.3 + 0.25) * Math.PI) * 18 * (1 - k * 0.55);
      const h = 4 + (1 - k) * 4;
      stones.push([x + rng.range(-1.5, 1.5), yy - h / 2, w]);
      yy -= h * 0.9;
    }
    for (const [sx, sy, w] of stones) {
      const h = Math.max(3, w * 0.28);
      paint(f, Mask.ellipse(sx, sy, w, h), RAMPS.stone, { ink: P.ink, light: [1, -1] });
      // Snow lies on the top of each stone.
      for (let dx = -w * 0.7; dx <= w * 0.7; dx++) {
        const top = Math.round(sy - h * Math.sqrt(Math.max(0, 1 - (dx / w) ** 2)));
        f.set(Math.round(sx + dx), top, P.snowHi);
        if (Math.abs(dx) < w * 0.4) f.set(Math.round(sx + dx), top + 1, P.snow);
      }
    }
    f.set(Math.round(stones[8][0]), Math.round(yy), P.snowHi);
  }

  /** Low snowbanks along the bottom edge, nearest the lens. */
  private paintForeDrifts(): void {
    const f = this.fore;
    for (let x = 0; x < W; x++) {
      // Leave the middle open so the knights stay clear.
      const side = Math.max(0, 1 - Math.abs(x - 40) / 120) + Math.max(0, 1 - Math.abs(x - 660) / 80);
      const top = Math.round(H - 2 - side * 16 - noise1(x / 9, 91) * 4 * side);
      for (let y = top; y < H; y++) {
        if (f.get(x, y)) continue;
        const k = (y - top) / Math.max(1, H - top);
        f.set(x, y, y === top ? P.snowHi : dmix(P.snow, P.snowLo, k, x, y, 3));
      }
    }
    // Winter grass poking through.
    const rng = new Rng(17);
    for (let i = 0; i < 26; i++) {
      const gx = rng.pick([rng.range(60, 170), rng.range(600, 640), rng.range(0, 640)]);
      const gy = H - rng.range(2, 14);
      if (gy < 340 && gx > 160 && gx < 600) continue;
      this.grass.push({ x: Math.round(gx), y: Math.round(gy), h: rng.range(5, 12), ph: rng.next(), c: rng.pick([hex('#8a6a52'), hex('#a1805e'), hex('#6a5048')]) });
    }
  }

  private buildGlow(): void {
    for (let y = HORIZON; y < H; y++)
      for (let x = 0; x < W; x++) {
        const dx = x - BELLY.x;
        const dy = (y - DRAGON_FLOOR) * 2.6;
        const d = Math.hypot(dx, dy);
        let k = 0.95 / (1 + (d / 95) ** 2);
        if (y < DRAGON_FLOOR - 6) k *= 0.25;
        // Wet earth takes the light more darkly than snow.
        if (inMelt(x, y)) k *= 0.55;
        this.glow[y * W + x] = k;
      }
  }

  /** The puddle reflects the hearth: ripples of fire colour sliding across it. */
  drawPuddle(out: PixelBuffer, t: number, heat: number): void {
    const ph = cyc(t, 4);
    for (const i of this.puddle) {
      const x = i % W;
      const y = (i / W) | 0;
      const u = (x - PUDDLE.x) / PUDDLE.rx;
      // The hearth's reflection: a column of fire colour, broken by ripples drifting down.
      const ripple = Math.sin(y * 1.9 + Math.sin(x * 0.21) * 1.5 - ph * TAU * 2) * 0.5 + 0.5;
      const k = (1 - Math.abs(u) * 0.9) * (0.5 + 0.5 * ripple) * heat;
      let c = dmix(P.fire2, P.fire5, clamp(k - 0.2), x, y, 4);
      if (ripple > 0.85 && Math.abs(u) < 0.7) c = mix(c, P.fire6, 0.6);
      if (Math.abs(u) > 0.85) c = mix(c, P.puddle, 0.5);
      out.data[i] = c;
    }
  }

  drawEmbers(out: PixelBuffer, t: number, heat: number): void {
    for (const e of this.embers) {
      const k = 0.5 + 0.5 * Math.sin(TAU * (cyc(t, e.n) + e.ph));
      const c = mix(P.fire2, P.fire5, clamp(k * heat * 0.9));
      out.set(e.x, e.y, c);
      out.set(e.x + 1, e.y, mix(c, P.fire1, 0.5));
    }
  }

  drawIceGlint(out: PixelBuffer, t: number): void {
    const { x: cx, y: cy, r } = ICE_RING;
    const a = cyc(t, 4) * TAU - Math.PI / 2;
    for (let k = -2; k <= 2; k++) {
      const aa = a + k * 0.09;
      const px = Math.round(cx + Math.cos(aa) * (r - 2));
      const py = Math.round(cy + Math.sin(aa) * (r - 2));
      out.blend(px, py, P.orb, 0.9 - Math.abs(k) * 0.3);
    }
    // A star-glint once per cycle when it passes the top.
    const top = Math.cos(a + Math.PI / 2);
    if (top > 0.92) {
      const gx = Math.round(cx + Math.cos(a) * (r - 2));
      const gy = Math.round(cy + Math.sin(a) * (r - 2));
      const len = Math.round((top - 0.92) * 40);
      for (let i = -len; i <= len; i++) {
        out.blend(gx + i, gy, P.orb, 0.7 * (1 - Math.abs(i) / (len + 1)));
        out.blend(gx, gy + i, P.orb, 0.7 * (1 - Math.abs(i) / (len + 1)));
      }
    }
  }

  /** The order's banner on a planted lance: a swallow-tailed pennant snapping in the wind. */
  drawBanner(out: PixelBuffer, t: number): void {
    const { x, y } = BANNER;
    const top = y - 92;
    for (let yy = top; yy <= y; yy++) {
      out.set(x, yy, yy < top + 4 ? P.teeth : RAMPS.wood.mid);
      out.set(x + 1, yy, RAMPS.wood.lo);
    }
    out.set(x, top - 1, RAMPS.steel.hi);
    out.set(x, top - 2, RAMPS.steel.hi);
    const len = 34;
    const hgt = 14;
    for (let i = 0; i < len; i++) {
      const k = i / len;
      const wave = Math.sin(k * 5 - cyc(t, 12) * TAU) * 2.5 * k + Math.sin(k * 9 - cyc(t, 20) * TAU) * k;
      const half = (hgt / 2) * (1 - k * 0.35);
      const cy = top + 4 + hgt / 2 + wave + k * 3;
      for (let j = -half; j <= half; j++) {
        // The swallow-tail notch.
        if (k > 0.75 && Math.abs(j) < (k - 0.75) * 4 * half) continue;
        const shade = Math.cos(k * 5 - cyc(t, 12) * TAU) > 0.4 ? RAMPS.crimson.lo : Math.abs(j) > half - 1 ? RAMPS.crimson.hi : RAMPS.crimson.mid;
        out.set(x + 2 + i, Math.round(cy + j), shade);
      }
    }
    // The spiral device, riding the wave.
    const dx = x + 12;
    const dy = top + 4 + hgt / 2 + Math.sin(0.35 * 5 - cyc(t, 12) * TAU) * 2.5 * 0.35 + 1;
    for (let a = 0; a < TAU * 2; a += 0.12) {
      const r = 0.6 + a * 0.55;
      out.set(Math.round(dx + Math.cos(a) * r), Math.round(dy + Math.sin(a) * r), RAMPS.gold.hi);
    }
  }

  /** Cyclophorus, warming its shell on the hot stone; it crawls across and back once a loop. */
  drawSnail(out: PixelBuffer, t: number): void {
    const p = cyc(t, 1);
    const going = p < 0.5;
    const k = going ? p * 2 : (1 - p) * 2;
    const travel = smoothstep(0.04, 0.96, k);
    const x = SNAIL_STONE.x - 8 + travel * 14;
    const y = SNAIL_STONE.y - 6;
    const pen = this.snail.begin(!going);
    const stretch = Math.round(osc(t, 16) * 0.8 + 0.8);
    // Foot and head.
    pen.limb(-4, 0, 4 + stretch, 0, 1.5, 1.2, { lo: mix(P.snailBody, P.ink, 0.3), mid: P.snailBody, hi: mix(P.snailBody, P.orb, 0.3) });
    // Eye stalks, waving.
    const wv = osc(t, 24) * 0.8;
    pen.line(4 + stretch, -1, 6 + stretch, -4 + wv, P.snailBody);
    pen.line(3 + stretch, -1, 4 + stretch, -4 - wv, P.snailBody);
    pen.px(6 + stretch, Math.round(-5 + wv), P.ink);
    pen.px(4 + stretch, Math.round(-5 - wv), P.ink);
    // The shell: a banded coil.
    pen.ellipse(-1, -4, 4.4, 4, RAMPS.shell);
    for (let a = 0; a < TAU * 1.6; a += 0.25) {
      const r = 3.6 - a * 0.33;
      pen.px(Math.round(-1 + Math.cos(-a) * r), Math.round(-4 + Math.sin(-a) * r), P.shellB);
    }
    this.snail.finish({ ink: P.ink, rimColor: P.glow, rimDir: [1, 0], rimK: 0.5 });
    this.snail.drawTo(out, x, y);
  }

  drawGrass(out: PixelBuffer, t: number): void {
    for (const g of this.grass) {
      const sway = Math.sin(TAU * (cyc(t, 4) + g.ph)) * 1.5 + osc(t, 9, g.ph) * 0.5;
      for (let j = 0; j < g.h; j++) {
        const k = j / g.h;
        out.set(Math.round(g.x + sway * k * k), g.y - j, g.c);
      }
      out.set(Math.round(g.x + 2 + sway * 0.6), g.y - Math.round(g.h * 0.6), g.c);
    }
  }
}
