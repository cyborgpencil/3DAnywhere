import { describe, expect, it } from 'vitest';
import type { ExtrudeFeature, LinearPatternFeature } from '@3da/core';
import { createFakeKernel } from './fakeKernel';
import type { KernelProfile2D } from '../protocol/types';

function boxProfile(id: string, w: number, h: number): KernelProfile2D {
  return {
    id,
    closed: true,
    areaMm2: w * h,
    boundsMm: { minX: 0, maxX: w, minY: 0, maxY: h },
    planeOriginMm: { x: 0, y: 0, z: 0 },
    planeNormal: { x: 0, y: 0, z: 1 },
    planeXAxis: { x: 1, y: 0, z: 0 },
    loopsMm: [],
  };
}

describe('FakeKernel linear pattern', () => {
  it('replays Join (disjoint & overlapping volumes), New bodies (.1..N), Total mode, and suppress', async () => {
    const kernel = createFakeKernel();
    const extrude: ExtrudeFeature = {
      id: 'ex-1',
      name: 'Extrude 1',
      suppressed: false,
      kind: 'extrude',
      sketchId: 'sk-1',
      profileId: null,
      distanceMm: 10,
      direction: 'positive',
    };
    const profiles = { 'sk-1': boxProfile('sk-1', 10, 10) };

    const joinDisjoint: LinearPatternFeature = {
      id: 'pat-1',
      name: 'Pattern 1',
      suppressed: false,
      kind: 'linear-pattern',
      bodyId: 'ex-1',
      direction: { kind: 'base', axis: 'x' },
      count: 5,
      distanceMode: 'spacing',
      distanceMm: 20,
      result: 'join',
    };
    const r1 = await kernel.rebuild({
      features: [extrude, joinDisjoint],
      profiles,
      rollback: { mode: 'end' },
    });
    expect(r1.status).toBe('ok');
    expect(r1.shapes).toHaveLength(1);
    expect(r1.shapes[0]?.volumeMm3).toBeCloseTo(5000, 3);
    expect(r1.shapes[0]?.boundingBoxMm.max.x).toBe(90);

    const overlap = await kernel.rebuild({
      features: [extrude, { ...joinDisjoint, count: 3, distanceMm: 5 }],
      profiles,
      rollback: { mode: 'end' },
    });
    expect(overlap.shapes[0]?.volumeMm3).toBeCloseTo(2000, 3);

    const newBodies = await kernel.rebuild({
      features: [
        extrude,
        {
          ...joinDisjoint,
          id: 'pat-2',
          direction: { kind: 'base', axis: 'y', flip: true },
          count: 4,
          distanceMode: 'total',
          distanceMm: 60,
          result: 'new-bodies',
        },
      ],
      profiles,
      rollback: { mode: 'end' },
    });
    expect(newBodies.shapes.map((s) => s.featureId)).toEqual([
      'ex-1',
      'pat-2.1',
      'pat-2.2',
      'pat-2.3',
    ]);
    expect(newBodies.shapes[3]?.boundingBoxMm.min.y).toBe(-60);
  });
});
