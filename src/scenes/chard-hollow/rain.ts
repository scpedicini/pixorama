import { Rain, type RainLayer } from '../../fx/rain';
import { H, HORIZON, W } from './layout';
import { P } from './palette';
import { clock } from './timing';

/** Chard Hollow's three depths of rain. */
export const RAIN_LAYERS: Record<'far' | 'mid' | 'near', RainLayer> = {
  far: { count: 340, nMin: 34, nMax: 44, len: 4, alpha: 0.28, land: null, seed: 1, shelter: 0.85 },
  mid: { count: 170, nMin: 50, nMax: 62, len: 7, alpha: 0.42, land: [HORIZON + 30, 300], seed: 2, shelter: 0.75 },
  near: { count: 46, nMin: 66, nMax: 80, len: 15, alpha: 0.55, land: [300, H + 4], seed: 3, shelter: 0, head: true },
};

/** Canopy shelter: rain is thinner under the oak. */
function sheltered(x: number, y: number): boolean {
  return x < 330 - (y - 60) * 0.2 && y > 50;
}

export function createRain(): Rain {
  return new Rain({
    loop: clock,
    width: W,
    height: H,
    colors: { rain: P.rain, warm: P.rainWarm, ripple: P.waterHi },
    sheltered,
  });
}
