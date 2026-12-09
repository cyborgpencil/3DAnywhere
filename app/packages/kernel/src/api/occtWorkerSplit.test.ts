import { describe, expect, it } from 'vitest';
import { setOC } from 'replicad';
import initOpenCascade from 'replicad-opencascadejs';
import type { ExtrudeFeature } from '@3da/core';
import type { KernelProfile2D } from '../protocol/types';
import { runRebuild } from '../occt-worker/solidRebuild';
import { createSolidSession, disposeSolidSession } from '../occt-worker/solidSession';
import { SPLIT_BODY_MISS_MESSAGE, SPLIT_FACE_MISSING_MESSAGE } from '../occt-worker/solidSplit';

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

describe('OCCT worker split (Face and Body modes)', () => {
  it('splits a solid by a tagged planar face (+ offset) and by a cutting body (keeping tool intact)', async () => {
    setOC(await initOpenCascade());
    const session = createSolidSession();
    try {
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

      // 1. Face split: split target (40x20x10 = 8000 mm³) using ex-tool's start cap (z=0, normal=-Z) offset -4mm -> z=4mm plane!
      const faceRes = runRebuild(session, {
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

      // 2. Missing face error rolls back cleanly.
      const missingFaceRes = runRebuild(session, {
        profiles,
        features: [
          targetEx,
          {
            id: 'sp-miss',
            name: 'Split miss',
            suppressed: false,
            kind: 'split',
            bodyId: 'ex-target',
            tool: {
              kind: 'face',
              face: { kind: 'face', featureId: 'ex-tool', role: 'cap:end' },
              offsetMm: 0,
            },
            keep: 'both',
          },
        ],
      });
      expect(missingFaceRes.status).toBe('rolled-back');
      expect(missingFaceRes.error?.message).toBe(SPLIT_FACE_MISSING_MESSAGE);

      // 3. Body split: cut target (8000 mm³) with ex-tool overlapping X=[15,25], Y=[0,20], Z=[0,10] (2000 mm³)
      const bodyRes = runRebuild(session, {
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
      expect(bodyRes.shapes[2]?.volumeMm3).toBeCloseTo(6000, 0);

      // 4. Disjoint body reports clear miss message and rolls back.
      const disjointRes = runRebuild(session, {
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
      expect(disjointRes.status).toBe('rolled-back');
      expect(disjointRes.error?.message).toBe(SPLIT_BODY_MISS_MESSAGE);

      // 5. Tilted face split on the body itself conserves total volume (40x20x10 = 8000 mm³).
      const tiltedFaceRes = runRebuild(session, {
        profiles,
        features: [
          targetEx,
          {
            id: 'sp-tilted-face',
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
      expect(tiltedFaceRes.error).toBeUndefined();
      expect(tiltedFaceRes.status).toBe('ok');
      expect(tiltedFaceRes.shapes.map((s) => s.featureId)).toEqual([
        'sp-tilted-face.A',
        'sp-tilted-face.B',
      ]);
      const volA = tiltedFaceRes.shapes[0]?.volumeMm3 ?? 0;
      const volB = tiltedFaceRes.shapes[1]?.volumeMm3 ?? 0;
      expect(volA).toBeGreaterThan(500);
      expect(volB).toBeGreaterThan(500);
      expect(volA + volB).toBeCloseTo(8000, 0);
    } finally {
      disposeSolidSession(session);
    }
  }, 30_000);
});
