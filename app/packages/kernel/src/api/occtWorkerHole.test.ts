import { describe, expect, it } from 'vitest';
import { setOC } from 'replicad';
import initOpenCascade from 'replicad-opencascadejs';
import { rotateVec3EulerDeg, type HoleFeature, type MoveFeature } from '@3da/core';
import type { KernelProfile2D } from '../protocol/types';
import { runRebuild } from '../occt-worker/solidRebuild';
import { createSolidSession, disposeSolidSession } from '../occt-worker/solidSession';
import { createFakeKernel } from '../fake/fakeKernel';
import {
  holePointWorld,
  orthonormalizePlane,
  resolveHoleFaceAndTarget,
} from '../rebuild/holeHelpers';

function makeBoxProfile(w = 40, h = 30): KernelProfile2D {
  return {
    id: 'sk-box',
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
        startMm: { x: 0, y: 0 },
        segmentsMm: [
          { kind: 'line', endMm: { x: w, y: 0 }, entityId: 'e-front' },
          { kind: 'line', endMm: { x: w, y: h }, entityId: 'e-right' },
          { kind: 'line', endMm: { x: 0, y: h }, entityId: 'e-back' },
          { kind: 'line', endMm: { x: 0, y: 0 }, entityId: 'e-left' },
        ],
      },
    ],
  };
}

function makeAngledWedgeProfile(): KernelProfile2D {
  return {
    id: 'sk-wedge',
    closed: true,
    boundsMm: { minX: 0, minY: 0, maxX: 40, maxY: 30 },
    planeOriginMm: { x: 0, y: 0, z: 0 },
    planeNormal: { x: 0, y: -1, z: 0 },
    planeXAxis: { x: 1, y: 0, z: 0 },
    loopsMm: [
      {
        pointsMm: [
          { x: 0, y: 0 },
          { x: 40, y: 0 },
          { x: 40, y: 10 },
          { x: 0, y: 30 },
        ],
        startMm: { x: 0, y: 0 },
        segmentsMm: [
          { kind: 'line', endMm: { x: 40, y: 0 }, entityId: 'w-bottom' },
          { kind: 'line', endMm: { x: 40, y: 10 }, entityId: 'w-right' },
          { kind: 'line', endMm: { x: 0, y: 30 }, entityId: 'w-slope' },
          { kind: 'line', endMm: { x: 0, y: 0 }, entityId: 'w-left' },
        ],
      },
    ],
  };
}

function dot(
  a: { x: number; y: number; z: number },
  b: { x: number; y: number; z: number },
): number {
  return a.x * b.x + a.y * b.y + a.z * b.z;
}

