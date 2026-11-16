import { fract, TAU } from './math';

/**
 * Seamless-loop timekeeping, bound to one loop length.
 *
 * Every animated quantity in a scene should be a function of loop time
 * t ∈ [0, seconds). Nothing integrates state frame-to-frame, so
 * frame(t) === frame(t + seconds) by construction. To keep motion continuous
 * across the wrap, everything periodic must complete a whole number of cycles
 * per loop: use `cyc(t, n)` rather than `t * speed`.
 *
 * Each scene creates one of these in its own `timing.ts` and imports the
 * helpers from there, so scenes can have different loop lengths.
 */
export interface Loop {
  readonly seconds: number;
  /** Wrap any time into [0, seconds). */
  wrap(t: number): number;
  /** Phase in [0,1) of something cycling exactly `n` times per loop (n must be an integer). */
  cyc(t: number, n: number, offset?: number): number;
  /** Sine oscillator with exactly `n` periods per loop. */
  osc(t: number, n: number, offset?: number): number;
  /** Stepped frame index: `frames` frames, cycling `n` times per loop. */
  step(t: number, n: number, frames: number, offset?: number): number;
  /** Seconds since a once-per-loop event at `at`, wrapping across the seam. */
  since(t: number, at: number): number;
  /** Local time in seconds inside a cycle that repeats `n` times per loop. */
  local(t: number, n: number, offset?: number): number;
}

export function createLoop(seconds: number): Loop {
  if (!Number.isFinite(seconds) || seconds <= 0) throw new Error(`Loop length must be a positive number of seconds, got ${seconds}`);
  // Closures (not methods) so scenes can destructure the helpers freely.
  const wrap = (t: number) => {
    const w = t % seconds;
    return w < 0 ? w + seconds : w;
  };
  const cyc = (t: number, n: number, offset = 0) => fract((t * n) / seconds + offset);
  const osc = (t: number, n: number, offset = 0) => Math.sin(TAU * cyc(t, n, offset));
  const step = (t: number, n: number, frames: number, offset = 0) => Math.floor(cyc(t, n, offset) * frames) % frames;
  const since = (t: number, at: number) => wrap(t - at);
  const local = (t: number, n: number, offset = 0) => cyc(t, n, offset) * (seconds / n);
  return Object.freeze({ seconds, wrap, cyc, osc, step, since, local });
}
