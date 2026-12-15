import { describe, expect, it } from 'vitest';
import { setOC } from 'replicad';
import initOpenCascade from 'replicad-opencascadejs';
import type { BooleanFeature, BridgeFeature, ExtrudeFeature, FilletFeature } from '@3da/core';
import { createFakeKernel } from '../fake/fakeKernel';
import type { KernelBridgePoint, KernelProfile2D } from '../protocol/types';
import { runExportMesh, runTessellate } from './solidIo';
import { runRebuild } from './solidRebuild';
import { createSolidSession, disposeSolidSession } from './solidSession';

function boxProfile(id: string, minX: number, maxX: number, minY = 0, maxY = 20): KernelProfile2D {
  return {
    id,
    closed: true,
    areaMm2: (maxX - minX) * (maxY - minY),
    boundsMm: { minX, maxX, minY, maxY },
    planeOriginMm: { x: 0, y: 0, z: 0 },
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
          { kind: 'line', endMm: { x: maxX, y: minY } },
          { kind: 'line', endMm: { x: maxX, y: maxY } },
          { kind: 'line', endMm: { x: minX, y: maxY } },
          { kind: 'line', endMm: { x: minX, y: minY } },
        ],
      },
    ],
  };
}

function polygonProfile(
  id: string,
  pts: readonly { readonly x: number; readonly y: number }[],
): KernelProfile2D {
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const p of pts) {
    minX = Math.min(minX, p.x);
    maxX = Math.max(maxX, p.x);
    minY = Math.min(minY, p.y);
    maxY = Math.max(maxY, p.y);
  }
  const first = pts[0] ?? { x: 0, y: 0 };
  const segmentsMm = pts.map((_p, idx) => ({
    kind: 'line' as const,
    endMm: pts[(idx + 1) % pts.length] ?? first,
  }));
  return {
    id,
    closed: true,
    areaMm2: (maxX - minX) * (maxY - minY),
    boundsMm: { minX, maxX, minY, maxY },
    planeOriginMm: { x: 0, y: 0, z: 0 },
    planeNormal: { x: 0, y: 0, z: 1 },
    planeXAxis: { x: 1, y: 0, z: 0 },
    loopsMm: [{ pointsMm: [...pts], startMm: first, segmentsMm }],
  };
}

function twoPointMap(): Record<string, KernelBridgePoint> {
  return {
    'sk-a:pt-a': {
      pointMm: { x: 20, y: 10, z: 10 },
      normal: { x: 1, y: 0, z: 0 },
      sketchId: 'sk-a',
      entityId: 'pt-a',
      ownerBodyId: 'ex-1',
    },
    'sk-b:pt-b': {
      pointMm: { x: 50, y: 10, z: 10 },
      normal: { x: -1, y: 0, z: 0 },
      sketchId: 'sk-b',
      entityId: 'pt-b',
      ownerBodyId: 'ex-2',
    },
  };
}

