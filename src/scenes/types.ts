import type { PixelBuffer } from '../engine/buffer';

/**
 * A running scene. `render` must:
 *  - accept any finite time in seconds (wrap it into the loop yourself),
 *  - overwrite every pixel of `out` (which is exactly width × height),
 *  - depend only on `t` — never on what was rendered before — so the loop is
 *    seamless and any frame can be rendered in any order.
 */
export interface SceneInstance {
  render(t: number, out: PixelBuffer): void;
}

/** Static description of a scene plus a factory. Construct heavy assets in `create()`, not at import time. */
export interface SceneDefinition {
  /** URL-safe id, used as `?scene=<id>` and `SCENE=<id>`. */
  id: string;
  title: string;
  /** One or two sentences on what the scene is, shown on the catalogue tag under the subtitle. Optional. */
  description?: string;
  /** Native art resolution in pixels (positive integers). Shown at the largest whole-number scale that fits. */
  width: number;
  height: number;
  /** Loop length in seconds. */
  loopSeconds: number;
  /** Credits for the design seed, references, etc. Shown on the picker's label. Optional. */
  notes?: string;
  /** The loop time used for the picker thumbnail (default: half-way through the loop). */
  posterTime?: number;
  create(): SceneInstance;
}

/** Throws if a definition breaks the contract above. */
export function validateDefinition(def: SceneDefinition): void {
  const fail = (msg: string) => {
    throw new Error(`Scene "${def.id}": ${msg}`);
  };
  if (!/^[a-z0-9][a-z0-9-]*$/.test(def.id)) fail('id must be lowercase letters, digits and dashes');
  if (!Number.isInteger(def.width) || def.width <= 0) fail('width must be a positive integer');
  if (!Number.isInteger(def.height) || def.height <= 0) fail('height must be a positive integer');
  if (!Number.isFinite(def.loopSeconds) || def.loopSeconds <= 0) fail('loopSeconds must be a positive number');
  if (def.posterTime !== undefined && !(def.posterTime >= 0 && def.posterTime < def.loopSeconds)) fail('posterTime must be within [0, loopSeconds)');
}
