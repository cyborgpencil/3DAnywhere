import { describe, expect, it } from 'vitest';
import { computeTiltFromOrientation } from './tilt';

describe('computeTiltFromOrientation', () => {
  it('reports unavailable when sensor readings are null or non-finite', () => {
    expect(computeTiltFromOrientation(null, 0).status).toBe('unavailable');
    expect(computeTiltFromOrientation(Number.NaN, 10).status).toBe('unavailable');
  });

  it('reports level within 3 deg, slight up to 8 deg, and tilted warning above 8 deg', () => {
    const level = computeTiltFromOrientation(1.5, -1.0);
    expect(level.status).toBe('level');
    expect(level.tiltDeg ?? 99).toBeLessThanOrEqual(3);

    const flippedLevel = computeTiltFromOrientation(179, 0);
    expect(flippedLevel.status).toBe('level');

    const slight = computeTiltFromOrientation(5, 0);
    expect(slight.status).toBe('slight');

    const tilted = computeTiltFromOrientation(14, 0);
    expect(tilted.status).toBe('tilted');
    expect(tilted.message).toMatch(/hold camera square/i);
  });
});
