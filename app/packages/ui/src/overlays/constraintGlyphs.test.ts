import { describe, expect, it } from 'vitest';
import { constraintSwapLabel, constraintSwapTarget } from './constraintGlyphs';

describe('constraint glyph swap targets (DESIGN.md §8)', () => {
  it('swaps H↔V and parallel↔perpendicular only', () => {
    expect(constraintSwapTarget('horizontal')).toBe('vertical');
    expect(constraintSwapTarget('vertical')).toBe('horizontal');
    expect(constraintSwapTarget('parallel')).toBe('perpendicular');
    expect(constraintSwapTarget('perpendicular')).toBe('parallel');
    expect(constraintSwapTarget('coincident')).toBeNull();
    expect(constraintSwapLabel('horizontal')).toBe('Swap to Vertical');
    expect(constraintSwapLabel('tangent')).toBeNull();
  });
});
