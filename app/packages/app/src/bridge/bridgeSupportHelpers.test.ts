import { describe, expect, it } from 'vitest';
import { isSameBodySelfIntersection } from './bridgeSupportHelpers';

const HIT = {
  bodyId: 'ex-1',
  startMm: { x: 68, y: 32, z: 20 },
  endMm: { x: 92, y: 32, z: 20 },
  lengthMm: 24,
} as const;

describe('isSameBodySelfIntersection', () => {
  it('returns true when sameBodyDetected targets a single body matching the self-intersection', () => {
    expect(
      isSameBodySelfIntersection({
        sameBodyDetected: true,
        targetBodyIds: ['ex-1'],
        selfIntersection: HIT,
      }),
    ).toBe(true);
  });

  it('returns true when sameBodyDetected targets a single body and hit bodyId is null', () => {
    expect(
      isSameBodySelfIntersection({
        sameBodyDetected: true,
        targetBodyIds: ['ex-1'],
        selfIntersection: { ...HIT, bodyId: null },
      }),
    ).toBe(true);
  });

  it('returns false when self-intersection crosses a different body', () => {
    expect(
      isSameBodySelfIntersection({
        sameBodyDetected: true,
        targetBodyIds: ['ex-1'],
        selfIntersection: { ...HIT, bodyId: 'ex-2' },
      }),
    ).toBe(false);
  });

  it('returns false for multi-body, support, or empty self-intersection cases', () => {
    expect(
      isSameBodySelfIntersection({
        sameBodyDetected: false,
        targetBodyIds: ['ex-1'],
        selfIntersection: HIT,
      }),
    ).toBe(false);
    expect(
      isSameBodySelfIntersection({
        sameBodyDetected: true,
        targetBodyIds: ['ex-1', 'ex-2'],
        selfIntersection: HIT,
      }),
    ).toBe(false);
    expect(
      isSameBodySelfIntersection({
        sameBodyDetected: true,
        targetBodyIds: ['ex-1'],
        selfIntersection: null,
      }),
    ).toBe(false);
  });
});
