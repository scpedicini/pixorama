import { type SceneDefinition, validateDefinition } from './types';

/**
 * Every scene, loaded lazily so each lives in its own bundle chunk and only
 * the one being shown is downloaded and constructed.
 *
 * To add a scene: create `src/scenes/<id>/index.ts` exporting a default
 * SceneDefinition, then add one line here. See docs/adding-a-scene.md.
 */
export const SCENES: Record<string, () => Promise<{ default: SceneDefinition }>> = {
  'giraffe-biting': () => import('./giraffe-biting'),
  'dragon-oven': () => import('./dragon-oven'),
  'dragon-oven-2': () => import('./dragon-oven-2'),
  mossflower: () => import('./mossflower'),
  'standing-room': () => import('./standing-room'),
  'cactus-dance': () => import('./cactus-dance'),
  starter: () => import('./starter'),
};

/**
 * Used where a scene is needed but none was named: the snapshot tool, and old
 * `?t=…` links. Explicit, so reordering SCENES can't change what they show.
 */
export const DEFAULT_SCENE_ID = 'mossflower';

/**
 * Registered and playable by URL (`?scene=starter`), but left out of the
 * catalogue: the starter is a template to copy, not a diorama to show, and
 * the first Dragon Oven has been superseded by Dragon Oven 2.
 */
export const UNLISTED: ReadonlySet<string> = new Set(['starter', 'dragon-oven']);

export function sceneIds(): string[] {
  return Object.keys(SCENES);
}

/** The scenes shown in the catalogue, in order. */
export function catalogueIds(): string[] {
  return sceneIds().filter((id) => !UNLISTED.has(id));
}

export async function loadScene(id: string = DEFAULT_SCENE_ID): Promise<SceneDefinition> {
  const loader = SCENES[id];
  if (!loader) throw new Error(`Unknown scene "${id}". Available: ${sceneIds().join(', ')}`);
  const def = (await loader()).default;
  if (def.id !== id) throw new Error(`Scene registered as "${id}" declares id "${def.id}"`);
  validateDefinition(def);
  return def;
}
