import type { SceneDefinition } from '../types';
import { H, Scene, W } from './scene';
import { EV, LOOP } from './timing';

const giraffeBiting: SceneDefinition = {
  id: 'giraffe-biting',
  title: 'Cloud Bite — a thirsty giraffe on the savannah',
  width: W,
  height: H,
  loopSeconds: LOOP,
  notes: 'Seed: Man Ray, Assemblage, palatine. Reference: assets/giraffe-biting/giraffe-biting-open-a-raincloud-to-guzzle-its-sweet-water.webp.',
  posterTime: EV.drink + 2.4,
  create: () => new Scene(),
};

export default giraffeBiting;
