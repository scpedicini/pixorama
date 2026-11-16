import type { SceneDefinition } from '../types';
import { H, W } from './layout';
import { Scene } from './scene';
import { LOOP } from './timing';

const mossflower: SceneDefinition = {
  id: 'mossflower',
  title: 'Mossflower — a rainy-day diorama',
  description:
    "A little Redwall-style hollow where the woodland creatures go about their rainy day. Whatever soup the badger's cooking will never sound as good as the candied chestnuts in Brian Jacques's books.",
  width: W,
  height: H,
  loopSeconds: LOOP,
  notes: 'Seed: Jacob Hashimoto, American impressionism, swiss chard. References: assets/pic1.jpg, assets/pic2.jpg.',
  posterTime: 14,
  create: () => new Scene(),
};

export default mossflower;
