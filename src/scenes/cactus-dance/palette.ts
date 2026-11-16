import { type Color, hex, mix, type Ramp, ramp } from '../../engine/color';

/**
 * Weeks' sun-baked golds and the reference's pastel turquoise and cream,
 * with the wine-dark of lees as the accent that runs through everything:
 * the mesa's strata, the colonche, the dancer's skirt, the wagon roof.
 */
export const P = {
  skyTop: hex('#6ccbc2'),
  skyMid: hex('#97dbc7'),
  haze: hex('#f1ecc4'),
  cream: hex('#fbf2cc'),
  creamShade: hex('#f0dfb0'),
  mesaFar: hex('#e8cbb9'),
  mesaFarLo: hex('#d9b2aa'),
  caravan: hex('#c99f9a'),

  sun: hex('#f7bf3e'),
  sunCore: hex('#fbd567'),
  sunHalo: hex('#f9df86'),
  cloud: hex('#fff8e0'),
  cloudShade: hex('#f8e6cf'),
  cloudDeep: hex('#f0cdb4'),
  bird: hex('#5b4b57'),

  sand: hex('#f4bf47'),
  sandHi: hex('#fad66b'),
  sandLo: hex('#e6a13c'),
  sandShadow: hex('#d0873a'),
  speck: hex('#df7735'),
  speckDeep: hex('#b95a2e'),
  dirt: hex('#d98c3d'),
  tuft: hex('#5aa86e'),
  tuftLo: hex('#3c7d5f'),

  lip: hex('#f9dc84'),
  cliff: hex('#e2762f'),
  terra: hex('#b9532c'),
  lees: hex('#6a2742'),
  leesHi: hex('#8f3654'),
  leesDeep: hex('#43182d'),
  streak: hex('#3f8a7c'),
  streakDeep: hex('#2c5f5a'),
  glyph: hex('#f6c98a'),
  under: hex('#4f9a78'),
  underLo: hex('#357564'),
  groundShadow: hex('#d8c08e'),

  ink: hex('#1d2a28'),
  note: hex('#23282b'),
  noteWarm: hex('#e2722f'),
  eye: hex('#151b1a'),
  glint: hex('#fdf8ea'),
  mouth: hex('#4c1824'),
  tongue: hex('#e05a6c'),
  blush: hex('#f0907f'),
  white: hex('#fbf7ea'),
  hair: hex('#f2ecdc'),
  hairShade: hex('#cfc8b6'),
  areole: hex('#f6eccb'),

  wine: hex('#a5174f'),
  wineHi: hex('#dc3a72'),
  dregs: hex('#4b1131'),
  tuna: hex('#c8205a'),
  tunaHi: hex('#ee5a85'),
  flower: hex('#f58cb4'),
  flowerHi: hex('#ffd0e0'),
  bloomYellow: hex('#ffd84d'),
  silver: hex('#d7dfe0'),
  silverHi: hex('#ffffff'),
  gold: hex('#f2b631'),
  ribbonA: hex('#d63a6a'),
  ribbonB: hex('#f2b631'),
  ribbonC: hex('#2f9e9a'),
  dust: hex('#f6dfa6'),
  tumble: hex('#a8763e'),
  tumbleLo: hex('#7c522c'),
} as const;

/** Cactus greens, hand-picked from the reference rather than derived. */
function trio(lo: string, mid: string, hi: string): Ramp {
  return { lo: hex(lo), mid: hex(mid), hi: hex(hi) };
}

export const RAMPS = {
  saguaro: trio('#24705a', '#3d9b6b', '#73c587'),
  saguaroBlue: trio('#22685f', '#368f78', '#68bf98'),
  saguaroYoung: trio('#2f7a55', '#4eaa66', '#8ad28a'),
  elder: trio('#4c6e5b', '#6e8f73', '#9fb796'),
  golden: trio('#5f8c3c', '#86b04a', '#b8d36a'),
  pear: trio('#4f8a4c', '#72b25d', '#a5d47a'),
  ball: trio('#3c8a63', '#5aac72', '#93d39a'),
  straw: ramp('#e3a23f', 0.74, 1.12),
  strawRed: ramp('#d8653a', 0.74, 1.12),
  strawPale: ramp('#ecc56a', 0.74, 1.1),
  band: ramp('#c8352f'),
  wood: ramp('#9a5a32'),
  woodDark: ramp('#6b3b25'),
  stave: ramp('#b7743e'),
  iron: ramp('#3b3a40'),
  steel: trio('#8f9ea3', '#c3cfd1', '#eef4f2'),
  panSkirt: ramp('#c8352f'),
  violin: ramp('#b4561f'),
  vest: ramp('#5b2440'),
  scarf: ramp('#d23c3c'),
  bandana: ramp('#2c78b8'),
  clay: ramp('#c46a3b'),
  wagonRed: ramp('#c8402f'),
  wagonTeal: ramp('#2e8073'),
  wagonRoof: ramp('#6a2a4a'),
  wagonYellow: ramp('#f2c24a'),
  maraca: ramp('#e0562f'),
  skirtA: ramp('#a5174f'),
  skirtB: ramp('#f2a531'),
  skirtC: ramp('#2f9e9a'),
  lizard: trio('#2a7f9a', '#3fb1c4', '#86e0dc'),
  lizardHead: ramp('#f2c440'),
};

/** Rib line colour for a cactus ramp tone. */
export function ribOf(c: Color): Color {
  return mix(c, P.ink, 0.28);
}
