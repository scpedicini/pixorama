import { B, type Color, G, hex, R, rgb } from '../../engine/color';

const T = (...h: string[]): readonly Color[] => h.map(hex);

/**
 * A daylit colour as the same surface looks under the moon: most of its hue
 * drained, the rest pulled toward blue, pale things still the palest.
 */
export function night(c: Color): Color {
  const r = R(c);
  const g = G(c);
  const b = B(c);
  const l = 0.299 * r + 0.587 * g + 0.114 * b;
  return rgb((r * 0.55 + l * 0.45) * 0.35 + 5, (g * 0.6 + l * 0.4) * 0.43 + 10, (b * 0.6 + l * 0.4) * 0.59 + 26);
}

/**
 * Everything is painted first as it would look by day (the reference's pastel
 * afternoon: lavender shadows, cream lights) and then put to bed: `night`
 * turns a daylit colour into the same surface under a full moon. Firelight
 * undoes that, so whatever the oven reaches gets its daytime colour back,
 * warmed. Tone ramps run dark → light and are snapped through the dither.
 */
export const P = {
  /** Outlines: deep aubergine, never black. */
  ink: hex('#2a2238'),
  /** What a cast shadow pulls toward. */
  shade: hex('#4f4478'),

  // The night sky, zenith to horizon. These are final colours, not put through `night`.
  sky0: hex('#090d2a'),
  sky1: hex('#0f173d'),
  sky2: hex('#172452'),
  sky3: hex('#223668'),
  sky4: hex('#324c80'),
  sky5: hex('#476495'),
  moon: hex('#f6f3dd'),
  moonShade: hex('#cfd3cf'),
  moonGlow: hex('#8fa6d6'),
  star: hex('#f2f4ff'),
  starWarm: hex('#ffe9c0'),
  firefly: hex('#e9ff8c'),

  // Daylit colours of the far world.
  sun: hex('#fff6dc'),
  haze: hex('#f4cfc0'),
  cloudHi: hex('#fff3e0'),
  cloudLit: hex('#fbd9c4'),
  cloudMid: hex('#f0b6b0'),
  cloudLo: hex('#c99cbe'),
  cloudDeep: hex('#a488b8'),
  hillFar: hex('#b7b3d3'),
  hillMid: hex('#98a5c0'),
  hillNear: hex('#7f9f9c'),
  ruin: hex('#77759f'),
  ruinLit: hex('#e8b7a6'),
  mist: hex('#f6e3d8'),

  // Fire light.
  glow: hex('#ff9440'),
  ember: hex('#ff7a26'),
  spark: hex('#ffe9a0'),
  smoke: hex('#eadfe6'),

  // Marshmallows.
  marsh: hex('#fffaf2'),
  marshShade: hex('#d9c8dc'),
  marshWarm: hex('#ffe0b0'),
  toast: hex('#e3a45c'),
  toastDeep: hex('#9b5a2c'),
  char: hex('#2f2228'),

  // Knights' odds and ends.
  skin: hex('#eeb593'),
  skinShade: hex('#b9756c'),
  blush: hex('#e88d7c'),
  stick: hex('#5d4636'),
  stickLit: hex('#c98a4c'),
  visor: hex('#16131f'),

  // Meadow flowers.
  daisy: hex('#fffdf4'),
  daisyShade: hex('#cfc6e4'),
  yolk: hex('#f6c544'),
  poppy: hex('#ee6f5a'),
  poppyHi: hex('#fba68a'),
  pink: hex('#f3a8c0'),
  bluebell: hex('#8f9be0'),
} as const;

// The dragon.
export const GREEN = T('#27394d', '#33524f', '#447052', '#5f8f58', '#84ad62', '#b0c976', '#dbe09a');
export const TEAL = T('#253a52', '#2e5266', '#3b7172', '#539181', '#7bb093', '#abcda7', '#d7e5c2');
export const MOSS = T('#353f4c', '#4d594c', '#6f784d', '#959c57', '#bbbb6d', '#dad38b', '#f1e7b0');
export const CORAL = T('#58284a', '#853247', '#b54645', '#da684b', '#ee8e66', '#f8b88e', '#fedfbc');
export const BELLY = T('#6a5a8a', '#8a739f', '#ae8eaf', '#d1a8b3', '#e9c2b9', '#f6dac7', '#fdf0dd');
export const PAD = T('#6d3f66', '#96506f', '#bd6878', '#db8a8a', '#eeab9f', '#f8cbb8', '#fde6d4');
export const HORN = T('#4a3944', '#70544a', '#997453', '#be9766', '#d9b580', '#eed4a3', '#fbeccb');
export const JAW = T('#4d5a66', '#768a6c', '#a3b478', '#c6d08a', '#dfe0a2', '#f0ecbc', '#fbf5d8');
export const CLAW = T('#231d2c', '#3a3040', '#574a56', '#7b6c72', '#a79a98', '#d6ccc2');

// Stone and fire.
export const ROCK = T('#1f182b', '#332941', '#4b3f58', '#675972', '#867a90', '#a89fb0', '#cdc6d0');
export const HEAT = T('#1a0a14', '#3b0f17', '#6e1a16', '#a52c15', '#d44b17', '#f0741f', '#fb9c33', '#ffc257', '#ffe08a', '#fff6cf');

/*
 * Granov's metal: not a grey ramp but a mirror. Plate that faces the sky
 * shows the sky (white haze at the horizon, cooler overhead); plate that
 * faces the ground shows a hard dark band, then the sunlit meadow.
 */
export const STEEL_SKY = T('#5f7088', '#7b8ea4', '#9aafc0', '#b9cdd6', '#d8e6e6', '#f2f6ee', '#ffffff');
export const STEEL_GROUND = T('#222737', '#333b4d', '#485162', '#606a76', '#788382', '#929a8a');
export const GILT_SKY = T('#7a5a3c', '#a8803f', '#cfa548', '#e9c768', '#f8e39a', '#fff6d4');
export const GILT_GROUND = T('#2c1f24', '#4a3128', '#6d4a2c', '#8f6a34', '#b08a42');
export const ENAMEL_SKY = T('#7a2436', '#a3303a', '#c8473f', '#e3705a', '#f4a58a', '#fde0cc');
export const ENAMEL_GROUND = T('#2a1226', '#451a2c', '#621f30', '#7e2a33', '#96403c');
export const MAIL = T('#252a3a', '#3d4658', '#5b677a', '#8491a2', '#b4c0c8', '#e2e9e6');
export const LEATHER = T('#2e2030', '#4a2f31', '#6c4434', '#8f5f3c', '#b38049', '#d6a663', '#f0cf90');
export const CLOAK = T('#2b1a33', '#472139', '#6a2b3f', '#8e3b44', '#b0564e', '#cf7d66', '#ebb08e');
export const CLOAK_BLUE = T('#1f2440', '#2c3559', '#3d4d78', '#536b96', '#7590b3', '#a2bccf', '#d3e2e4');
export const CLOAK_OCHRE = T('#35263a', '#5a3b3a', '#84583a', '#ad7a3f', '#cf9f4d', '#e7c66f', '#f8e7a4');

// Meadow.
export const GRASS = T('#2f4d58', '#3d6657', '#528355', '#72a05a', '#9bbb66', '#c5d27c', '#e8e3a2');
export const GRASS_FAR = T('#7d9aa6', '#8fae9f', '#a6c19a', '#c0d09b', '#dadca6', '#efe3b8');
