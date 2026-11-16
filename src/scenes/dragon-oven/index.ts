import type { SceneDefinition } from '../types';
import { H, Scene, W } from './scene';
import { LOOP } from './timing';

const dragonOven: SceneDefinition = {
  id: 'dragon-oven',
  title: 'The Dragon Oven — marshmallows over a cannulated stomach',
  width: W,
  height: H,
  loopSeconds: LOOP,
  notes: 'Seed: Agnes Lawrence Pelton, Environmental art, genus Cyclophorus. Reference: assets/dragon-oven/dragon-oven.png.',
  posterTime: 21.6,
  create: () => new Scene(),
};

export default dragonOven;
