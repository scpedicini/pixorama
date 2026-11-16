import { type Color, hex, type Ramp } from '../../engine/color';

/**
 * Agnes Pelton's winter twilight: lavender, rose and pale gold veils over
 * blue snow, so the one hot thing in the picture (the dragon's belly) burns
 * like a coal dropped on a cold plate.
 */
export const P = {
  // Sky, top to horizon.
  sky0: hex('#231d45'),
  sky1: hex('#3b3168'),
  sky2: hex('#6a5a95'),
  sky3: hex('#b48bb0'),
  sky4: hex('#eab7a8'),
  sky5: hex('#f8dcae'),
  orb: hex('#fffbe6'),
  orbRim: hex('#fde9b4'),
  halo1: hex('#f6d6b8'),
  halo2: hex('#d9b4cc'),
  veil: hex('#efd8ee'),
  veilGold: hex('#fbe7bf'),
  star: hex('#fff8e8'),
  starCool: hex('#c9d4ff'),

  // Far world.
  peakSnow: hex('#c8bfe0'),
  peakLit: hex('#f2cdbf'),
  peakShade: hex('#7e78ad'),
  peakDeep: hex('#5d5a8e'),
  ridge: hex('#4b4c7e'),
  pine: hex('#2a3a5a'),
  pineLo: hex('#1e2a45'),
  pineSnow: hex('#a8b3d8'),
  castle: hex('#3d3f6b'),
  castleLit: hex('#ffcf7a'),
  ice: hex('#9fd0e4'),
  iceHi: hex('#eafaff'),
  iceLo: hex('#6c95bc'),

  // Snow.
  snowDeep: hex('#6f7cb3'),
  snowLo: hex('#8f9bcd'),
  snow: hex('#bcc4e6'),
  snowHi: hex('#e8ebfa'),
  snowWarm: hex('#f3c39a'),
  snowEmber: hex('#e5875a'),
  earth: hex('#2b2531'),
  earthLit: hex('#4a3b3c'),
  puddle: hex('#2c2140'),
  flake: hex('#f4f4ff'),

  // Fire, cold to hot.
  fire0: hex('#1c0507'),
  fire1: hex('#4d0d0c'),
  fire2: hex('#8e1c0e'),
  fire3: hex('#cf4311'),
  fire4: hex('#f2801e'),
  fire5: hex('#ffbb4a'),
  fire6: hex('#ffe58c'),
  fire7: hex('#fffbe0'),
  ember: hex('#ffb347'),
  glow: hex('#ff8a3a'),
  glowDeep: hex('#e0512a'),
  smoke: hex('#8c84a8'),
  steam: hex('#e4e2f4'),

  // Dragon.
  eye: hex('#ffb12e'),
  eyeHot: hex('#fff0a0'),
  pupil: hex('#2a0d06'),
  teeth: hex('#efe6cf'),
  mouth: hex('#2e0d12'),
  tongue: hex('#6e2228'),

  // Knights and campfire things.
  marsh: hex('#fbf7ee'),
  marshShade: hex('#ddd3d6'),
  toast: hex('#e8b062'),
  toastDeep: hex('#b06a2c'),
  char: hex('#3a2418'),
  flame: hex('#ffd25a'),
  stick: hex('#6e4a2e'),
  stickLit: hex('#b9773f'),
  visor: hex('#1b1a24'),
  skin: hex('#e2a184'),
  beard: hex('#a35b2e'),
  zzz: hex('#d8dcff'),

  // Snail.
  shellA: hex('#d79a43'),
  shellB: hex('#6e3a1e'),
  snailBody: hex('#cfb59a'),

  ink: hex('#15121f'),
} as const;

function trio(lo: string, mid: string, hi: string): Ramp {
  return { lo: hex(lo), mid: hex(mid), hi: hex(hi) };
}

export const RAMPS = {
  steel: trio('#3d4560', '#76809e', '#b8c2dc'),
  steelDark: trio('#2c3248', '#545d7c', '#8f9abb'),
  crimson: trio('#5e1a2c', '#9a2e3c', '#c95354'),
  cobalt: trio('#1f2d5c', '#34519a', '#5f80c4'),
  forest: trio('#1f3d36', '#356450', '#5a9070'),
  gold: trio('#7a4f1e', '#c08a2e', '#e8b85a'),
  leather: trio('#3d2620', '#62402c', '#8d603c'),
  wood: trio('#3a2620', '#5e3e2a', '#8a5e3a'),
  stone: trio('#3f3c55', '#66637e', '#9a96b0'),
  stoneWarm: trio('#4a3a44', '#7a6070', '#b08a8a'),
  horn: trio('#7d6f60', '#bfb197', '#ece2c7'),
  plume: trio('#8c2a3a', '#d1495b', '#f08a8a'),
  plumeBlue: trio('#2f4d8c', '#5a86cc', '#9cc0ee'),
  plumeWhite: trio('#9a9cc0', '#dfe1f2', '#ffffff'),
  shell: trio('#6e3a1e', '#c47f35', '#ecc277'),
};

/** Dragon scale tones, darkest first: a deep, cool bottle green that warms where the coals reach it. */
export const SCALE: readonly Color[] = [
  hex('#0c1315'),
  hex('#121e20'),
  hex('#192a28'),
  hex('#22382f'),
  hex('#2e4936'),
  hex('#44603e'),
  hex('#6a8352'),
];
/** Ventral plates: olive-tan, lighter and smoother than the scales. */
export const PLATE: readonly Color[] = [
  hex('#1e2120'),
  hex('#33352a'),
  hex('#4e4c34'),
  hex('#6d6740'),
  hex('#90874f'),
  hex('#b3a764'),
];
/** Wing membrane: thinner, browner, lets the twilight through. */
export const MEMBRANE: readonly Color[] = [
  hex('#17161f'),
  hex('#221f28'),
  hex('#30302f'),
  hex('#433f35'),
  hex('#5d533e'),
];
/** Interior heat ramp, cold → white-hot. */
export const HEAT: readonly Color[] = [P.fire0, P.fire1, P.fire2, P.fire3, P.fire4, P.fire5, P.fire6, P.fire7];
/** The hearth's lip: scorched plate, already ruddy before the coals light it. */
export const LIP_TONES: readonly Color[] = [hex('#1d1012'), hex('#3a1c18'), hex('#5c2c1e'), hex('#7f4126'), hex('#a05a30')];
