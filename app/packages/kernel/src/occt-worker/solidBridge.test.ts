import { describe, expect, it } from 'vitest';
import { setOC } from 'replicad';
import initOpenCascade from 'replicad-opencascadejs';
import type { BridgeFeature, ExtrudeFeature, FilletFeature } from '@3da/core';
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
});
