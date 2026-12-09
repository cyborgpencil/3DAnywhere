import { describe, expect, it } from 'vitest';
import type { ExtrudeFeature } from '@3da/core';
import type { KernelProfile2D } from '../protocol/types';
import { createFakeKernel } from './fakeKernel';

function rectProfile(id: string, x0: number, y0: number, x1: number, y1: number): KernelProfile2D {
  return {
    id,
    closed: true,
    areaMm2: Math.abs((x1 - x0) * (y1 - y0)),
    boundsMm: {
      minX: Math.min(x0, x1),
      maxX: Math.max(x0, x1),
      minY: Math.min(y0, y1),
      maxY: Math.max(y0, y1),
    },
    planeOriginMm: { x: 0, y: 0, z: 0 },
    planeNormal: { x: 0, y: 0, z: 1 },
    planeXAxis: { x: 1, y: 0, z: 0 },
    loopsMm: [
      {
        pointsMm: [
          { x: x0, y: y0 },
          { x: x1, y: y0 },
          { x: x1, y: y1 },
          { x: x0, y: y1 },
        ],
        startMm: { x: x0, y: y0 },
        segmentsMm: [
          { kind: 'line', endMm: { x: x1, y: y0 } },
          { kind: 'line', endMm: { x: x1, y: y1 } },
          { kind: 'line', endMm: { x: x0, y: y1 } },
          { kind: 'line', endMm: { x: x0, y: y0 } },
        ],
      },
    ],
  };
}

describe('FakeKernel split (Face and Body modes)', () => {
  it('replays face and body splits with parity to OCCT worker', async () => {
    const kernel = createFakeKernel();
    const profiles = {
      'sk-target': rectProfile('sk-target', 0, 0, 40, 20),
      'sk-tool': rectProfile('sk-tool', 15, -5, 25, 25),
      'sk-far': rectProfile('sk-far', 100, 0, 120, 10),
    };
    const targetEx: ExtrudeFeature = {
      id: 'ex-target',
      name: 'Extrude 1',
      suppressed: false,
      kind: 'extrude',
      sketchId: 'sk-target',
      profileId: null,
      distanceMm: 10,
      direction: 'positive',
    };
    const toolEx: ExtrudeFeature = {
      id: 'ex-tool',
      name: 'Extrude 2',
      suppressed: false,
      kind: 'extrude',
      sketchId: 'sk-tool',
      profileId: null,
      distanceMm: 20,
      direction: 'positive',
    };
    const farEx: ExtrudeFeature = {
      id: 'ex-far',
      name: 'Extrude 3',
      suppressed: false,
      kind: 'extrude',
      sketchId: 'sk-far',
      profileId: null,
      distanceMm: 10,
      direction: 'positive',
    };

    const faceRes = await kernel.rebuild({
      profiles,
      features: [
        targetEx,
        toolEx,
        {
          id: 'sp-face',
          name: 'Split 1',
          suppressed: false,
          kind: 'split',
          bodyId: 'ex-target',
          tool: {
            kind: 'face',
            face: { kind: 'face', featureId: 'ex-tool', role: 'cap:start' },
            offsetMm: -4,
          },
          keep: 'both',
        },
      ],
    });
    expect(faceRes.error).toBeUndefined();
    expect(faceRes.status).toBe('ok');
    expect(faceRes.shapes.map((s) => s.featureId)).toEqual(['sp-face.A', 'sp-face.B', 'ex-tool']);
    expect(faceRes.shapes[0]?.volumeMm3).toBeCloseTo(3200, 0);
    expect(faceRes.shapes[1]?.volumeMm3).toBeCloseTo(4800, 0);

    const bodyRes = await kernel.rebuild({
      profiles,
      features: [
        targetEx,
        toolEx,
        {
          id: 'sp-body',
          name: 'Split 2',
          suppressed: false,
          kind: 'split',
          bodyId: 'ex-target',
          tool: { kind: 'body', toolBodyId: 'ex-tool' },
          keep: 'both',
        },
      ],
    });
    expect(bodyRes.status).toBe('ok');
    expect(bodyRes.shapes.map((s) => s.featureId)).toEqual(['sp-body.A', 'sp-body.B', 'ex-tool']);
    expect(bodyRes.shapes[0]?.volumeMm3).toBeCloseTo(6000, 0);
    expect(bodyRes.shapes[1]?.volumeMm3).toBeCloseTo(2000, 0);

    const disjoint = await kernel.rebuild({
      profiles,
      features: [
        targetEx,
        farEx,
        {
          id: 'sp-disjoint',
          name: 'Split 3',
          suppressed: false,
          kind: 'split',
          bodyId: 'ex-target',
          tool: { kind: 'body', toolBodyId: 'ex-far' },
          keep: 'both',
        },
      ],
    });
    expect(disjoint.status).toBe('rolled-back');
    expect(disjoint.error?.message).toBe('tool body does not cross the body');

    // Tilted face split conserves total volume across A and B, and reports a miss when outside.
    const tilted = await kernel.rebuild({
      profiles,
      features: [
        targetEx,
        {
          id: 'sp-tilted',
          name: 'Split 4',
          suppressed: false,
          kind: 'split',
          bodyId: 'ex-target',
          tool: {
            kind: 'face',
            face: { kind: 'face', featureId: 'ex-target', role: 'cap:end' },
            offsetMm: -5,
            tiltUDeg: 15,
          },
          keep: 'both',
        },
      ],
    });
    expect(tilted.status).toBe('ok');
    expect(tilted.shapes.map((s) => s.featureId)).toEqual(['sp-tilted.A', 'sp-tilted.B']);
    const sumVol = (tilted.shapes[0]?.volumeMm3 ?? 0) + (tilted.shapes[1]?.volumeMm3 ?? 0);
    expect(sumVol).toBeCloseTo(8000, 0);

    const tiltedMiss = await kernel.rebuild({
      profiles,
      features: [
        targetEx,
        {
          id: 'sp-tilted-miss',
          name: 'Split 5',
          suppressed: false,
          kind: 'split',
          bodyId: 'ex-target',
          tool: {
            kind: 'face',
            face: { kind: 'face', featureId: 'ex-target', role: 'cap:end' },
            offsetMm: 20,
            tiltUDeg: 10,
          },
          keep: 'both',
        },
      ],
    });
    expect(tiltedMiss.status).toBe('rolled-back');
    expect(tiltedMiss.error?.message).toBe('plane does not cross the body');
  });
});
