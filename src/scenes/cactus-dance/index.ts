import type { SceneDefinition } from '../types';
import { H, Scene, W } from './scene';
import { LOOP } from './timing';

const cactusDance: SceneDefinition = {
  id: 'cactus-dance',
  title: 'Cactus Fiesta — a desert dance on a floating mesa',
  description:
    "Part Cactuar from Final Fantasy, part the desert map in Super Mario Bros. 3, where the cacti do a little booty dance.",
  width: W,
  height: H,
  loopSeconds: LOOP,
  notes: 'Seed: Edwin Lord Weeks, Art Brut, lees. Reference: assets/cactus-dance/cactus-dance.png.',
  posterTime: 22.5,
  create: () => new Scene(),
};

export default cactusDance;
