import { beforeAll, describe, expect, it } from 'vitest';
import { setOC } from 'replicad';
import initOpenCascade from 'replicad-opencascadejs';
import type { CutFeature, ExtrudeFeature, FilletFeature, HoleFeature } from '@3da/core';
import type { KernelProfile2D } from '../protocol/types';
import { buildTopoSignatureForFace } from '../rebuild/topoNaming';
import { runRebuild } from './solidRebuild';
import { createSolidSession, disposeSolidSession } from './solidSession';

function rectProfile(id: string, width: number, depth: number, z = 0): KernelProfile2D {
  return {
    id,
    closed: true,
    areaMm2: width * depth,
    boundsMm: { minX: 0, maxX: width, minY: 0, maxY: depth },
    planeOriginMm: { x: 0, y: 0, z },
    planeNormal: { x: 0, y: 0, z: 1 },
    planeXAxis: { x: 1, y: 0, z: 0 },
    loopsMm: [
      {
        pointsMm: [
          { x: 0, y: 0 },
          { x: width, y: 0 },
          { x: width, y: depth },
          { x: 0, y: depth },
        ],
        startMm: { x: 0, y: 0 },
        segmentsMm: [
          { kind: 'line', endMm: { x: width, y: 0 }, entityId: 'bottom' },
          { kind: 'line', endMm: { x: width, y: depth }, entityId: 'right' },
          { kind: 'line', endMm: { x: 0, y: depth }, entityId: 'top' },
          { kind: 'line', endMm: { x: 0, y: 0 }, entityId: 'left' },
        ],
      },
    ],
  };
}