describe('Hole rotation alignment across angled, vertical, underside, and rotated-body faces', () => {
  it('cuts perpendicular holes on angled, vertical, underside, rotated-body, and direct facePlane faces in OCCT', async () => {
    const oc = await initOpenCascade();
    setOC(oc);
    const session = createSolidSession();

    try {
      const boxExtrude = {
        id: 'ex-box',
        name: 'Extrude 1',
        suppressed: false,
        kind: 'extrude' as const,
        sketchId: 'sk-box',
        profileId: null,
        operation: 'new-body' as const,
        distanceMm: 20,
        direction: 'positive' as const,
      };
      const rotDeg = { x: 35, y: 20, z: 40 };
      const rotateMove: MoveFeature = {
        id: 'mv-rot',
        name: 'Rotate 1',
        suppressed: false,
        kind: 'move',
        targetKind: 'solid',
        targetIds: ['ex-box'],
        deltaMm: { x: 0, y: 0, z: 0 },
        rotationDeg: rotDeg,
      };
      const expectedTopNormal = rotateVec3EulerDeg({ x: 0, y: 0, z: 1 }, rotDeg);

      // 1. Two-hole counterbore pattern on rotated cap:end
      const rotHole: HoleFeature = {
        id: 'hole-rot',
        name: 'Hole 1',
        suppressed: false,
        kind: 'hole',
        face: { kind: 'face', featureId: 'ex-box', role: 'cap:end' },
        targetBodyId: 'ex-box',
        pointsMm: [
          { x: -6, y: 0 },
          { x: 6, y: 0 },
        ],
        holeType: 'counterbore',
        diameterMm: 6,
        depth: 'through',
        counterboreDiameterMm: 10,
        counterboreDepthMm: 3,
      };
      const rotRes = runRebuild(session, {
        profiles: { 'sk-box': makeBoxProfile() },
        features: [boxExtrude, rotateMove, rotHole],
      });
      expect(rotRes.status).toBe('ok');
      const movedOnlyRes = runRebuild(session, {
        profiles: { 'sk-box': makeBoxProfile() },
        features: [boxExtrude, rotateMove],
      });
      expect(rotRes.shapes[0]?.volumeMm3).toBeLessThan(
        (movedOnlyRes.shapes[0]?.volumeMm3 ?? 0) - 500,
      );
      const rotatedCapFace = movedOnlyRes.shapes[0]?.faces?.find((f) => f.role === 'cap:end');
      expect(rotatedCapFace?.plane).toBeDefined();
      if (rotatedCapFace?.plane) {
        const angleRad = Math.acos(
          Math.max(-1, Math.min(1, dot(rotatedCapFace.plane.normal, expectedTopNormal))),
        );
        expect(angleRad).toBeLessThan(1e-4);
        const frame = holePointWorld(rotatedCapFace.plane, { x: 0, y: 0 });
        expect(
          Math.acos(Math.max(-1, Math.min(1, dot(frame.normal, expectedTopNormal)))),
        ).toBeLessThan(1e-4);
      }

      // 2. Vertical side face (+X side) + underside face (-Z cap:start)
      const verticalHole: HoleFeature = {
        id: 'hole-vert',
        name: 'Hole Vert',
        suppressed: false,
        kind: 'hole',
        face: { kind: 'face', featureId: 'ex-box', role: 'side:e-right' },
        targetBodyId: 'ex-box',
        pointsMm: [{ x: 0, y: 0 }],
        holeType: 'countersink',
        diameterMm: 5,
        depth: 10,
        countersinkDiameterMm: 9,
        countersinkAngleDeg: 90,
      };
      const undersideHole: HoleFeature = {
        id: 'hole-bot',
        name: 'Hole Bot',
        suppressed: false,
        kind: 'hole',
        face: { kind: 'face', featureId: 'ex-box', role: 'cap:start' },
        targetBodyId: 'ex-box',
        pointsMm: [{ x: 0, y: 0 }],
        holeType: 'simple',
        diameterMm: 6,
        depth: 8,
      };
      const vertBotRes = runRebuild(session, {
        profiles: { 'sk-box': makeBoxProfile() },
        features: [boxExtrude, verticalHole, undersideHole],
      });
      expect(vertBotRes.status).toBe('ok');
      expect(vertBotRes.shapes[0]?.volumeMm3).toBeLessThan(40 * 30 * 20 - 300);

      // 3. Angled sloped wedge face + direct facePlane fallback
      const wedgeExtrude = {
        id: 'ex-wedge',
        name: 'Wedge 1',
        suppressed: false,
        kind: 'extrude' as const,
        sketchId: 'sk-wedge',
        profileId: null,
        operation: 'new-body' as const,
        distanceMm: 30,
        direction: 'positive' as const,
      };
      const slopedHole: HoleFeature = {
        id: 'hole-slope',
        name: 'Hole Slope',
        suppressed: false,
        kind: 'hole',
        face: { kind: 'face', featureId: 'ex-wedge', role: 'side:w-slope' },
        targetBodyId: 'ex-wedge',
        pointsMm: [
          { x: -5, y: 0 },
          { x: 5, y: 0 },
        ],
        holeType: 'simple',
        diameterMm: 5,
        depth: 'through',
      };
      const wedgeRes = runRebuild(session, {
        profiles: { 'sk-wedge': makeAngledWedgeProfile() },
        features: [wedgeExtrude, slopedHole],
      });
      expect(wedgeRes.status).toBe('ok');
      const wedgeSlopeFace = wedgeRes.shapes[0]?.faces?.find((f) => f.role === 'side:w-slope');
      expect(wedgeSlopeFace?.plane).toBeDefined();
      expect(Math.abs(wedgeSlopeFace?.plane?.normal.x ?? 0)).toBeGreaterThan(0.2);
      expect(Math.abs(wedgeSlopeFace?.plane?.normal.z ?? 0)).toBeGreaterThan(0.5);

      // 4. Direct fallback facePlane (without role match in featureFaces) cuts accurately along provided normal
      const directSlopePlane = orthonormalizePlane({
        originMm: wedgeSlopeFace?.plane?.originMm ?? { x: 20, y: -15, z: 20 },
        normal: wedgeSlopeFace?.plane?.normal ?? { x: 0.4472136, y: 0, z: 0.8944272 },
        xAxis: wedgeSlopeFace?.plane?.xAxis ?? { x: 0, y: 1, z: 0 },
      });
      const directHole: HoleFeature = {
        id: 'hole-direct',
        name: 'Hole Direct',
        suppressed: false,
        kind: 'hole',
        face: { kind: 'face', featureId: 'ex-wedge', role: 'direct:untagged' },
        targetBodyId: 'ex-wedge',
        facePlane: directSlopePlane,
        pointsMm: [{ x: 0, y: 0 }],
        holeType: 'simple',
        diameterMm: 6,
        depth: 10,
      };
      const directRes = runRebuild(session, {
        profiles: { 'sk-wedge': makeAngledWedgeProfile() },
        features: [wedgeExtrude, directHole],
      });
      expect(directRes.status).toBe('ok');
      expect(directRes.shapes[0]?.volumeMm3).toBeLessThan(40 * 20 * 30 - 150);

      // 5. Counterdrill removes strictly more volume than matching-depth Counterbore alone
      const cbHole: HoleFeature = {
        id: 'hole-cb',
        name: 'Hole CB',
        suppressed: false,
        kind: 'hole',
        face: { kind: 'face', featureId: 'ex-box', role: 'cap:end' },
        targetBodyId: 'ex-box',
        pointsMm: [{ x: 0, y: 0 }],
        holeType: 'counterbore',
        diameterMm: 6,
        depth: 'through',
        counterboreDiameterMm: 12,
        counterboreDepthMm: 3,
      };
      const cdHole: HoleFeature = {
        ...cbHole,
        id: 'hole-cd',
        name: 'Hole CD',
        holeType: 'counterdrill',
        countersinkAngleDeg: 90,
      };
      const cbRes = runRebuild(session, {
        profiles: { 'sk-box': makeBoxProfile() },
        features: [boxExtrude, cbHole],
      });
      const cdRes = runRebuild(session, {
        profiles: { 'sk-box': makeBoxProfile() },
        features: [boxExtrude, cdHole],
      });
      expect(cbRes.status).toBe('ok');
      expect(cdRes.status).toBe('ok');
      expect(cdRes.shapes[0]?.faceCount ?? 0).toBeGreaterThanOrEqual(
        cbRes.shapes[0]?.faceCount ?? 0,
      );
      expect(cdRes.shapes[0]?.volumeMm3 ?? Infinity).toBeLessThan(
        (cbRes.shapes[0]?.volumeMm3 ?? 0) - 50,
      );
    } finally {
      disposeSolidSession(session);
    }
  }, 45_000);

  it('keeps FakeKernel tagged face normals rotated across MoveFeature rotationDeg', async () => {
    const fk = createFakeKernel();
    const rotDeg = { x: 30, y: -15, z: 45 };
    const expectedNormal = rotateVec3EulerDeg({ x: 0, y: 0, z: 1 }, rotDeg);
    const res = await fk.rebuild({
      profiles: { 'sk-box': makeBoxProfile() },
      features: [
        {
          id: 'ex-box',
          name: 'Extrude 1',
          suppressed: false,
          kind: 'extrude',
          sketchId: 'sk-box',
          profileId: null,
          operation: 'new-body',
          distanceMm: 20,
          direction: 'positive',
        },
        {
          id: 'mv-rot',
          name: 'Rotate 1',
          suppressed: false,
          kind: 'move',
          targetKind: 'solid',
          targetIds: ['ex-box'],
          deltaMm: { x: 0, y: 0, z: 0 },
          rotationDeg: rotDeg,
        },
      ],
    });
    expect(res.status).toBe('ok');
    const resolved = resolveHoleFaceAndTarget(
      {
        id: 'h-test',
        name: 'Hole 1',
        suppressed: false,
        kind: 'hole',
        face: { kind: 'face', featureId: 'ex-box', role: 'cap:end' },
        targetBodyId: 'ex-box',
        pointsMm: [{ x: 0, y: 0 }],
        holeType: 'simple',
        diameterMm: 6,
        depth: 'through',
      },
      res.shapes,
      new Map(),
      new Map(),
    );
    const angleRad = Math.acos(
      Math.max(-1, Math.min(1, dot(resolved.facePlane.normal, expectedNormal))),
    );
    expect(angleRad).toBeLessThan(1e-4);
    fk.dispose();
  });
});
