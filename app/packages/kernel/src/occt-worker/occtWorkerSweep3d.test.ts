import { describe, expect, it } from 'vitest';
import { setOC } from 'replicad';
import initOpenCascade from 'replicad-opencascadejs';
import type { ExtrudeFeature, SweepFeature } from '@3da/core';
import type { KernelProfile2D } from '../protocol/types';
import { runRebuild } from './solidRebuild';
import { createSolidSession, disposeSolidSession } from './solidSession';

function circleProfile(id: string, radiusMm: number): KernelProfile2D {
  return {
    id,
    closed: true,
    areaMm2: Math.PI * radiusMm * radiusMm,
    boundsMm: { minX: -radiusMm, maxX: radiusMm, minY: -radiusMm, maxY: radiusMm },
    planeOriginMm: { x: 0, y: 0, z: 0 },
    planeNormal: { x: 0, y: 0, z: 1 },
    planeXAxis: { x: 1, y: 0, z: 0 },
    loopsMm: [
      {
        pointsMm: [],
        segmentsMm: [{ kind: 'circle', centerMm: { x: 0, y: 0 }, radiusMm }],
      },
    ],
  };
}

describe('OCCT 3D sketch sweep and coplanar extrude', () => {
  it('sweeps a planar circle profile along a non-planar 3D wire (line + 3D arc + spline)', async () => {
    const oc = await initOpenCascade();
    setOC(oc);
    const session = createSolidSession();
    try {
      const pathProfile: KernelProfile2D = {
        id: 'sk3d-path',
        closed: false,
        boundsMm: { minX: 0, minY: 0, maxX: 60, maxY: 40 },
        curves3dMm: [
          {
            id: 'sk3d-path:c3d:0',
            closed: false,
            segments: [
              { kind: 'line', startMm: { x: 0, y: 0, z: 0 }, endMm: { x: 0, y: 0, z: 25 } },
              {
                kind: 'arc3',
                startMm: { x: 0, y: 0, z: 25 },
                midMm: { x: 12, y: 0, z: 38 },
                endMm: { x: 25, y: 0, z: 40 },
              },
              {
                kind: 'spline',
                pointsMm: [
                  { x: 25, y: 0, z: 40 },
                  { x: 40, y: 12, z: 42 },
                  { x: 55, y: 24, z: 50 },
                ],
                mode: 'through',
              },
            ],
          },
        ],
      };
      const sweepFeature: SweepFeature = {
        id: 'sw-3d',
        name: 'Sweep 3D',
        kind: 'sweep',
        suppressed: false,
        profileSketchId: 'sk-circle',
        pathSketchId: 'sk3d-path',
        operation: 'new-body',
      };
      const result = runRebuild(session, {
        features: [sweepFeature],
        profiles: {
          'sk-circle': circleProfile('sk-circle', 4),
          'sk3d-path': pathProfile,
        },
        rollback: { mode: 'end' },
      });
      expect(result.status).toBe('ok');
      expect(result.featureReports[0]?.status).toBe('ok');
      expect(result.shapes.length).toBe(1);
      const shape = result.shapes[0];
      expect(shape).toBeDefined();
      expect(shape?.volumeMm3 ?? 0).toBeGreaterThan(2000);
      expect(shape?.boundingBoxMm.max.x ?? 0).toBeGreaterThan(50);
      expect(shape?.boundingBoxMm.max.y ?? 0).toBeGreaterThan(20);
      expect(shape?.boundingBoxMm.max.z ?? 0).toBeGreaterThan(45);
    } finally {
      disposeSolidSession(session);
    }
  }, 60_000);

  it('extrudes a tilted coplanar profile extracted on an arbitrary 3D plane', async () => {
    const oc = await initOpenCascade();
    setOC(oc);
    const session = createSolidSession();
    try {
      const invSqrt2 = Math.SQRT1_2;
      const tiltedProfile: KernelProfile2D = {
        id: 'sk3d-coplanar',
        closed: true,
        areaMm2: 400,
        boundsMm: { minX: -10, minY: -10, maxX: 10, maxY: 10 },
        planeOriginMm: { x: 10, y: 10, z: 15 },
        planeNormal: { x: 0, y: -invSqrt2, z: invSqrt2 },
        planeXAxis: { x: 1, y: 0, z: 0 },
        loopsMm: [
          {
            pointsMm: [
              { x: -10, y: -10 },
              { x: 10, y: -10 },
              { x: 10, y: 10 },
              { x: -10, y: 10 },
            ],
          },
        ],
      };
      const extrudeFeature: ExtrudeFeature = {
        id: 'ex-3d',
        name: 'Extrude 3D',
        kind: 'extrude',
        suppressed: false,
        sketchId: 'sk3d-coplanar',
        profileId: null,
        distanceMm: 10,
        direction: 'positive',
      };
      const result = runRebuild(session, {
        features: [extrudeFeature],
        profiles: { 'sk3d-coplanar': tiltedProfile },
        rollback: { mode: 'end' },
      });
      expect(result.status).toBe('ok');
      expect(result.featureReports[0]?.status).toBe('ok');
      expect(result.shapes[0]?.volumeMm3).toBeCloseTo(4000, -1);
    } finally {
      disposeSolidSession(session);
    }
  }, 60_000);
});
