import { describe, expect, it } from 'vitest';
import { formatHoleHoverReadout } from './holeHoverReadout';

describe('formatHoleHoverReadout', () => {
  it('writes the display unit once', () => {
    expect(formatHoleHoverReadout({ x: 25.4, y: 12.7 }, 'in', 0.001)).toBe('X 1.000 · Y 0.500 in');
    expect(formatHoleHoverReadout({ x: 10, y: 20 }, 'mm', 0.01)).toBe('X 10.00 · Y 20.00 mm');
    expect(formatHoleHoverReadout({ x: 25.4, y: 12.7 }, 'in', 0.001)).not.toContain('in in');
  });
});
