import { describe, expect, it } from 'vitest';
import type { LinearPatternFeature } from '@3da/core';
import { resolvePatternInstanceTransforms, transformPointByPattern } from './patternTransforms';

const BASE: LinearPatternFeature = {
  id: 'pat-1',
  name: 'Pattern 1',
  suppressed: false,
  kind: 'linear-pattern',
  bodyId: 'ex-1',
  direction: { kind: 'base', axis: 'x' },
  count: 3,
  distanceMode: 'spacing',
  distanceMm: 10,
  result: 'join',
};

describe('patternTransforms', () => {
  it('resolves linear, grid, and circular transforms + point transforms', () => {
    const lin = resolvePatternInstanceTransforms(BASE);
    expect(lin).toEqual([
      { kind: 'translate', deltaMm: { x: 10, y: 0, z: 0 } },
      { kind: 'translate', deltaMm: { x: 20, y: 0, z: 0 } },
    ]);

    const grid = resolvePatternInstanceTransforms({
      ...BASE,
      arrangement: 'grid',
      count: 2,
      direction2: { kind: 'base', axis: 'y' },
      count2: 3,
      distanceMode2: 'total',
      distance2Mm: 20,
    });
    expect(grid).toHaveLength(5);
    expect(grid[4]).toEqual({ kind: 'translate', deltaMm: { x: 10, y: 20, z: 0 } });

    const circBodyCenter = resolvePatternInstanceTransforms(
      {
        ...BASE,
        arrangement: 'circular',
        count: 4,
        circularAxis: { kind: 'base', axis: 'z' },
        totalAngleDeg: 360,
        centerMode: 'body-center',
      },
      undefined,
      { min: { x: 0, y: 0, z: 0 }, max: { x: 20, y: 40, z: 10 } },
    );
    expect(circBodyCenter).toHaveLength(3);
    expect(circBodyCenter[0]).toEqual({
      kind: 'rotate',
      angleDeg: 90,
      originMm: { x: 10, y: 20, z: 5 },
      axisDir: { x: 0, y: 0, z: 1 },
    });

    const firstRot = circBodyCenter[0];
    expect(firstRot).toBeDefined();
    if (!firstRot) return;
    const rotPt = transformPointByPattern({ x: 20, y: 20, z: 5 }, firstRot);
    expect(rotPt.x).toBeCloseTo(10, 6);
    expect(rotPt.y).toBeCloseTo(30, 6);
    expect(rotPt.z).toBeCloseTo(5, 6);

    const circPointNormal = resolvePatternInstanceTransforms({
      ...BASE,
      arrangement: 'circular',
      count: 3,
      angleMode: 'spacing',
      totalAngleDeg: 45,
      direction: { kind: 'base', axis: 'z', flip: true },
      circularAxis: {
        kind: 'point-normal',
        originMm: { x: 5, y: 5, z: 10 },
        dir: { x: 0, y: 0, z: 2 },
      },
    });
    expect(circPointNormal).toEqual([
      {
        kind: 'rotate',
        angleDeg: 45,
        originMm: { x: 5, y: 5, z: 10 },
        axisDir: { x: 0, y: 0, z: -1 },
      },
      {
        kind: 'rotate',
        angleDeg: 90,
        originMm: { x: 5, y: 5, z: 10 },
        axisDir: { x: 0, y: 0, z: -1 },
      },
    ]);
  });

  it('rejects grid count > 200 and circular total angle > 360', () => {
    expect(() =>
      resolvePatternInstanceTransforms({
        ...BASE,
        arrangement: 'grid',
        count: 20,
        count2: 11,
        direction2: { kind: 'base', axis: 'y' },
        distance2Mm: 10,
      }),
    ).toThrow(/200/);
    expect(() =>
      resolvePatternInstanceTransforms({
        ...BASE,
        arrangement: 'circular',
        count: 5,
        angleMode: 'spacing',
        totalAngleDeg: 100,
      }),
    ).toThrow(/360/);
  });
});
