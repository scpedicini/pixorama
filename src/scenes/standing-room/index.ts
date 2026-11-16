import type { SceneDefinition } from '../types';
import { H, W } from './layout';
import { Scene } from './scene';
import { LOOP } from './timing';

const standingRoom: SceneDefinition = {
  id: 'standing-room',
  title: 'Standing Room Only — an overfull world spills into space',
  width: W,
  height: H,
  loopSeconds: LOOP,
  notes: 'Seed: Ben Nicholson, Naive art, literary pirate.',
  posterTime: 13.2,
  create: () => new Scene(),
};

export default standingRoom;
