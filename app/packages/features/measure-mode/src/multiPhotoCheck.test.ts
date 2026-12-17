import { describe, expect, it } from 'vitest';
import { compareScaleReadings } from './multiPhotoCheck';

describe('compareScaleReadings', () => {
  it('returns match when two photos agree within 2%', () => {
    const cmp = compareScaleReadings(
      { photoLabel: 'front.png', featureLabel: 'width', valueMm: 50 },
      { photoLabel: 'side.png', featureLabel: 'width', valueMm: 50.4 },
    );
    expect(cmp).not.toBeNull();
    expect(cmp?.status).toBe('match');
    expect(cmp?.mismatchPct).toBeLessThan(1);
    expect(cmp?.meanMm).toBeCloseTo(50.2, 4);
  });

  it('returns warn between 2% and 5% mismatch', () => {
    const cmp = compareScaleReadings(
      { photoLabel: 'a.png', featureLabel: 'span', valueMm: 100 },
      { photoLabel: 'b.png', featureLabel: 'span', valueMm: 103.5 },
    );
    expect(cmp?.status).toBe('warn');
  });

  it('returns mismatch above 5%', () => {
    const cmp = compareScaleReadings(
      { photoLabel: 'a.png', featureLabel: 'span', valueMm: 100 },
      { photoLabel: 'b.png', featureLabel: 'span', valueMm: 112 },
    );
    expect(cmp?.status).toBe('mismatch');
    expect(cmp?.message).toContain('Mismatch');
  });

  it('returns null for non-positive or non-finite inputs', () => {
    expect(
      compareScaleReadings(
        { photoLabel: 'a.png', featureLabel: 'x', valueMm: 0 },
        { photoLabel: 'b.png', featureLabel: 'x', valueMm: 50 },
      ),
    ).toBeNull();
    expect(
      compareScaleReadings(
        { photoLabel: 'a.png', featureLabel: 'x', valueMm: 50 },
        { photoLabel: 'b.png', featureLabel: 'x', valueMm: Number.NaN },
      ),
    ).toBeNull();
  });
});
