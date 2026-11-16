/**
 * Touch-first: the main pointer is a finger and nothing can hover (phones, and
 * tablets without a trackpad). Capability, not user agent: iPadOS Safari reports
 * a Mac user agent, and an iPad with a trackpad or a touchscreen laptop with a
 * mouse should get the desktop treatment. Matches the CSS
 * `@media (hover: none) and (pointer: coarse)`.
 */
export const TOUCH_FIRST = '(hover: none) and (pointer: coarse)';

export function isTouchFirst(): boolean {
  return typeof matchMedia === 'function' && matchMedia(TOUCH_FIRST).matches;
}
