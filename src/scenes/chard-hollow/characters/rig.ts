import { type Color, hex } from '../../../engine/color';
import { cyc, LOOP } from '../timing';
import { rand } from '../../../engine/rng';

/** Rotate (x, y) about a pivot. Used to bend a character's upper body as a unit. */
export function rotator(px: number, py: number, ang: number) {
  const c = Math.cos(ang);
  const s = Math.sin(ang);
  return (x: number, y: number): [number, number] => {
    const dx = x - px;
    const dy = y - py;
    return [px + dx * c - dy * s, py + dx * s + dy * c];
  };
}

/**
 * Blinks at hashed moments: `n` blink slots per loop, each lasting `dur`
 * seconds. Deterministic and periodic.
 */
export function blinking(t: number, seed: number, n = 5, dur = 0.14): boolean {
  for (let i = 0; i < n; i++) {
    const at = ((i + 0.15 + rand(seed, i) * 0.7) / n) * LOOP;
    const d = t - at;
    if (d >= 0 && d < dur) return true;
  }
  return false;
}

/** Local time inside a cycle repeating `n` times per loop, in seconds. */
export function local(t: number, n: number, offset = 0): number {
  return cyc(t, n, offset) * (LOOP / n);
}

export const EYE: Color = hex('#141312');
export const GLINT: Color = hex('#f4f1e6');
export const NOSE: Color = hex('#1b1918');
export const PINK: Color = hex('#d48e86');
