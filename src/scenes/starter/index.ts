import type { SceneDefinition } from '../types';
import { H, StarterScene, W } from './scene';
import { LOOP } from './timing';

const starter: SceneDefinition = {
  id: 'starter',
  title: 'Starter — a template scene',
  width: W,
  height: H,
  loopSeconds: LOOP,
  notes: 'Minimal example to copy when starting a new scene.',
  posterTime: 5,
  create: () => new StarterScene(),
};

export default starter;
