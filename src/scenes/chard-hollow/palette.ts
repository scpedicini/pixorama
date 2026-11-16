import { hex, ramp } from '../../engine/color';

/**
 * Palette notes.
 *
 * Seed: "Jacob Hashimoto, American impressionism, swiss chard".
 * - American impressionism (Hassam's rainy avenues, Twachtman's greys): a
 *   low-contrast pearl-and-moss world where the only saturated notes are
 *   warm lights and their streaked reflections.
 * - Swiss chard: the accent colours. Crimson, saffron, magenta and ivory
 *   stems against inky green leaves turn up on the kites, cloaks, and the
 *   garden itself.
 */
export const P = {
  skyTop: hex('#7f918f'),
  skyMid: hex('#a3b3ab'),
  skyLow: hex('#b9c5b6'),
  glow: hex('#e8d6a2'),
  fog: hex('#adbbb2'),
  fogCool: hex('#93a5a0'),
  fogDeep: hex('#7d918c'),

  farTree: hex('#94a69f'),
  farTree2: hex('#869a93'),
  midTree: hex('#6c8279'),
  midTreeDark: hex('#5b7068'),

  hill: hex('#8a9c86'),
  hillDark: hex('#7a8d78'),

  grass: hex('#5d6b44'),
  grassLight: hex('#717f4e'),
  grassDark: hex('#435331'),
  grassDeep: hex('#33412a'),
  moss: hex('#7c8a45'),
  mud: hex('#6a5a44'),
  mudDark: hex('#4f4436'),
  mudWet: hex('#5a5048'),
  path: hex('#86765c'),
  stone: hex('#8b8d84'),
  stoneDark: hex('#676a64'),
  stoneLight: hex('#a9aa9e'),

  bark: hex('#5e5446'),
  barkDark: hex('#463f35'),
  barkDeep: hex('#342f29'),
  barkLight: hex('#7a6f5c'),
  barkMoss: hex('#6c7745'),

  leaf: hex('#577347'),
  leafDark: hex('#3e5638'),
  leafDeep: hex('#2f4430'),
  leafLight: hex('#7b9461'),
  leafPale: hex('#8fa37a'),

  water: hex('#7c9294'),
  waterDeep: hex('#566a6d'),
  waterHi: hex('#cdd8d0'),

  lampIron: hex('#2e2b29'),
  lampGlass: hex('#ffd77a'),
  flame: hex('#fff3c4'),
  warm: hex('#ffbe5c'),
  warmDeep: hex('#e0883a'),
  window: hex('#f6c46a'),
  fire: hex('#ff9a3c'),
  ember: hex('#d8452c'),

  // Swiss chard: the accent family.
  chardCrimson: hex('#c3374f'),
  chardSaffron: hex('#e9ad3c'),
  chardMagenta: hex('#c84b85'),
  chardIvory: hex('#ece2c4'),
  chardOrange: hex('#dd6d3a'),
  chardLeaf: hex('#2f5a3a'),
  chardLeafLight: hex('#467a4b'),
  chardLeafDark: hex('#21402b'),

  rain: hex('#d6e0da'),
  rainWarm: hex('#ffe2a6'),

  ink: hex('#22201d'),
  inkCool: hex('#1d2326'),
} as const;

export const CHARD_STEMS = [P.chardCrimson, P.chardSaffron, P.chardMagenta, P.chardIvory, P.chardOrange];

/** Shared ramps for characters and props. */
export const RAMPS = {
  badgerGrey: ramp('#7f8384'),
  badgerWhite: ramp('#e2e0d4'),
  badgerBlack: ramp('#2e3032', 0.8, 1.35),
  cloakOlive: ramp('#6f6b3e'),
  cloakMoss: ramp('#5e6b45'),
  cloakCrimson: ramp('#7a3440'),
  cloakSlate: ramp('#55606a'),
  hoodGrey: ramp('#737b7f'),
  mouseFur: ramp('#a07f60'),
  mousePink: ramp('#d89c90'),
  robeGreen: ramp('#717548'),
  squirrel: ramp('#b9622d'),
  squirrelCream: ramp('#ead2a8'),
  hedgehogSpine: ramp('#5c4b3c'),
  hedgehogFace: ramp('#c8a883'),
  apron: ramp('#b9ae8f'),
  hare: ramp('#a48f75'),
  hareLight: ramp('#d8c9ae'),
  frog: ramp('#7f9c4b'),
  frogBelly: ramp('#d6d19a'),
  straw: ramp('#cdae63'),
  owl: ramp('#7c6b56'),
  owlFace: ramp('#c9b796'),
  wood: ramp('#7b5c3e'),
  woodDark: ramp('#5a4330'),
  iron: ramp('#3b3a39', 0.8, 1.5),
  wicker: ramp('#a5824f'),
  satchel: ramp('#6a6a3c'),
  leather: ramp('#6b4a32'),
};
