import { describe, expect, it } from 'vitest';
import { prefersReducedMotion } from './reducedMotion';

describe('prefersReducedMotion', () => {
  it('reads prefers-reduced-motion: reduce and fails safe', () => {
    expect(
      prefersReducedMotion((q) => ({ matches: q === '(prefers-reduced-motion: reduce)' })),
    ).toBe(true);
    expect(prefersReducedMotion(() => ({ matches: false }))).toBe(false);
    expect(
      prefersReducedMotion(() => {
        throw new Error('no media');
      }),
    ).toBe(false);
    // Node has no matchMedia: motion stays on.
    expect(prefersReducedMotion()).toBe(false);
  });
});
