import { type Color, hex } from '../../engine/color';

/**
 * Midday savannah under a white sun: a pale cerulean sky that bleaches to
 * peach at the horizon, ochre clay, and a giraffe in burnt orange and cream.
 * The only cool, wet colours in the picture belong to the cloud and its water.
 */
export const P = {
  sky0: hex('#3f8fc4'),
  sky1: hex('#62a8d4'),
  sky2: hex('#8ec2dd'),
  sky3: hex('#bcd8db'),
  sky4: hex('#e6dcc0'),
  sky5: hex('#f4d2a2'),
  sun: hex('#fffdf0'),
  sunHalo: hex('#fff2c2'),
  sunRing: hex('#d9c9a8'),

  hillFar: hex('#d6b49a'),
  hillFarLit: hex('#ebcdb0'),
  hillNear: hex('#c4946e'),
  hillNearLit: hex('#ddb185'),
  hillShade: hex('#a97d66'),
  farTree: hex('#8a7a5a'),

  plainFar: hex('#e8c48c'),
  clay: hex('#d9a05c'),
  clayLit: hex('#ecc283'),
  clayHi: hex('#f6d9a0'),
  clayLo: hex('#bd8346'),
  crack: hex('#6e3d22'),
  crackLo: hex('#4e2816'),
  wet: hex('#8c5a35'),
  wetLo: hex('#5e3a22'),
  shadow: hex('#5d4a72'),

  water0: hex('#24638f'),
  water1: hex('#3a8cc2'),
  water2: hex('#6ab8e4'),
  water3: hex('#aee0f7'),
  water4: hex('#e4f8ff'),

  grass0: hex('#7a5a2c'),
  grass1: hex('#a8823f'),
  grass2: hex('#cfab5e'),
  grass3: hex('#ead08a'),
  shrub0: hex('#5c4630'),
  shrub1: hex('#806a44'),
  shrub2: hex('#a8925c'),
  stone0: hex('#8a6f5c'),
  stone1: hex('#b3977c'),
  stone2: hex('#d8c0a0'),

  bark0: hex('#3e2c22'),
  bark1: hex('#5f4433'),
  bark2: hex('#86664a'),
  leaf0: hex('#3d4628'),
  leaf1: hex('#58622f'),
  leaf2: hex('#788240'),
  leaf3: hex('#9a9f55'),

  bird: hex('#6b4a2c'),
  birdLit: hex('#a87a45'),
  bill: hex('#e0402a'),
  vulture: hex('#3b2e2c'),
  vultureLit: hex('#6a5546'),
  ruff: hex('#e2d6c4'),
  antelope: hex('#a46a3c'),
  antelopeLit: hex('#cf9558'),
  dust: hex('#e9cc98'),
  dustLo: hex('#c99b62'),

  frog0: hex('#3f4a22'),
  frog1: hex('#66732f'),
  frog2: hex('#919d45'),
  frogBelly: hex('#e8c95a'),
  beetle0: hex('#1b1820'),
  beetle1: hex('#3a3646'),
  beetleHi: hex('#9a96b4'),
  dung0: hex('#5a3e26'),
  dung1: hex('#7d5a38'),
  dung2: hex('#9e7a50'),

  // Giraffe.
  hoof: hex('#3a2418'),
  mane: hex('#8a4520'),
  maneLo: hex('#4e2412'),
  tuft: hex('#2e1a10'),
  nose: hex('#5a3a2c'),
  mouth: hex('#5a2232'),
  tongue: hex('#4e2c66'),
  tongueHi: hex('#7c5596'),
  eye: hex('#1e130e'),
  eyeHi: hex('#fffaf0'),
  lash: hex('#1a100a'),
  tooth: hex('#f4ecd8'),

  // Cloud interior where it's been bitten.
  hole0: hex('#1f2335'),
  hole1: hex('#363c56'),

  ink: hex('#2a1810'),
  inkCool: hex('#2c3048'),
} as const;

/** Giraffe patches, darkest first. */
export const PATCH: readonly Color[] = [hex('#5a2610'), hex('#7d3417'), hex('#a24c1e'), hex('#c2692a'), hex('#d98a3c')];
/** The cream network between patches, darkest first. */
export const CREAM: readonly Color[] = [hex('#96714f'), hex('#c29f73'), hex('#dfc596'), hex('#f2e0b8'), hex('#fff4da')];
/** Cumulus, from its rain-heavy belly to its sunlit crown. */
export const CLOUD_T: readonly Color[] = [hex('#4b5272'), hex('#687190'), hex('#8f98b3'), hex('#bcc2d4'), hex('#e3e7f0'), hex('#ffffff')];
/** The same cloud once it has lost its water: paler, warmer. */
export const CLOUD_DRY: readonly Color[] = [hex('#a7a8b8'), hex('#bdbecb'), hex('#d2d3dc'), hex('#e5e5ea'), hex('#f5f4f4'), hex('#ffffff')];
/** Water, deep to glint. */
export const WATER: readonly Color[] = [P.water0, P.water1, P.water2, P.water3, P.water4];
