import type { SceneDefinition } from '../types';
import { H, Scene, W } from './scene';
import { EV, LOOP } from './timing';

const giraffeBiting: SceneDefinition = {
  id: 'giraffe-biting',
  title: 'Bite Sized Clouds — a thirsty giraffe on the savannah',
  description:
    "A thirsty giraffe waits for rain, but the cloud won't give up the goods. So it takes a bite out of the cloud, McGruff style, and (cue Attenborough) drinks the life-giving nectar pouring from an almost assuredly fatal wound.",
  width: W,
  height: H,
  loopSeconds: LOOP,
  notes: 'Seed: Man Ray, Assemblage, palatine. Reference: assets/giraffe-biting/giraffe-biting-open-a-raincloud-to-guzzle-its-sweet-water.webp.',
  posterTime: EV.drink + 2.4,
  create: () => new Scene(),
};

export default giraffeBiting;
