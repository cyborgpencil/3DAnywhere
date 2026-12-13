import { describe, expect, it } from 'vitest';
import { setOC } from 'replicad';
import initOpenCascade from 'replicad-opencascadejs';
import type { MoveFeature } from '@3da/core';
import type { KernelProfile2D } from '../protocol/types';
import { runRebuild } from '../occt-worker/solidRebuild';
import { createSolidSession, disposeSolidSession } from '../occt-worker/solidSession';
import { createFakeKernel } from '../fake/fakeKernel';

function makeBoxProfile(w = 40, h = 30): KernelProfile2D {
  return {
    id: 'sk-origin',
    closed: true,
    boundsMm: { minX: 0, minY: 0, maxX: w, maxY: h },
    planeOriginMm: { x: 0, y: 0, z: 0 },
    planeNormal: { x: 0, y: 0, z: 1 },
    planeXAxis: { x: 1, y: 0, z: 0 },
    loopsMm: [
      {
        pointsMm: [
          { x: 0, y: 0 },
          { x: w, y: 0 },
          { x: w, y: h },
          { x: 0, y: h },
        ],
      },
    ],
  };
}

describe('OCCT & FakeKernel custom Transform pivotMm for Rotate & Scale', () => {
  it('rotates and scales around custom corner pivotMm in OCCT without moving the anchor corner', async () => {
    const oc = await initOpenCascade();
    setOC(oc);
    const session = createSolidSession();

    try {
      const extrude = {
        id: 'ex-box',
        name: 'Extrude 1',
        suppressed: false,
        kind: 'extrude' as const,
        sketchId: 'sk-origin',
        profileId: null,
        distanceMm: 20,
        direction: 'positive' as const,
      };
      const rotCorner: MoveFeature = {
        id: 'mv-rot-corner',
        name: 'Rotate 1',
        suppressed: false,
        kind: 'move',
        targetKind: 'solid',
        targetIds: ['ex-box'],
        deltaMm: { x: 0, y: 0, z: 0 },
        rotationDeg: { x: 0, y: 0, z: 90 },
        pivotMm: { x: 0, y: 0, z: 0 },
      };
      const rotRes = runRebuild(session, {
        profiles: { 'sk-origin': makeBoxProfile(40, 30) },
        features: [extrude, rotCorner],
      });
      expect(rotRes.status).toBe('ok');
      const rBox = rotRes.shapes[0]?.boundingBoxMm;
      expect(rBox?.min.x).toBeCloseTo(-30, 2);
      expect(rBox?.max.x).toBeCloseTo(0, 2);
      expect(rBox?.min.y).toBeCloseTo(0, 2);
      expect(rBox?.max.y).toBeCloseTo(40, 2);
      expect(rBox?.min.z).toBeCloseTo(0, 2);
      expect(rBox?.max.z).toBeCloseTo(20, 2);

      // Contrast with default center pivot (rotationDeg without pivotMm)
      const rotDefault: MoveFeature = {
        id: 'mv-rot-center',
        name: 'Rotate center',
        suppressed: false,
        kind: 'move',
        targetKind: 'solid',
        targetIds: ['ex-box'],
        deltaMm: { x: 0, y: 0, z: 0 },
        rotationDeg: { x: 0, y: 0, z: 90 },
      };
      const defRes = runRebuild(session, {
        profiles: { 'sk-origin': makeBoxProfile(40, 30) },
        features: [extrude, rotDefault],
      });
      const dBox = defRes.shapes[0]?.boundingBoxMm;
      const dCx = ((dBox?.min.x ?? 0) + (dBox?.max.x ?? 0)) / 2;
      const dCy = ((dBox?.min.y ?? 0) + (dBox?.max.y ?? 0)) / 2;
      expect(dCx).toBeCloseTo(20, 2);
      expect(dCy).toBeCloseTo(15, 2);

      // Uniform 2x scale around corner (0, 0, 0) keeps corner pinned at (0, 0, 0)
      const scaleCorner: MoveFeature = {
        id: 'mv-scale-corner',
        name: 'Scale 1',
        suppressed: false,
        kind: 'move',
        targetKind: 'solid',
        targetIds: ['ex-box'],
        deltaMm: { x: 0, y: 0, z: 0 },
        scale: { x: 2, y: 2, z: 2 },
        pivotMm: { x: 0, y: 0, z: 0 },
      };
      const scRes = runRebuild(session, {
        profiles: { 'sk-origin': makeBoxProfile(40, 30) },
        features: [extrude, scaleCorner],
      });
      expect(scRes.status).toBe('ok');
      const sBox = scRes.shapes[0]?.boundingBoxMm;
      expect(sBox?.min.x).toBeCloseTo(0, 2);
      expect(sBox?.max.x).toBeCloseTo(80, 2);
      expect(sBox?.min.y).toBeCloseTo(0, 2);
      expect(sBox?.max.y).toBeCloseTo(60, 2);
      expect(sBox?.min.z).toBeCloseTo(0, 2);
      expect(sBox?.max.z).toBeCloseTo(40, 2);
    } finally {
      disposeSolidSession(session);
    }
  }, 60_000);

  it('matches custom pivotMm bounding box in FakeKernel', async () => {
    const fake = createFakeKernel();
    const extrude = {
      id: 'ex-box',
      name: 'Extrude 1',
      suppressed: false,
      kind: 'extrude' as const,
      sketchId: 'sk-origin',
      profileId: null,
      distanceMm: 20,
      direction: 'positive' as const,
    };
    const scaleCorner: MoveFeature = {
      id: 'mv-scale-corner',
      name: 'Scale 1',
      suppressed: false,
      kind: 'move',
      targetKind: 'solid',
      targetIds: ['ex-box'],
      deltaMm: { x: 0, y: 0, z: 0 },
      scale: { x: 2, y: 2, z: 2 },
      pivotMm: { x: 0, y: 0, z: 0 },
    };
    const res = await fake.rebuild({
      profiles: { 'sk-origin': makeBoxProfile(40, 30) },
      features: [extrude, scaleCorner],
    });
    expect(res.shapes[0]?.boundingBoxMm.min).toEqual({ x: 0, y: 0, z: 0 });
    expect(res.shapes[0]?.boundingBoxMm.max).toEqual({ x: 80, y: 60, z: 40 });
  });
});
