import { hex, ramp } from '../../engine/color';

/** One place for every colour in the scene. Pick a small, deliberate palette. */
export const P = {
  skyTop: hex('#1f2a44'),
  skyLow: hex('#5b5f7e'),
  moon: hex('#f3ecd2'),
  hillFar: hex('#363c5a'),
  hillNear: hex('#262b40'),
  water: hex('#2f3a55'),
  waterHi: hex('#9aa6c4'),
  fog: hex('#7b819e'),
  rain: hex('#b9c2dc'),
  lamp: hex('#ffcf7a'),
  ink: hex('#141625'),
} as const;

export const RAMPS = {
  boat: ramp('#7a4e34'),
  sail: ramp('#d9cfb4'),
  post: ramp('#4a3a30'),
};
