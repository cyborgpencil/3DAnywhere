import { describe, expect, it } from 'vitest';
import { cutDirectionIntoBody, defaultTargetMeshes, friendlyRebuildMessage } from './cutDirection';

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

describe('defaultTargetMeshes', () => {
  const a = { featureId: 'a', ...box(0, 10) };
  const b = { featureId: 'b', ...box(0, 10) };
  const c = { featureId: 'c', ...box(0, 10) };

  it('uses only the newest body when nothing is picked', () => {
    expect(defaultTargetMeshes([a, b, c], [])).toEqual([c]);
    expect(defaultTargetMeshes([], [])).toEqual([]);
  });

  it('uses the picked bodies when there are any', () => {
    expect(defaultTargetMeshes([a, b, c], ['a', 'b'])).toEqual([a, b]);
  });

  it('keeps the cut direction of the newest body when older bodies sit far away', () => {
    // Two boxes far on the -x side and one small screw head near x = 130: judged against every
    // body the plane at x = 130 sits past the centre and flips; judged against the newest it does not.
    const far = {
      featureId: 'far',
      mesh: { positionsMm: new Float32Array([0, 0, 0, 50, 0, 0, 100, 0, 0]) },
    };
    const head = {
      featureId: 'head',
      mesh: { positionsMm: new Float32Array([130, 0, 0, 133, 0, 0, 150, 0, 0]) },
    };
    const plane = { origin: { x: 130, y: 0, z: 0 }, normal: { x: 1, y: 0, z: 0 } };
    expect(cutDirectionIntoBody(plane, [far, head])).toBe('negative');
    expect(cutDirectionIntoBody(plane, defaultTargetMeshes([far, head], []))).toBe('positive');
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
