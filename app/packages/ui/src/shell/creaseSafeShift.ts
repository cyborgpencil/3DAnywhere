import { computeCoarseMenuLeft, DESKTOP_MIN_WIDTH } from './layout';

/**
 * Horizontal shift (px) that keeps a menu centred on its anchor wholly inside the anchor's half
 * of the fold crease and clear of the side rails, on the inner screen (< 1000 px wide or a touch /
 * pen pointer). Returns 0 on the desktop layout. Measure with the shift reset to 0.
 */
export function measureCreaseSafeShiftX(el: HTMLElement): number {
  const coarse = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;
  const viewportWidth = globalThis.innerWidth;
  if (!coarse && viewportWidth >= DESKTOP_MIN_WIDTH) return 0;
  const rect = el.getBoundingClientRect();
  // Whole-pixel width so the rounded left edge never pushes the right edge into the crease zone;
  // the shift itself stays sub-pixel so the left edge lands exactly on the bound.
  const left = computeCoarseMenuLeft(
    rect.left + rect.width / 2,
    Math.ceil(rect.width),
    viewportWidth,
  );
  return left - rect.left;
}
