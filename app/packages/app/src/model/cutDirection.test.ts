import { describe, expect, it } from 'vitest';
import { cutDirectionIntoBody, friendlyRebuildMessage } from './cutDirection';

function box(z0: number, z1: number) {
  return {
    mesh: {
      positionsMm: new Float32Array([-10, -10, z0, 10, -10, z0, 10, 10, z1, -10, 10, z1]),
    },
  };
}

describe('cutDirectionIntoBody', () => {
  const top = { origin: { x: 0, y: 0, z: 20 }, normal: { x: 0, y: 0, z: 1 } };

  it('cuts down (negative) from a sketch on the top face of the body', () => {
    expect(cutDirectionIntoBody(top, [box(0, 20)])).toBe('negative');
  });

  it('cuts up (positive) when the body sits above the sketch plane', () => {
    expect(cutDirectionIntoBody({ ...top, origin: { x: 0, y: 0, z: 0 } }, [box(0, 20)])).toBe(
      'positive',
    );
  });

  it('follows a flipped plane normal', () => {
    expect(
      cutDirectionIntoBody({ origin: { x: 0, y: 0, z: 0 }, normal: { x: 0, y: 0, z: -1 } }, [
        box(0, 20),
      ]),
    ).toBe('negative');
  });

  it('defaults to positive with no body', () => {
    expect(cutDirectionIntoBody(top, [])).toBe('positive');
  });
});

describe('friendlyRebuildMessage', () => {
  it('rewrites the unchanged-volume cut error and leaves others alone', () => {
    expect(friendlyRebuildMessage('Cut operation left target volume unchanged.')).toContain(
      'removed no material',
    );
    expect(friendlyRebuildMessage('Result volume is invalid or negative.')).toBe(
      'Result volume is invalid or negative.',
    );
  });
});
