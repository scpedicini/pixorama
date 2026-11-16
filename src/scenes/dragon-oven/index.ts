import type { SceneDefinition } from '../types';
import { H, Scene, W } from './scene';
import { LOOP } from './timing';

const dragonOven: SceneDefinition = {
  id: 'dragon-oven',
  title: 'The Dragon Oven — marshmallows over a cannulated stomach',
  description:
    "Cannulated cows and harkonnen have portholes cut into their bodies so vets can reach inside and check on their digestion. But if you give a dragon one you get a furnace for roasting marshmallows.",
  width: W,
  height: H,
  loopSeconds: LOOP,
  notes: 'Seed: Agnes Lawrence Pelton, Environmental art, genus Cyclophorus. Reference: assets/dragon-oven/dragon-oven.png.',
  posterTime: 21.6,
  create: () => new Scene(),
};

export default dragonOven;
