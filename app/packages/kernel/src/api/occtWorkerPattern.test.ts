import { describe, expect, it } from 'vitest';
import { setOC } from 'replicad';
import initOpenCascade from 'replicad-opencascadejs';
import type {
  CutFeature,
  ExtrudeFeature,
  FilletFeature,
  HoleFeature,
  LinearPatternFeature,
  MoveFeature,
} from '@3da/core';
import type { KernelProfile2D } from '../protocol/types';
import { runRebuild } from '../occt-worker/solidRebuild';
import { createSolidSession, disposeSolidSession } from '../occt-worker/solidSession';
import { PATTERN_COMPOUND_WARNING } from '../rebuild/patternHelpers';

function centeredRectProfile(
  id: string,
  minX: number,
  maxX: number,
  minY: number,
  maxY: number,
  z = 0,
): KernelProfile2D {
  return {
    id,
    closed: true,
    areaMm2: (maxX - minX) * (maxY - minY),
    boundsMm: { minX, maxX, minY, maxY },
    planeOriginMm: { x: 0, y: 0, z },
    planeNormal: { x: 0, y: 0, z: 1 },
    planeXAxis: { x: 1, y: 0, z: 0 },
    loopsMm: [
      {
        pointsMm: [
          { x: minX, y: minY },
          { x: maxX, y: minY },
          { x: maxX, y: maxY },
          { x: minX, y: maxY },
        ],
        startMm: { x: minX, y: minY },
        segmentsMm: [
          { kind: 'line', endMm: { x: maxX, y: minY }, entityId: `${id}-1` },
          { kind: 'line', endMm: { x: maxX, y: maxY }, entityId: `${id}-2` },
          { kind: 'line', endMm: { x: minX, y: maxY }, entityId: `${id}-3` },
          { kind: 'line', endMm: { x: minX, y: minY }, entityId: `${id}-4` },
        ],
      },
    ],
  };
}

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

  it('patterns Hole (Linear, Grid, Circular), regenerates on Hole edit, and patterns Cut, Boss, and Fillet in real OCCT', async () => {
    const oc = await initOpenCascade();
    setOC(oc);
    const session = createSolidSession();
    try {
      const plate: ExtrudeFeature = {
        id: 'ex-1',
        name: 'Plate',
        suppressed: false,
        kind: 'extrude',
        sketchId: 'sk-plate',
        profileId: null,
        distanceMm: 10,
        direction: 'positive',
      };
      const hole: HoleFeature = {
        id: 'ho-1',
        name: 'Hole 1',
        suppressed: false,
        kind: 'hole',
        face: { kind: 'face', featureId: 'ex-1', role: 'top' },
        targetBodyId: 'ex-1',
        pointsMm: [{ x: -30, y: -15 }],
        holeType: 'simple',
        diameterMm: 6,
        depth: 'through',
      };
      const pocket: CutFeature = {
        id: 'cu-1',
        name: 'Cut 1',
        suppressed: false,
        kind: 'cut',
        sketchId: 'sk-cut',
        profileId: null,
        distanceMm: 5,
        direction: 'negative',
        targetBodyIds: ['ex-1'],
      };
      const boss: ExtrudeFeature = {
        id: 'ex-2',
        name: 'Boss 1',
        suppressed: false,
        kind: 'extrude',
        sketchId: 'sk-boss',
        profileId: null,
        distanceMm: 6,
        direction: 'positive',
        operation: 'join',
        targetBodyIds: ['ex-1'],
      };
      const profiles = {
        'sk-plate': centeredRectProfile('sk-plate', -50, 50, -40, 40, 0),
        'sk-cut': centeredRectProfile('sk-cut', -40, -32, 15, 23, 10),
        'sk-boss': centeredRectProfile('sk-boss', -40, -32, -32, -24, 10),
      };

      // Resolve actual top face role of plate first.
      const baseRes = runRebuild(session, {
        features: [plate],
        profiles,
        rollback: { mode: 'end' },
      });
      const topRole =
        baseRes.shapes[0]?.faces?.find((f) => f.planar && (f.plane?.normal.z ?? 0) > 0.9)?.role ??
        'top';
      const baseHole: HoleFeature = {
        ...hole,
        face: { kind: 'face', featureId: 'ex-1', role: topRole },
      };
      const plateVol = 80_000;
      const hole6Vol = Math.PI * 9 * 10;

      // 1. Linear hole pattern (3 x 20 mm along +X).
      const linHole: LinearPatternFeature = {
        id: 'pat-1',
        name: 'Pattern 1',
        suppressed: false,
        kind: 'linear-pattern',
        targetKind: 'features',
        featureIds: ['ho-1'],
        bodyId: 'ex-1',
        arrangement: 'linear',
        direction: { kind: 'base', axis: 'x' },
        count: 3,
        distanceMode: 'spacing',
        distanceMm: 20,
        result: 'join',
      };
      const rLin = runRebuild(session, {
        features: [plate, baseHole, linHole],
        profiles,
        rollback: { mode: 'end' },
      });
      expect(rLin.status).toBe('ok');
      expect(rLin.shapes).toHaveLength(1);
      expect(rLin.shapes[0]?.volumeMm3).toBeCloseTo(plateVol - 3 * hole6Vol, 0);

      // 2. Grid hole pattern (3 x 2, 20 x 20 mm).
      const gridHole: LinearPatternFeature = {
        ...linHole,
        arrangement: 'grid',
        direction2: { kind: 'base', axis: 'y' },
        count2: 2,
        distanceMode2: 'spacing',
        distance2Mm: 20,
      };
      const rGrid = runRebuild(session, {
        features: [plate, baseHole, gridHole],
        profiles,
        rollback: { mode: 'end' },
      });
      expect(rGrid.status).toBe('ok');
      expect(rGrid.shapes[0]?.volumeMm3).toBeCloseTo(plateVol - 6 * hole6Vol, 0);

      // 3. Edit upstream Hole diameter 6 -> 8 mm: all 6 holes regenerate cleanly!
      const hole8Vol = Math.PI * 16 * 10;
      const rRegen = runRebuild(session, {
        features: [plate, { ...baseHole, diameterMm: 8 }, gridHole],
        profiles,
        rollback: { mode: 'end' },
      });
      expect(rRegen.status).toBe('ok');
      expect(rRegen.shapes[0]?.volumeMm3).toBeCloseTo(plateVol - 6 * hole8Vol, 0);

      // 4. Circular hole pattern (4 x 360 deg around Z at Body center).
      const circHole: LinearPatternFeature = {
        ...linHole,
        arrangement: 'circular',
        count: 4,
        circularAxis: { kind: 'base', axis: 'z' },
        totalAngleDeg: 360,
        angleMode: 'total',
        centerMode: 'body-center',
      };
      const rCirc = runRebuild(session, {
        features: [plate, { ...baseHole, pointsMm: [{ x: 25, y: 0 }] }, circHole],
        profiles,
        rollback: { mode: 'end' },
      });
      expect(rCirc.status).toBe('ok');
      expect(rCirc.shapes[0]?.volumeMm3).toBeCloseTo(plateVol - 4 * hole6Vol, 0);

      // 5. Cut pocket linear pattern (3 x 25 mm along +X).
      const rCut = runRebuild(session, {
        features: [
          plate,
          pocket,
          { ...linHole, id: 'pat-cut', featureIds: ['cu-1'], distanceMm: 25 },
        ],
        profiles,
        rollback: { mode: 'end' },
      });
      expect(rCut.status).toBe('ok');
      expect(rCut.shapes[0]?.volumeMm3).toBeCloseTo(plateVol - 3 * (8 * 8 * 5), 0);

      // 6. Boss + Fillet multi-feature linear pattern (boss of 8x8x6 = 384 mm^3 + top edge fillet).
      const bossRes = runRebuild(session, {
        features: [plate, boss],
        profiles,
        rollback: { mode: 'end' },
      });
      const bossEdge = bossRes.shapes[0]?.edges?.find(
        (e) => e.featureId === 'ex-2' && e.roleA && e.roleB,
      );
      expect(bossEdge).toBeDefined();
      const fillet: FilletFeature = {
        id: 'fi-1',
        name: 'Fillet 1',
        suppressed: false,
        kind: 'fillet',
        mode: 'fillet',
        edges: [
          {
            featureId: 'ex-2',
            roleA: bossEdge?.roleA ?? 'top',
            roleB: bossEdge?.roleB ?? 'side-1',
          },
        ],
        radiusMm: 1,
        tangentChain: false,
      };
      const rBossFillet = runRebuild(session, {
        features: [
          plate,
          boss,
          fillet,
          { ...linHole, id: 'pat-bf', featureIds: ['ex-2', 'fi-1'], distanceMm: 20 },
        ],
        profiles,
        rollback: { mode: 'end' },
      });
      expect(rBossFillet.status).toBe('ok');
      // Single boss adds 384 minus tiny fillet; 3 bosses + 3 fillets adds roughly 3 * 384 (> 81,100) and less than unfilleted 81,152.
      expect(rBossFillet.shapes[0]?.volumeMm3).toBeGreaterThan(81_100);
      expect(rBossFillet.shapes[0]?.volumeMm3).toBeLessThan(81_152);

      // 7. Hole -> Feature Pattern -> downstream Move/Rotate -> 2nd Hole + cached rebuild + Hole edit regen.
      const moveAfterPat: MoveFeature = {
        id: 'mv-pat',
        name: 'Move 1',
        suppressed: false,
        kind: 'move',
        targetKind: 'solid',
        targetIds: ['ex-1'],
        deltaMm: { x: 10, y: 0, z: 0 },
        rotationDeg: { x: 0, y: 0, z: 0 },
        scale: { x: 1, y: 1, z: 1 },
      };
      const secondHole: HoleFeature = {
        ...baseHole,
        id: 'ho-2',
        name: 'Hole 2',
        pointsMm: [{ x: 20, y: 20 }],
      };
      const chainFeatures = [plate, baseHole, linHole, moveAfterPat, secondHole];
      const rChain1 = runRebuild(session, {
        features: chainFeatures,
        profiles,
        rollback: { mode: 'end' },
      });
      expect(rChain1.status).toBe('ok');
      expect(rChain1.shapes[0]?.volumeMm3).toBeCloseTo(plateVol - 4 * hole6Vol, 0);

      // Cached rebuild preserves lineage & carried faces for downstream Move + Hole.
      const rChainCached = runRebuild(session, {
        features: chainFeatures,
        profiles,
        rollback: { mode: 'end' },
      });
      expect(rChainCached.status).toBe('ok');
      expect(rChainCached.featureReports.find((r) => r.featureId === 'pat-1')?.cached).toBe(true);
      expect(rChainCached.shapes[0]?.volumeMm3).toBeCloseTo(plateVol - 4 * hole6Vol, 0);

      // Editing seed hole diameter regenerates the downstream feature pattern & Move/Hole cleanly.
      const biggerHole: HoleFeature = { ...baseHole, diameterMm: 8 };
      const biggerHoleVol = Math.PI * 16 * 10;
      const rChainEdited = runRebuild(session, {
        features: [plate, biggerHole, linHole, moveAfterPat, secondHole],
        profiles,
        rollback: { mode: 'end' },
      });
      expect(rChainEdited.status).toBe('ok');
      expect(rChainEdited.shapes[0]?.volumeMm3).toBeCloseTo(
        plateVol - 3 * biggerHoleVol - hole6Vol,
        0,
      );

      // 8. Surface profile in cut seed fails cleanly without crashing.
      const rSurfErr = runRebuild(session, {
        features: [
          plate,
          { ...pocket, id: 'cu-surf', sketchId: 'sk-surf' },
          { ...linHole, id: 'pat-surf', featureIds: ['cu-surf'] },
        ],
        profiles: {
          ...profiles,
          'sk-surf': { ...centeredRectProfile('sk-surf', -4, 4, -4, 4, 10), surface: true },
        },
        rollback: { mode: 'end' },
      });
      expect(rSurfErr.status).toBe('rolled-back');
      expect(rSurfErr.error?.featureId).toBeTruthy();
    } finally {
      disposeSolidSession(session);
    }
  }, 120_000);
});
