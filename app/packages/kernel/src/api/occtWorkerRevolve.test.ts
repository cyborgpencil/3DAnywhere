import { describe, expect, it } from 'vitest';
import { setOC } from 'replicad';
import initOpenCascade from 'replicad-opencascadejs';
import type { KernelProfile2D } from '../protocol/types';
import { tessellateStoredShape } from '../occt-worker/solidIo';
import { runRebuild } from '../occt-worker/solidRebuild';
import { createSolidSession, disposeSolidSession } from '../occt-worker/solidSession';

describe('OcctWorkerKernel Revolve', () => {
  it('replays 360° full, 180° partial caps, two-sides cut, and crossing-axis rollback in real OCCT WASM', async () => {
    setOC(await initOpenCascade());
    const session = createSolidSession();
    try {
      const boxProfile: KernelProfile2D = {
        id: 'sk-box',
        closed: true,
        boundsMm: { minX: 0, minY: 0, maxX: 40, maxY: 30 },
        areaMm2: 1200,
        planeOriginMm: { x: 0, y: 0, z: 0 },
        planeNormal: { x: 0, y: 0, z: 1 },
        planeXAxis: { x: 1, y: 0, z: 0 },
        loopsMm: [
          {
            pointsMm: [
              { x: 0, y: 0 },
              { x: 40, y: 0 },
              { x: 40, y: 30 },
              { x: 0, y: 30 },
            ],
            startMm: { x: 0, y: 0 },
            segmentsMm: [
              { kind: 'line', endMm: { x: 40, y: 0 }, entityId: 'e-bottom' },
              { kind: 'line', endMm: { x: 40, y: 30 }, entityId: 'e-right' },
              { kind: 'line', endMm: { x: 0, y: 30 }, entityId: 'e-top' },
              { kind: 'line', endMm: { x: 0, y: 0 }, entityId: 'e-left' },
            ],
          },
        ],
      };

      const revXzProfile: KernelProfile2D = {
        id: 'sk-rev-xz',
        closed: true,
        boundsMm: { minX: 10, minY: 0, maxX: 30, maxY: 20 },
        areaMm2: 400,
        planeOriginMm: { x: 0, y: 0, z: 0 },
        planeNormal: { x: 0, y: -1, z: 0 },
        planeXAxis: { x: 1, y: 0, z: 0 },
        axisLinesMm: {
          'ax-z': { startMm: { x: 0, y: -5 }, endMm: { x: 0, y: 25 } },
        },
        loopsMm: [
          {
            pointsMm: [
              { x: 10, y: 0 },
              { x: 30, y: 0 },
              { x: 30, y: 20 },
              { x: 10, y: 20 },
            ],
          },
        ],
      };

      const revFull = runRebuild(session, {
        profiles: { 'sk-rev-xz': revXzProfile },
        features: [
          {
            id: 'rev-full',
            name: 'Revolve 1',
            suppressed: false,
            kind: 'revolve',
            sketchId: 'sk-rev-xz',
            profileId: null,
            axis: { kind: 'line', entityId: 'ax-z' },
            angleMode: 'full',
            angleDeg: 360,
            flip: false,
            operation: 'new-body',
          },
        ],
      });
      expect(revFull.status).toBe('ok');
      const expectedFullVol = 2 * Math.PI * 20 * 400;
      expect(
        Math.abs((revFull.shapes[0]?.volumeMm3 ?? 0) - expectedFullVol) / expectedFullVol,
      ).toBeLessThan(0.001);
      expect(revFull.featureReports[0]?.taggedFaces).toBeUndefined();

      const revHalf = runRebuild(session, {
        profiles: { 'sk-rev-xz': revXzProfile },
        features: [
          {
            id: 'rev-half',
            name: 'Revolve 2',
            suppressed: false,
            kind: 'revolve',
            sketchId: 'sk-rev-xz',
            profileId: null,
            axis: { kind: 'base', axis: 'z' },
            angleMode: 'one-side',
            angleDeg: 180,
            flip: false,
            operation: 'new-body',
          },
        ],
      });
      expect(revHalf.status).toBe('ok');
      const expectedHalfVol = Math.PI * 20 * 400;
      expect(
        Math.abs((revHalf.shapes[0]?.volumeMm3 ?? 0) - expectedHalfVol) / expectedHalfVol,
      ).toBeLessThan(0.001);
      const halfRoles = revHalf.featureReports[0]?.taggedFaces?.map((f) => f.role) ?? [];
      expect(halfRoles.sort()).toEqual(['cap:end', 'cap:start']);
      const halfMesh = tessellateStoredShape(
        session,
        revHalf.shapes[0]?.handleId ?? '',
        'standard',
      );
      expect(halfMesh.faceGroups?.some((g) => g.role === 'cap:start' && g.planar === true)).toBe(
        true,
      );
      expect(halfMesh.faceGroups?.some((g) => g.role === 'cap:end' && g.planar === true)).toBe(
        true,
      );
      expect(halfMesh.faceGroups?.some((g) => g.planar === false && g.role === undefined)).toBe(
        true,
      );

      // Two-sides (90 + 45 = 135 deg) + Cut from existing Extrude box
      const cutRingProfile: KernelProfile2D = {
        ...revXzProfile,
        id: 'sk-rev-cut',
        boundsMm: { minX: 15, minY: 0, maxX: 25, maxY: 10 },
        areaMm2: 100,
        loopsMm: [
          {
            pointsMm: [
              { x: 15, y: 0 },
              { x: 25, y: 0 },
              { x: 25, y: 10 },
              { x: 15, y: 10 },
            ],
          },
        ],
      };
      const revCutRes = runRebuild(session, {
        profiles: { 'sk-box': boxProfile, 'sk-rev-cut': cutRingProfile },
        features: [
          {
            id: 'ex-base',
            name: 'Extrude 1',
            suppressed: false,
            kind: 'extrude',
            sketchId: 'sk-box',
            profileId: null,
            distanceMm: 10,
            direction: 'positive',
          },
          {
            id: 'rev-cut',
            name: 'Revolve 3',
            suppressed: false,
            kind: 'revolve',
            sketchId: 'sk-rev-cut',
            profileId: null,
            axis: { kind: 'base', axis: 'z' },
            angleMode: 'two-sides',
            angleDeg: 90,
            angle2Deg: 45,
            flip: false,
            operation: 'cut',
            targetBodyIds: ['ex-base'],
          },
        ],
      });
      expect(revCutRes.status).toBe('ok');
      expect(revCutRes.shapes).toHaveLength(1);
      expect(revCutRes.shapes[0]?.volumeMm3).toBeGreaterThan(8800);
      expect(revCutRes.shapes[0]?.volumeMm3).toBeLessThan(9000);

      // Crossing axis fails and keeps last good solid
      const crossProfile: KernelProfile2D = {
        ...revXzProfile,
        id: 'sk-cross',
        boundsMm: { minX: -10, minY: 0, maxX: 10, maxY: 20 },
        loopsMm: [
          {
            pointsMm: [
              { x: -10, y: 0 },
              { x: 10, y: 0 },
              { x: 10, y: 20 },
              { x: -10, y: 20 },
            ],
          },
        ],
      };
      const rolledBack = runRebuild(session, {
        profiles: { 'sk-cross': crossProfile },
        features: [
          {
            id: 'rev-bad',
            name: 'Revolve Bad',
            suppressed: false,
            kind: 'revolve',
            sketchId: 'sk-cross',
            profileId: null,
            axis: { kind: 'base', axis: 'z' },
            angleMode: 'full',
            angleDeg: 360,
            flip: false,
            operation: 'new-body',
          },
        ],
      });
      expect(rolledBack.status).toBe('rolled-back');
      expect(rolledBack.rolledBackToLastGood).toBe(true);
      expect(rolledBack.shapes[0]?.volumeMm3).toBe(revCutRes.shapes[0]?.volumeMm3);
      expect(rolledBack.error?.message).toContain('cross');
    } finally {
      disposeSolidSession(session);
    }
  }, 30_000);
});
