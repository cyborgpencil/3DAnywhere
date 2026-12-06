import { describe, expect, it } from 'vitest';
import { setOC } from 'replicad';
import initOpenCascade from 'replicad-opencascadejs';
import type { KernelProfile2D } from '../protocol/types';
import { measureElementFromTessellation } from '../rebuild/measureTessellation';
import { tessellateStoredShape } from '../occt-worker/solidIo';
import { runMeasureElement } from '../occt-worker/solidMeasure';
import { runRebuild } from '../occt-worker/solidRebuild';
import { createSolidSession, disposeSolidSession } from '../occt-worker/solidSession';

function makeBoxProfile(): KernelProfile2D {
  return {
    id: 'sk-box',
    closed: true,
    boundsMm: { minX: 0, minY: 0, maxX: 40, maxY: 30 },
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
}

function makeCircleProfile(radiusMm: number): KernelProfile2D {
  return {
    id: 'sk-circle',
    closed: true,
    boundsMm: { minX: -radiusMm, minY: -radiusMm, maxX: radiusMm, maxY: radiusMm },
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

describe('OcctWorkerKernel measureElement', () => {
  it('measures exact edge lengths and face area/perimeter on box, cylinder, and fillet', async () => {
    setOC(await initOpenCascade());
    const session = createSolidSession();
    try {
      const boxProfile = makeBoxProfile();
      const boxExtrude = {
        id: 'ex-box',
        name: 'Box',
        suppressed: false,
        kind: 'extrude' as const,
        sketchId: 'sk-box',
        profileId: null,
        distanceMm: 10,
        direction: 'positive' as const,
      };
      const boxRes = runRebuild(session, {
        profiles: { 'sk-box': boxProfile },
        features: [boxExtrude],
      });
      const boxShape = boxRes.shapes[0];
      expect(boxShape).toBeDefined();
      const boxHandleId = boxShape?.handleId ?? '';
      const edgeLengths = (boxShape?.edges ?? []).map((e) =>
        runMeasureElement(session, { handleId: boxHandleId, kind: 'edge', edgeId: e.edgeId }),
      );
      expect(edgeLengths.every((r) => r.kind === 'edge' && !r.approximate)).toBe(true);
      const sortedLengths = edgeLengths
        .map((r) => Math.round(r.lengthMm ?? 0))
        .sort((a, b) => a - b);
      expect(sortedLengths).toEqual([10, 10, 10, 10, 30, 30, 30, 30, 40, 40, 40, 40]);

      const capFace = boxShape?.faces?.find((f) => f.role === 'cap:end');
      expect(capFace).toBeDefined();
      const capMeasure = runMeasureElement(session, {
        handleId: boxHandleId,
        kind: 'face',
        faceId: capFace?.faceId,
      });
      expect(capMeasure.approximate).toBe(false);
      expect(capMeasure.areaMm2).toBeCloseTo(1200, 3);
      expect(capMeasure.perimeterMm).toBeCloseTo(140, 3);

      // Cylinder exact circumference, cap area, and cylindrical side area
      const cylRes = runRebuild(session, {
        profiles: { 'sk-circle': makeCircleProfile(20) },
        features: [{ ...boxExtrude, id: 'ex-cyl', sketchId: 'sk-circle' }],
      });
      const cylShape = cylRes.shapes[0];
      const cylHandleId = cylShape?.handleId ?? '';
      const cylEdgeResults = (cylShape?.edges ?? []).map((e) =>
        runMeasureElement(session, { handleId: cylHandleId, kind: 'edge', edgeId: e.edgeId }),
      );
      expect(cylEdgeResults.every((r) => !r.approximate)).toBe(true);
      expect(
        cylEdgeResults.some((r) => Math.abs((r.lengthMm ?? 0) - 2 * Math.PI * 20) < 0.01),
      ).toBe(true);

      const cylCap = cylShape?.faces?.find((f) => f.role === 'cap:end');
      const cylCapMeas = runMeasureElement(session, {
        handleId: cylHandleId,
        kind: 'face',
        faceId: cylCap?.faceId,
      });
      expect(cylCapMeas.approximate).toBe(false);
      expect(cylCapMeas.areaMm2).toBeCloseTo(Math.PI * 400, 1);
      expect(cylCapMeas.perimeterMm).toBeCloseTo(2 * Math.PI * 20, 2);

      // Filleted edge exact curve length
      const boxMesh = tessellateStoredShape(session, boxHandleId, 'standard');
      const topRightRef = boxMesh.edgeGroups?.find((g) => g.ref?.roleB === 'side:e-right')?.ref;
      expect(topRightRef).toBeDefined();
      const filletRes = runRebuild(session, {
        profiles: { 'sk-box': boxProfile },
        features: [
          boxExtrude,
          {
            id: 'fil-1',
            name: 'Fillet 1',
            suppressed: false,
            kind: 'fillet',
            mode: 'fillet',
            edges: topRightRef ? [topRightRef] : [],
            radiusMm: 3,
            tangentChain: false,
          },
        ],
      });
      const filShape = filletRes.shapes[0];
      const filHandleId = filShape?.handleId ?? '';
      const filLengths = (filShape?.edges ?? []).map((e) =>
        runMeasureElement(session, { handleId: filHandleId, kind: 'edge', edgeId: e.edgeId }),
      );
      expect(
        filLengths.some(
          (r) => !r.approximate && Math.abs((r.lengthMm ?? 0) - (Math.PI / 2) * 3) < 0.05,
        ),
      ).toBe(true);

      // Tessellation fallback marks result as approximate
      const fallbackEdge = measureElementFromTessellation(boxMesh, {
        handleId: boxHandleId,
        kind: 'edge',
        edgeId: boxShape?.edges?.[0]?.edgeId,
      });
      expect(fallbackEdge.approximate).toBe(true);
      expect(fallbackEdge.lengthMm).toBeGreaterThan(0);

      const fallbackFace = measureElementFromTessellation(boxMesh, {
        handleId: boxHandleId,
        kind: 'face',
        faceId: capFace?.faceId,
      });
      expect(fallbackFace.approximate).toBe(true);
      expect(fallbackFace.areaMm2).toBeCloseTo(1200, 1);
      expect(fallbackFace.perimeterMm).toBeCloseTo(140, 1);

      expect(() =>
        runMeasureElement(session, { handleId: 'missing', kind: 'edge', edgeId: 1 }),
      ).toThrow(/not found/i);
      expect(() =>
        runMeasureElement(session, { handleId: boxHandleId, kind: 'edge', edgeId: -999999 }),
      ).toThrow(/not found/i);
    } finally {
      disposeSolidSession(session);
    }
  });
});