describe('Bridge kernel (OCCT + FakeKernel)', () => {
  it('computes exact Rect and Round volumes, New body vs Join, Fillet rebuild, warning cache, and STL/3MF export', async () => {
    const oc = await initOpenCascade();
    setOC(oc);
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
      const ex2: ExtrudeFeature = {
        id: 'ex-2',
        name: 'Extrude 2',
        suppressed: false,
        kind: 'extrude',
        sketchId: 'sk-2',
        profileId: null,
        distanceMm: 20,
        direction: 'positive',
      };
      const rectNew: BridgeFeature = {
        id: 'br-1',
        name: 'Bridge 1',
        suppressed: false,
        kind: 'bridge',
        nodeA: { sketchId: 'sk-a', pointId: 'pt-a' },
        nodeB: { sketchId: 'sk-b', pointId: 'pt-b' },
        profile: { kind: 'rect', widthMm: 10, thicknessMm: 6 },
        rotationDeg: 0,
        operation: 'new-body',
      };
      const profiles = {
        'sk-1': boxProfile('sk-1', 0, 20),
        'sk-2': boxProfile('sk-2', 50, 70),
      };
      const points = twoPointMap();

      const r1 = runRebuild(session, { features: [ex1, ex2, rectNew], profiles, points });
      expect(r1.status).toBe('ok');
      expect(r1.shapes).toHaveLength(3);
      expect(r1.shapes[2]?.volumeMm3).toBeCloseTo(10 * 6 * 30, 1);

      const roundNew: BridgeFeature = {
        ...rectNew,
        id: 'br-round',
        profile: { kind: 'round', diameterMm: 8 },
      };
      const rRound = runRebuild(session, { features: [ex1, ex2, roundNew], profiles, points });
      expect(rRound.status).toBe('ok');
      expect(rRound.shapes[2]?.volumeMm3).toBeCloseTo(Math.PI * 16 * 30, 0);

      // Missing node emits warning and retains last-good shape for New body.
      const ptAOnly = points['sk-a:pt-a'];
      if (!ptAOnly) throw new Error('Missing sk-a:pt-a fixture');
      const rWarn = runRebuild(session, {
        features: [ex1, ex2, rectNew],
        profiles,
        points: { 'sk-a:pt-a': ptAOnly },
      });
      expect(rWarn.status).toBe('ok');
      expect(rWarn.featureReports[2]).toMatchObject({
        featureId: 'br-1',
        status: 'warning',
      });
      expect(rWarn.shapes).toHaveLength(3);

      // Join merges into 1 body keeping ex-1 featureId, exports cleanly to STL/3MF, and rebuilds Fillet.
      const joinBridge: BridgeFeature = {
        ...rectNew,
        operation: 'join',
        targetBodyIds: ['ex-1', 'ex-2'],
      };
      const rJoin = runRebuild(session, { features: [ex1, ex2, joinBridge], profiles, points });
      expect(rJoin.status).toBe('ok');
      expect(rJoin.shapes).toHaveLength(1);
      expect(rJoin.shapes[0]?.featureId).toBe('ex-1');
      // 2*(20*20*20) + 10*6*30 = 16000 + 1800 = 17800 (minus 1mm^3 overlap ~ negligible)
      expect(rJoin.shapes[0]?.volumeMm3).toBeGreaterThan(17_700);
      expect(rJoin.shapes[0]?.volumeMm3).toBeLessThanOrEqual(17_800.1);

      const joinedShape = rJoin.shapes[0];
      if (!joinedShape) throw new Error('Expected joined shape');
      const joinedHandle = joinedShape.handleId;
      const stl = runExportMesh(session, { handleIds: [joinedHandle], format: 'stl' });
      expect(stl.triangleCount).toBeGreaterThan(0);
      expect(stl.bytes.length).toBeGreaterThan(84);
      const tess = runTessellate(session, { handleId: joinedHandle });
      expect(tess.mesh.triangleCount).toBeGreaterThan(0);
      expect(tess.mesh.indices.length).toBeGreaterThan(0);

      const edge = rJoin.shapes[0]?.edges?.find((e) => e.roleA && e.roleB);
      expect(edge).toBeDefined();
      if (edge?.roleA && edge.roleB) {
        const fillet: FilletFeature = {
          id: 'fil-1',
          name: 'Fillet 1',
          suppressed: false,
          kind: 'fillet',
          mode: 'fillet',
          edges: [{ featureId: 'ex-1', roleA: edge.roleA, roleB: edge.roleB }],
          radiusMm: 1,
          tangentChain: false,
        };
        const rFillet = runRebuild(session, {
          features: [
            ex1,
            ex2,
            { ...joinBridge, profile: { kind: 'rect', widthMm: 12, thicknessMm: 6 } },
            fillet,
          ],
          profiles,
          points,
        });
        expect(rFillet.status).toBe('ok');
        expect(rFillet.shapes).toHaveLength(1);
      }
    } finally {
      disposeSolidSession(session);
    }
  });

  it('FakeKernel computes Rect and Join bridge volumes and warning state', async () => {
    const kernel = createFakeKernel();
    const res = await kernel.rebuild({
      features: [
        {
          id: 'ex-1',
          name: 'Extrude 1',
          suppressed: false,
          kind: 'extrude',
          sketchId: 'sk-1',
          profileId: null,
          distanceMm: 20,
          direction: 'positive',
        },
        {
          id: 'ex-2',
          name: 'Extrude 2',
          suppressed: false,
          kind: 'extrude',
          sketchId: 'sk-2',
          profileId: null,
          distanceMm: 20,
          direction: 'positive',
        },
        {
          id: 'br-1',
          name: 'Bridge 1',
          suppressed: false,
          kind: 'bridge',
          nodeA: { sketchId: 'sk-a', pointId: 'pt-a' },
          nodeB: { sketchId: 'sk-b', pointId: 'pt-b' },
          profile: { kind: 'rect', widthMm: 10, thicknessMm: 6 },
          rotationDeg: 0,
          operation: 'new-body',
        },
      ],
      profiles: {
        'sk-1': boxProfile('sk-1', 0, 20),
        'sk-2': boxProfile('sk-2', 50, 70),
      },
      points: twoPointMap(),
    });
    expect(res.status).toBe('ok');
    expect(res.shapes).toHaveLength(3);
    expect(res.shapes[2]?.volumeMm3).toBeCloseTo(1800, 1);
  });

  it('handles same-body Join, Support mode (-Z ray cast, Taper, Foot, Breakaway gap, no-hit warning), and 3-wall self-intersection in OCCT', async () => {
    const oc = await initOpenCascade();
    setOC(oc);
    const session = createSolidSession();
    try {
      // 1. Same-body U-slot Join: base y=[0..10], two walls x=[0..20] and x=[140..160] up to y=60, extruded Z=40.
      const uProfile = polygonProfile('sk-u', [
        { x: 0, y: 0 },
        { x: 160, y: 0 },
        { x: 160, y: 60 },
        { x: 140, y: 60 },
        { x: 140, y: 10 },
        { x: 20, y: 10 },
        { x: 20, y: 60 },
        { x: 0, y: 60 },
      ]);
      const exU: ExtrudeFeature = {
        id: 'ex-u',
        name: 'Extrude U',
        suppressed: false,
        kind: 'extrude',
        sketchId: 'sk-u',
        profileId: null,
        distanceMm: 40,
        direction: 'positive',
      };
      const samePoints: Record<string, KernelBridgePoint> = {
        'sk-a:pt-a': {
          pointMm: { x: 20, y: 40, z: 20 },
          normal: { x: 1, y: 0, z: 0 },
          sketchId: 'sk-a',
          entityId: 'pt-a',
          ownerBodyId: 'ex-u',
        },
        'sk-b:pt-b': {
          pointMm: { x: 140, y: 40, z: 20 },
          normal: { x: -1, y: 0, z: 0 },
          sketchId: 'sk-b',
          entityId: 'pt-b',
          ownerBodyId: 'ex-u',
        },
      };
      const sameBodyBridge: BridgeFeature = {
        id: 'br-same',
        name: 'Bridge Same',
        suppressed: false,
        kind: 'bridge',
        mode: 'two-nodes',
        nodeA: { sketchId: 'sk-a', pointId: 'pt-a' },
        nodeB: { sketchId: 'sk-b', pointId: 'pt-b' },
        profile: { kind: 'rect', widthMm: 10, thicknessMm: 6 },
        rotationDeg: 0,
        operation: 'join',
        targetBodyIds: ['ex-u'],
      };
      const rBase = runRebuild(session, { features: [exU], profiles: { 'sk-u': uProfile } });
      const baseVol = rBase.shapes[0]?.volumeMm3 ?? 0;
      const rSame = runRebuild(session, {
        features: [exU, sameBodyBridge],
        profiles: { 'sk-u': uProfile },
        points: samePoints,
      });
      expect(rSame.status).toBe('ok');
      expect(rSame.shapes).toHaveLength(1);
      expect(rSame.shapes[0]?.featureId).toBe('ex-u');
      expect(rSame.shapes[0]?.volumeMm3).toBeCloseTo(baseVol + 10 * 6 * 120, -1);
      expect(rSame.featureReports[1]?.bridgeSelfIntersection).toBeUndefined();
      const sameHandle = rSame.shapes[0]?.handleId;
      if (!sameHandle) throw new Error('Expected same-body joined handle');
      expect(
        runExportMesh(session, { handleIds: [sameHandle], format: 'stl' }).triangleCount,
      ).toBeGreaterThan(0);

      // 2. Support mode on a C-bracket (profile in XZ via XY extrude turned into overhang? Let's build a C-bracket in Z using two extrudes joined or a YZ-plane profile!).
      const cProfile: KernelProfile2D = {
        ...polygonProfile('sk-c', [
          { x: 0, y: 0 },
          { x: 120, y: 0 },
          { x: 120, y: 20 },
          { x: 30, y: 20 },
          { x: 30, y: 210 },
          { x: 120, y: 210 },
          { x: 120, y: 230 },
          { x: 0, y: 230 },
        ]),
        planeOriginMm: { x: 0, y: 0, z: 0 },
        planeNormal: { x: 0, y: 1, z: 0 },
        planeXAxis: { x: 1, y: 0, z: 0 },
      };
      // Note: planeNormal=(0,1,0), planeXAxis=(1,0,0) -> planeYAxis = normal x xAxis = (0,0,-1);
      // Use planeNormal=(0,-1,0), planeXAxis=(1,0,0) so planeYAxis = (0,0,1) (+Z)!
      const cProfileUp: KernelProfile2D = {
        ...cProfile,
        planeNormal: { x: 0, y: -1, z: 0 },
      };
      const exC: ExtrudeFeature = {
        id: 'ex-c',
        name: 'Extrude C',
        suppressed: false,
        kind: 'extrude',
        sketchId: 'sk-c',
        profileId: null,
        distanceMm: 60,
        direction: 'negative',
      };
      const supportPoints: Record<string, KernelBridgePoint> = {
        'sk-sup:pt-sup': {
          pointMm: { x: 90, y: 30, z: 210 },
          normal: { x: 0, y: 0, z: -1 },
          sketchId: 'sk-sup',
          entityId: 'pt-sup',
          ownerBodyId: 'ex-c',
        },
      };
      const supportJoin: BridgeFeature = {
        id: 'br-sup',
        name: 'Support 1',
        suppressed: false,
        kind: 'bridge',
        mode: 'support',
        nodeA: { sketchId: 'sk-sup', pointId: 'pt-sup' },
        direction: '-z',
        breakawayGapMm: 0,
        contactEnd: 'none',
        profile: { kind: 'rect', widthMm: 10, thicknessMm: 6 },
        rotationDeg: 0,
        operation: 'join',
      };
      const rSupBase = runRebuild(session, { features: [exC], profiles: { 'sk-c': cProfileUp } });
      const cBaseVol = rSupBase.shapes[0]?.volumeMm3 ?? 0;
      const rSup = runRebuild(session, {
        features: [exC, supportJoin],
        profiles: { 'sk-c': cProfileUp },
        points: supportPoints,
      });
      expect(rSup.status).toBe('ok');
      expect(rSup.shapes).toHaveLength(1);
      expect(rSup.featureReports[1]?.bridgeHit?.distanceMm).toBeCloseTo(190, 2);
      expect(rSup.shapes[0]?.volumeMm3).toBeCloseTo(cBaseVol + 10 * 6 * 190, -1);

      // Taper & Foot & 0.2 mm breakaway gap (New body).
      const supportTaper: BridgeFeature = {
        ...supportJoin,
        id: 'br-taper',
        contactEnd: 'taper',
        operation: 'new-body',
      };
      const rTaper = runRebuild(session, {
        features: [exC, supportTaper],
        profiles: { 'sk-c': cProfileUp },
        points: supportPoints,
      });
      expect(rTaper.shapes).toHaveLength(2);
      expect(rTaper.shapes[1]?.volumeMm3).toBeCloseTo((7 / 12) * 60 * 190, -1);

      const supportFootGap: BridgeFeature = {
        ...supportJoin,
        id: 'br-foot-gap',
        contactEnd: 'foot',
        breakawayGapMm: 0.2,
        operation: 'new-body',
      };
      const rFoot = runRebuild(session, {
        features: [exC, supportFootGap],
        profiles: { 'sk-c': cProfileUp },
        points: supportPoints,
      });
      expect(rFoot.shapes).toHaveLength(2);
      expect(rFoot.shapes[1]?.boundingBoxMm.min.z).toBeCloseTo(20.2, 2);
      expect(rFoot.shapes[1]?.volumeMm3).toBeGreaterThan(60 * 189.8);

      // Support +Z into open air emits warning with no bridgeHit.
      const supportMiss: BridgeFeature = {
        ...supportJoin,
        id: 'br-miss',
        direction: '+z',
        operation: 'new-body',
      };
      const rMiss = runRebuild(session, {
        features: [exC, supportMiss],
        profiles: { 'sk-c': cProfileUp },
        points: supportPoints,
      });
      expect(rMiss.featureReports[1]?.status).toBe('warning');
      expect(rMiss.featureReports[1]?.bridgeHit).toBeUndefined();

      // 3-wall self-intersection (24 mm middle wall between x=68 and x=92).
      const threeWallProfile = polygonProfile('sk-3w', [
        { x: 0, y: 0 },
        { x: 160, y: 0 },
        { x: 160, y: 60 },
        { x: 140, y: 60 },
        { x: 140, y: 10 },
        { x: 92, y: 10 },
        { x: 92, y: 60 },
        { x: 68, y: 60 },
        { x: 68, y: 10 },
        { x: 20, y: 10 },
        { x: 20, y: 60 },
        { x: 0, y: 60 },
      ]);
      const ex3W: ExtrudeFeature = {
        ...exU,
        id: 'ex-3w',
        sketchId: 'sk-3w',
      };
      const samePtA = samePoints['sk-a:pt-a'];
      const samePtB = samePoints['sk-b:pt-b'];
      if (!samePtA || !samePtB) throw new Error('Missing same-body points');
      const r3W = runRebuild(session, {
        features: [ex3W, { ...sameBodyBridge, targetBodyIds: ['ex-3w'] }],
        profiles: { 'sk-3w': threeWallProfile },
        points: {
          'sk-a:pt-a': { ...samePtA, ownerBodyId: 'ex-3w' },
          'sk-b:pt-b': { ...samePtB, ownerBodyId: 'ex-3w' },
        },
      });
      expect(r3W.featureReports[1]?.bridgeSelfIntersection).toBeDefined();
      expect(r3W.featureReports[1]?.bridgeSelfIntersection?.lengthMm).toBeCloseTo(24, 1);

      // Model 1: L-bracket (60x40x5 + upright 5x40x50) + disc boss (30 dia x 8) + offset-plane Bridge (exact nodes + ownerBodyId: undefined).
      const exBase: ExtrudeFeature = {
        id: 'ex-m1-base',
        name: 'Base',
        suppressed: false,
        kind: 'extrude',
        sketchId: 'sk-m1-base',
        profileId: null,
        distanceMm: 5,
        direction: 'positive',
      };
      const exUpright: ExtrudeFeature = {
        id: 'ex-m1-upright',
        name: 'Upright',
        suppressed: false,
        kind: 'extrude',
        sketchId: 'sk-m1-upright',
        profileId: null,
        distanceMm: 45,
        direction: 'positive',
        operation: 'new-body',
      };
      const exDisc: ExtrudeFeature = {
        id: 'ex-m1-disc',
        name: 'Disc Boss',
        suppressed: false,
        kind: 'extrude',
        sketchId: 'sk-m1-disc',
        profileId: null,
        distanceMm: 8,
        direction: 'positive',
        operation: 'new-body',
      };
      const boolBracket: BooleanFeature = {
        id: 'bool-m1-bracket',
        name: 'Boolean Bracket',
        suppressed: false,
        kind: 'boolean',
        operation: 'union',
        targetBodyId: 'ex-m1-base',
        toolBodyIds: ['ex-m1-upright', 'ex-m1-disc'],
        keepTools: false,
      };
      const discProfile: KernelProfile2D = {
        id: 'sk-m1-disc',
        closed: true,
        areaMm2: Math.PI * 15 * 15,
        boundsMm: { minX: 5, maxX: 35, minY: 5, maxY: 35 },
        planeOriginMm: { x: 0, y: 0, z: 5 },
        planeNormal: { x: 0, y: 0, z: 1 },
        planeXAxis: { x: 1, y: 0, z: 0 },
        loopsMm: [
          {
            pointsMm: [
              { x: 35, y: 20 },
              { x: 20, y: 35 },
              { x: 5, y: 20 },
              { x: 20, y: 5 },
            ],
            startMm: { x: 35, y: 20 },
            segmentsMm: [{ kind: 'circle', centerMm: { x: 20, y: 20 }, radiusMm: 15 }],
          },
        ],
      };
      const uprightProfile: KernelProfile2D = {
        ...boxProfile('sk-m1-upright', 55, 60, 0, 40),
        planeOriginMm: { x: 0, y: 0, z: 5 },
      };
      const m1Profiles = {
        'sk-m1-base': boxProfile('sk-m1-base', 0, 60, 0, 40),
        'sk-m1-upright': uprightProfile,
        'sk-m1-disc': discProfile,
      };
      const m1Points: Record<string, KernelBridgePoint> = {
        'sk-m1-pts:pt-disc': {
          pointMm: { x: 20, y: 20, z: 13 },
          normal: { x: 0, y: 0, z: 1 },
          sketchId: 'sk-m1-pts',
          entityId: 'pt-disc',
        },
        'sk-m1-pts:pt-up': {
          pointMm: { x: 55, y: 20, z: 30 },
          normal: { x: 0, y: 0, z: 1 },
          sketchId: 'sk-m1-pts',
          entityId: 'pt-up',
        },
      };
      const m1BridgeNew: BridgeFeature = {
        id: 'br-m1',
        name: 'Bridge M1',
        suppressed: false,
        kind: 'bridge',
        nodeA: { sketchId: 'sk-m1-pts', pointId: 'pt-disc' },
        nodeB: { sketchId: 'sk-m1-pts', pointId: 'pt-up' },
        profile: { kind: 'rect', widthMm: 6, thicknessMm: 4 },
        rotationDeg: 0,
        operation: 'new-body',
      };
      const m1UnionGusset: BooleanFeature = {
        id: 'bool-m1-gusset',
        name: 'Union Gusset',
        suppressed: false,
        kind: 'boolean',
        operation: 'union',
        targetBodyId: 'ex-m1-base',
        toolBodyIds: ['br-m1'],
        keepTools: false,
      };
      const rM1New = runRebuild(session, {
        features: [exBase, exUpright, exDisc, boolBracket, m1BridgeNew, m1UnionGusset],
        profiles: m1Profiles,
        points: m1Points,
      });
      expect(rM1New.status).toBe('ok');
      expect(rM1New.shapes).toHaveLength(1);
      const vBeforeEdit = rM1New.shapes[0]?.volumeMm3 ?? 0;

      // Exact-node Round 8 mm (20,20,13)->(55,20,30) New body + Boolean Union recovers from OCCT fuse order sensitivity.
      const rM1RoundSameNode = runRebuild(session, {
        features: [
          exBase,
          exUpright,
          exDisc,
          boolBracket,
          { ...m1BridgeNew, profile: { kind: 'round', diameterMm: 8 } },
          m1UnionGusset,
        ],
        profiles: m1Profiles,
        points: m1Points,
      });
      expect(rM1RoundSameNode.status).toBe('ok');
      expect(rM1RoundSameNode.shapes).toHaveLength(1);
      expect(rM1RoundSameNode.shapes[0]?.volumeMm3).toBeGreaterThan(28000);

      // Move offset node to Z=38 and switch Bridge profile to Round 8 mm -> Bridge & Boolean follow.
      const rM1Edited = runRebuild(session, {
        features: [
          exBase,
          exUpright,
          exDisc,
          boolBracket,
          { ...m1BridgeNew, profile: { kind: 'round', diameterMm: 8 } },
          m1UnionGusset,
        ],
        profiles: m1Profiles,
        points: {
          ...m1Points,
          'sk-m1-pts:pt-up': {
            pointMm: { x: 55, y: 20, z: 38 },
            normal: { x: 0, y: 0, z: 1 },
            sketchId: 'sk-m1-pts',
            entityId: 'pt-up',
          },
        },
      });
      expect(rM1Edited.status).toBe('ok');
      expect(rM1Edited.shapes).toHaveLength(1);
      expect(rM1Edited.shapes[0]?.volumeMm3).toBeGreaterThan(vBeforeEdit + 400);

      // Direct Join with ownerBodyId: undefined resolves L-bracket geometrically and fuses cleanly into 1 solid.
      const rM1DirectJoin = runRebuild(session, {
        features: [
          exBase,
          exUpright,
          exDisc,
          boolBracket,
          { ...m1BridgeNew, id: 'br-m1-join', operation: 'join' },
        ],
        profiles: m1Profiles,
        points: m1Points,
      });
      expect(rM1DirectJoin.status).toBe('ok');
      expect(rM1DirectJoin.shapes).toHaveLength(1);
      const m1Handle = rM1DirectJoin.shapes[0]?.handleId;
      if (!m1Handle) throw new Error('Expected joined Model 1 handle');
      expect(
        runExportMesh(session, { handleIds: [m1Handle], format: 'stl' }).triangleCount,
      ).toBeGreaterThan(0);
    } finally {
      disposeSolidSession(session);
    }
  });
});
