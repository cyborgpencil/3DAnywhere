import { describe, expect, it } from 'vitest';
import { setOC } from 'replicad';
import initOpenCascade from 'replicad-opencascadejs';
import type { ExtrudeFeature, LinearPatternFeature } from '@3da/core';
import type { KernelProfile2D } from '../protocol/types';
import { runRebuild } from '../occt-worker/solidRebuild';
import { createSolidSession, disposeSolidSession } from '../occt-worker/solidSession';
import { PATTERN_COMPOUND_WARNING } from '../rebuild/patternHelpers';

function boxProfile(id: string, w: number, h: number): KernelProfile2D {
  return {
    id,
    closed: true,
    areaMm2: w * h,
    boundsMm: { minX: 0, maxX: w, minY: 0, maxY: h },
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
          { kind: 'line', endMm: { x: w, y: 0 } },
          { kind: 'line', endMm: { x: w, y: h } },
          { kind: 'line', endMm: { x: 0, y: h } },
          { kind: 'line', endMm: { x: 0, y: 0 } },
        ],
      },
    ],
  };
}

describe('OCCT worker linear pattern', () => {
  it('patterns a box across Join (disjoint compound warning & overlapping fuse), New bodies, Total, vector, and suppress', async () => {
    const oc = await initOpenCascade();
    setOC(oc);
    const session = createSolidSession();
    try {
      // 10 x 10 x 10 mm box = 1000 mm^3.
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

      // 1. Box x 5 spaced 20 mm joined along +X -> disjoint compound warning, volume = 5000 mm^3.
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
      const r1 = runRebuild(session, {
        features: [extrude, joinDisjoint],
        profiles,
        rollback: { mode: 'end' },
      });
      expect(r1.status).toBe('ok');
      expect(r1.shapes).toHaveLength(1);
      expect(r1.shapes[0]?.volumeMm3).toBeCloseTo(5000, 1);
      expect(r1.featureReports[1]?.status).toBe('warning');
      expect(r1.featureReports[1]?.message).toBe(PATTERN_COMPOUND_WARNING);

      // 2. Overlapping copies in Join (count=3, spacing=5 mm along +X) fuse to 20 x 10 x 10 = 2000 mm^3 (not 3000).
      const joinOverlap: LinearPatternFeature = {
        ...joinDisjoint,
        count: 3,
        distanceMm: 5,
      };
      const r2 = runRebuild(session, {
        features: [extrude, joinOverlap],
        profiles,
        rollback: { mode: 'end' },
      });
      expect(r2.status).toBe('ok');
      expect(r2.shapes).toHaveLength(1);
      expect(r2.shapes[0]?.volumeMm3).toBeCloseTo(2000, 1);
      expect(r2.featureReports[1]?.status).toBe('ok');

      // 3. New bodies (total mode, 4 copies over 30 mm along Y, vector flipped) -> 4 bodies (.1..3 + seed).
      const newBodies: LinearPatternFeature = {
        id: 'pat-2',
        name: 'Pattern 2',
        suppressed: false,
        kind: 'linear-pattern',
        bodyId: 'ex-1',
        direction: { kind: 'vector', dir: { x: 0, y: 1, z: 0 }, label: 'Edge' },
        count: 4,
        distanceMode: 'total',
        distanceMm: 60,
        result: 'new-bodies',
      };
      const r3 = runRebuild(session, {
        features: [extrude, newBodies],
        profiles,
        rollback: { mode: 'end' },
      });
      expect(r3.status).toBe('ok');
      expect(r3.shapes.map((s) => s.featureId)).toEqual(['ex-1', 'pat-2.1', 'pat-2.2', 'pat-2.3']);
      expect(r3.shapes[3]?.boundingBoxMm.min.y).toBeCloseTo(60, 1);

      // 4. Suppressed pattern leaves original 1000 mm^3 body untouched.
      const rSup = runRebuild(session, {
        features: [extrude, { ...newBodies, suppressed: true }],
        profiles,
        rollback: { mode: 'end' },
      });
      expect(rSup.shapes).toHaveLength(1);
      expect(rSup.shapes[0]?.volumeMm3).toBeCloseTo(1000, 1);
    } finally {
      disposeSolidSession(session);
    }
  }, 60_000);
});
