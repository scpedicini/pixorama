import { type Color, hex, mix, scale } from '../../engine/color';

/** One place for every colour in the scene. */
export const P = {
  // Ink and the void
  ink: hex('#0b0a14'),
  /** The line round anything out in the dark, where black ink would vanish. */
  inkVoid: hex('#2b2f68'),
  void: hex('#04040a'),
  deep: hex('#080a18'),
  indigo: hex('#10143a'),
  violet: hex('#2a1f55'),
  teal: hex('#12404f'),
  magenta: hex('#5a2358'),

  // Stars
  chalk: hex('#f1ead9'),
  starBlue: hex('#a9c7e8'),
  starGold: hex('#ffd866'),
  starRose: hex('#f2a0b4'),
  starDim: hex('#3d4670'),
  starMid: hex('#8088b0'),

  // Chalk whites, slate, ochre, one red
  relief: hex('#e9e3d2'),
  reliefLo: hex('#b3ad9f'),
  reliefDeep: hex('#8b8a8a'),
  reliefHi: hex('#fffaf0'),
  slate: hex('#62748a'),
  ochre: hex('#e0a63c'),
  ochreLo: hex('#b0742a'),
  sun: hex('#ffd24a'),
  sunHi: hex('#fff3b0'),
  red: hex('#d2452f'),

  // The land
  grass: hex('#5fb848'),
  grassHi: hex('#9bdf5c'),
  grassLo: hex('#2f8540'),
  grassDeep: hex('#1c5a3a'),
  soil: hex('#8a5432'),
  soilLo: hex('#5c3524'),
  soilHi: hex('#b57a45'),
  rock: hex('#6f6883'),
  rockLo: hex('#443c5c'),
  rockDeep: hex('#261f3d'),
  rockHi: hex('#9a94ad'),
  root: hex('#7a5a3a'),

  // Lights
  warm: hex('#fff0c0'),
  rim: hex('#8fd0ff'),
  coolShadow: hex('#221a4a'),
  haze: hex('#2a3566'),
  window: hex('#ffe07a'),
  smoke: hex('#e8e4dc'),

  // Faces
  eye: hex('#17121f'),
  eyeWhite: hex('#fffdf5'),
  mouth: hex('#4a0f1e'),
  tongue: hex('#ee6a78'),
  blush: hex('#f08a7a'),

  // Paper and books (the literary pirate's cargo)
  paper: hex('#f4ecd4'),
  paperLo: hex('#c9bf9f'),
  hull: hex('#7a3b2e'),
  hullLo: hex('#4c2320'),
  gilt: hex('#f0c040'),
  black: hex('#1a1722'),
} as const;

/** Four tones plus an inner-line colour: cel shading with a cool rim light. */
export interface Tone {
  lo: Color;
  mid: Color;
  hi: Color;
  rim: Color;
  ink: Color;
}

export function tone(c: Color | string): Tone {
  const m = typeof c === 'string' ? hex(c) : c;
  const lo = mix(scale(m, 0.6), P.coolShadow, 0.25);
  return { lo, mid: m, hi: mix(scale(m, 1.12), P.warm, 0.22), rim: mix(lo, P.rim, 0.4), ink: mix(lo, P.ink, 0.7) };
}

const tones = (xs: string[]) => xs.map((x) => tone(x));

export const SKINS = tones(['#f8d5b4', '#efbd96', '#dba06f', '#b97a4e', '#8f5a3a', '#643d2a']);
export const HAIRS = tones(['#231d27', '#3f2c22', '#6e4426', '#a8652c', '#e0b85c', '#c2bfb6', '#c94a3a']);
export const DYES = tones(['#ef6aa8', '#4fbccf', '#8a6ae8', '#9fe05a']);
export const SHIRTS = tones([
  '#e5484d', '#f08a24', '#f7c93e', '#63c54a', '#2fae8f', '#38a3e0', '#3b62d9', '#7a53d6',
  '#c24fc0', '#f06fa0', '#f2efe6', '#454a63', '#8ed1e8', '#b5e05c', '#ff7a59', '#e9d7a8',
]);
export const PANTS = tones(['#2f3f7a', '#3c52a8', '#4a4a58', '#8a7450', '#2b2a36', '#8c3a3e', '#3f6e4e', '#5a3f78']);
export const SHOES = tones(['#2a2630', '#5a3a28', '#e8e2d4', '#c23b3b']);
export const HATS = tones(['#d2452f', '#3b62d9', '#f7c93e', '#2fae8f', '#f2efe6', '#7a53d6']);
export const T = {
  black: tone('#262230'),
  straw: tone('#e6c66a'),
  paper: tone(P.paper),
  balloonR: tone('#ee4b55'),
  balloonY: tone('#ffd24a'),
  balloonB: tone('#49a8ee'),
};
