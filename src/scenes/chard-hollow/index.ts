import type { SceneDefinition } from '../types';
import { H, W } from './layout';
import { Scene } from './scene';
import { LOOP } from './timing';

const chardHollow: SceneDefinition = {
  id: 'chard-hollow',
  title: 'Chard Hollow — a rainy-day diorama',
  width: W,
  height: H,
  loopSeconds: LOOP,
  notes: 'Seed: Jacob Hashimoto, American impressionism, swiss chard. References: assets/pic1.jpg, assets/pic2.jpg.',
  posterTime: 14,
  create: () => new Scene(),
};

export default chardHollow;
