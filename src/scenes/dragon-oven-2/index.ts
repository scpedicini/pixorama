import type { SceneDefinition } from '../types';
import { H, Scene, W } from './scene';
import { LOOP } from './timing';

const dragonOven2: SceneDefinition = {
  id: 'dragon-oven-2',
  title: 'Dragon Oven — marshmallows over a cannulated stomach',
  description:
    "Cannulated cows and harkonnen have portholes cut into their bodies so vets can reach inside and check on their digestion. But if you give a dragon one you get a furnace for roasting marshmallows.",
  width: W,
  height: H,
  loopSeconds: LOOP,
  notes: 'Seed: Adi Granov, Romanticism, overabundance. Reference: assets/dragon-oven/cannulated-dragon.webp.',
  posterTime: 22,
  create: () => new Scene(),
};

export default dragonOven2;
