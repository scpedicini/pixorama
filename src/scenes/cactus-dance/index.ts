import type { SceneDefinition } from '../types';
import { H, Scene, W } from './scene';
import { LOOP } from './timing';

const cactusDance: SceneDefinition = {
  id: 'cactus-dance',
  title: 'Cactus Fiesta — a desert dance on a floating mesa',
  width: W,
  height: H,
  loopSeconds: LOOP,
  notes: 'Seed: Edwin Lord Weeks, Art Brut, lees. Reference: assets/cactus-dance/cactus-dance.png.',
  posterTime: 22.5,
  create: () => new Scene(),
};

export default cactusDance;