function slotProfile(
  id: string,
  x0: number,
  x1: number,
  y0: number,
  y1: number,
  z: number,
): KernelProfile2D {
  const width = x1 - x0;
  const depth = y1 - y0;
  return {
    id,
    closed: true,
    areaMm2: width * depth,
    boundsMm: { minX: x0, maxX: x1, minY: y0, maxY: y1 },
    planeOriginMm: { x: 0, y: 0, z },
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

describe('OCCT stable topological naming & DAG survival (Q-218 Slice 1)', () => {
  beforeAll(async () => {
    const oc = await initOpenCascade();
    setOC(oc);
  });

  it('survives upstream sketch resize and extrude depth change for Fillet and Hole', () => {
    const session = createSolidSession();
    try {
      const ex1: ExtrudeFeature = {
        id: 'ex-1',
        name: 'Extrude 1',
        suppressed: false,
        kind: 'extrude',
        sketchId: 'sk-1',
        profileId: null,
        distanceMm: 20,
        direction: 'positive',
      };
      const baseRes = runRebuild(session, {
        features: [ex1],
        profiles: { 'sk-1': rectProfile('sk-1', 40, 30) },
      });
      expect(baseRes.status).toBe('ok');
      const topFace = baseRes.shapes[0]?.faces?.find((f) => f.role === 'cap:end');
      expect(topFace).toBeDefined();

      const fillet: FilletFeature = {
        id: 'fil-1',
        kind: 'fillet',
        mode: 'fillet',
        name: 'Fillet 1',
        suppressed: false,
        edges: [
          {
            featureId: 'ex-1',
            roleA: 'cap:end',
            roleB: 'side:top',
            topo: {
              version: 1,
              normal: { x: 1, y: 0, z: 0 },
              normalizedCentroid: { x: 0.5, y: 1, z: 1 },
              adjacentRoles: ['cap:end', 'side:top'],
            },
          },
        ],
        radiusMm: 2,
        tangentChain: false,
      };
      const hole: HoleFeature = {
        id: 'hol-1',
        kind: 'hole',
        name: 'Hole 1',
        suppressed: false,
        face: {
          kind: 'face',
          featureId: 'ex-1',
          role: 'cap:end',
          topo: topFace ? buildTopoSignatureForFace(topFace) : undefined,
        },
        pointsMm: [{ x: 12, y: 10 }],
        holeType: 'simple',
        diameterMm: 6,
        depth: 10,
      };

      const dagParents = { 'ex-1': [], 'fil-1': ['ex-1'], 'hol-1': ['ex-1', 'fil-1'] };
      const r1 = runRebuild(session, {
        features: [ex1, fillet, hole],
        profiles: { 'sk-1': rectProfile('sk-1', 40, 30) },
        useDagTopo: true,
        dagParents,
      });
      expect(r1.status).toBe('ok');
      expect(r1.shapes[0]?.volumeMm3 ?? 0).toBeLessThan(24000);

      // Upstream resize + depth edit: 40x30x20 -> 60x45x35.
      const resizedEx: ExtrudeFeature = { ...ex1, distanceMm: 35 };
      const r2 = runRebuild(session, {
        features: [resizedEx, fillet, hole],
        profiles: { 'sk-1': rectProfile('sk-1', 60, 45) },
        useDagTopo: true,
        dagParents,
      });
      expect(r2.status).toBe('ok');
      expect(r2.shapes[0]?.volumeMm3 ?? 0).toBeGreaterThan(90000);
      expect(r2.shapes[0]?.volumeMm3 ?? 0).toBeLessThan(60 * 45 * 35);
    } finally {
      disposeSolidSession(session);
    }
  });

  it('disambiguates coplanar split faces (#0/#1) and survives upstream height edits', () => {
    const session = createSolidSession();
    try {
      const ex1: ExtrudeFeature = {
        id: 'ex-1',
        name: 'Extrude 1',
        suppressed: false,
        kind: 'extrude',
        sketchId: 'sk-1',
        profileId: null,
        distanceMm: 20,
        direction: 'positive',
      };
      // Fork/notch cut at X=15..25, Y=12..32 across Z=-1..35 leaves Y=0..12 connected as one body
      // while completely splitting side:top (Y=30) into two disconnected planar faces (#0 and #1).
      const groove: CutFeature = {
        id: 'cut-1',
        name: 'Groove',
        suppressed: false,
        kind: 'cut',
        sketchId: 'sk-groove',
        profileId: null,
        distanceMm: 36,
        direction: 'positive',
        targetBodyIds: ['ex-1'],
      };
      const baseProfiles = {
        'sk-1': rectProfile('sk-1', 40, 30, 0),
        'sk-groove': slotProfile('sk-groove', 15, 25, 12, 32, -1),
      };
      const preHole = runRebuild(session, { features: [ex1, groove], profiles: baseProfiles });
      expect(preHole.status).toBe('ok');
      const fragments =
        preHole.shapes[0]?.faces?.filter(
          (f) => f.sourceFeatureId === 'ex-1' && f.role?.startsWith('side:top#'),
        ) ?? [];
      expect(fragments).toHaveLength(2);
      const rightFragment = fragments.find((f) => f.role === 'side:top#1');
      expect(rightFragment).toBeDefined();
      if (!rightFragment) return;

      const hole: HoleFeature = {
        id: 'hol-split',
        kind: 'hole',
        name: 'Split Face Hole',
        suppressed: false,
        face: {
          kind: 'face',
          featureId: 'ex-1',
          role: rightFragment.role ?? 'side:top#1',
          topo: buildTopoSignatureForFace(rightFragment),
        },
        targetBodyId: 'ex-1',
        pointsMm: [{ x: 0, y: 0 }],
        holeType: 'simple',
        diameterMm: 3,
        depth: 5,
      };
      const dagParents = { 'ex-1': [], 'cut-1': ['ex-1'], 'hol-split': ['ex-1', 'cut-1'] };
      const rWithHole = runRebuild(session, {
        features: [ex1, groove, hole],
        profiles: baseProfiles,
        useDagTopo: true,
        dagParents,
      });
      expect(rWithHole.status).toBe('ok');

      // Change Extrude height from 20 to 30; split face #1 moves & grows cleanly and Hole survives.
      const rTall = runRebuild(session, {
        features: [{ ...ex1, distanceMm: 30 }, groove, hole],
        profiles: baseProfiles,
        useDagTopo: true,
        dagParents,
      });
      expect(rTall.status).toBe('ok');
      expect(rTall.shapes[0]?.volumeMm3 ?? 0).toBeGreaterThan(preHole.shapes[0]?.volumeMm3 ?? 0);
    } finally {
      disposeSolidSession(session);
    }
  });

  it('keeps independent branches cached in DAG mode when editing an unrelated feature', () => {
    const session = createSolidSession();
    try {
      const ex1: ExtrudeFeature = {
        id: 'ex-1',
        name: 'Body A',
        suppressed: false,
        kind: 'extrude',
        sketchId: 'sk-a',
        profileId: null,
        distanceMm: 10,
        direction: 'positive',
      };
      const ex2: ExtrudeFeature = {
        id: 'ex-2',
        name: 'Body B',
        suppressed: false,
        kind: 'extrude',
        sketchId: 'sk-b',
        profileId: null,
        distanceMm: 15,
        direction: 'positive',
      };
      const profiles = {
        'sk-a': slotProfile('sk-a', 0, 10, 0, 10, 0),
        'sk-b': slotProfile('sk-b', 30, 40, 0, 10, 0),
      };
      const dagParents = { 'ex-1': [], 'ex-2': [] };
      const r1 = runRebuild(session, {
        features: [ex1, ex2],
        profiles,
        useDagTopo: true,
        dagParents,
      });
      expect(r1.status).toBe('ok');
      expect(r1.featureReports.map((r) => r.cached)).toEqual([false, false]);

      // Edit only ex-1 depth: ex-1 invalidates, independent ex-2 remains cached!
      const r2 = runRebuild(session, {
        features: [{ ...ex1, distanceMm: 22 }, ex2],
        profiles,
        useDagTopo: true,
        dagParents,
      });
      expect(r2.status).toBe('ok');
      expect(r2.featureReports[0]?.cached).toBe(false);
      expect(r2.featureReports[1]?.cached).toBe(true);
    } finally {
      disposeSolidSession(session);
    }
  });
});
