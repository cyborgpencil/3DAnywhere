import { describe, expect, it } from 'vitest';
import { constraintIndentPx, formatConstraintLabel } from './constraintRows';

describe('outliner constraint rows', () => {
  it('indents constraint rows one level deeper than their sketch row', () => {
    expect(constraintIndentPx(2)).toBe(4 + 3 * 14 + 76);
    expect(constraintIndentPx(3) - constraintIndentPx(2)).toBe(14);
    expect(constraintIndentPx(-1)).toBe(constraintIndentPx(0));
  });

  it('shows labels in sentence case', () => {
    expect(formatConstraintLabel('horizontal')).toBe('Horizontal');
    expect(formatConstraintLabel(' vertical ')).toBe('Vertical');
    expect(formatConstraintLabel('point on line')).toBe('Point on line');
    expect(formatConstraintLabel('')).toBe('Constraint');
  });
});
