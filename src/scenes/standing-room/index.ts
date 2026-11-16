import type { SceneDefinition } from '../types';
import { H, W } from './layout';
import { Scene } from './scene';
import { LOOP } from './timing';

const standingRoom: SceneDefinition = {
  id: 'standing-room',
  title: 'Standing Room Only — an overfull world spills into space',
  description:
    "On a truly flat world, overpopulation eventually squeezes people off the edges in a waterfall of humanity, and land near the center is worth a fortune. It takes coastal erosion to a whole new level.",
  width: W,
  height: H,
  loopSeconds: LOOP,
  notes: 'Seed: Ben Nicholson, Naive art, literary pirate.',
  posterTime: 13.2,
  create: () => new Scene(),
};

export default standingRoom;
