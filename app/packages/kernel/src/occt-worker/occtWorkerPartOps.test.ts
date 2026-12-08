import { describe, expect, it } from 'vitest';
import { setOC } from 'replicad';
import initOpenCascade from 'replicad-opencascadejs';
import type {
  CircularPatternFeature,
  DirectEditFeature,
  DraftFeature,
  ExtrudeFeature,
  LoftFeature,
  MirrorBodyFeature,
  ShellFeature,
  SweepFeature,
} from '@3da/core';
import type { KernelProfile2D } from '../protocol/types';
import { runRebuild } from './solidRebuild';
import { createSolidSession, disposeSolidSession } from './solidSession';

function boxProfile(id: string, minX: number, maxX: number, z = 0): KernelProfile2D {
  return {
    id,
    closed: true,
    areaMm2: (maxX - minX) * (maxX - minX),
    boundsMm: { minX, maxX, minY: minX, maxY: maxX },
    planeOriginMm: { x: 0, y: 0, z },
    planeNormal: { x: 0, y: 0, z: 1 },
    planeXAxis: { x: 1, y: 0, z: 0 },
    loopsMm: [
      {
        pointsMm: [
          { x: minX, y: minX },
          { x: maxX, y: minX },
          { x: maxX, y: maxX },
          { x: minX, y: maxX },
        ],
        startMm: { x: minX, y: minX },
        segmentsMm: [
          { kind: 'line', endMm: { x: maxX, y: minX } },
          { kind: 'line', endMm: { x: maxX, y: maxX } },
          { kind: 'line', endMm: { x: minX, y: maxX } },
          { kind: 'line', endMm: { x: minX, y: minX } },
        ],
      },
    ],
  };
}

describe('OCCT worker Schema 7 Part ops (C28-C30, C32)', () => {
  it('runs real OCCT Shell, Draft, Loft, CircularPattern, MirrorBody, Sweep, and DirectEdit', async () => {
    const oc = await initOpenCascade();
    setOC(oc);
    const session = createSolidSession();
    try {
      const ex: ExtrudeFeature = {
        id: 'ex-1',
        name: 'Extrude 1',
        suppressed: false,
        kind: 'extrude',
        sketchId: 'sk-1',
        profileId: null,
        distanceMm: 20,
        direction: 'positive',
      };
      const pathProfile: KernelProfile2D = {
        id: 'sk-path',
        closed: false,
        boundsMm: { minX: 0, maxX: 0, minY: 0, maxY: 30 },
        planeOriginMm: { x: 0, y: 0, z: 0 },
        planeNormal: { x: 0, y: -1, z: 0 },
        planeXAxis: { x: 1, y: 0, z: 0 },
        openPolylinesMm: [
          {
            pointsMm: [
              { x: 0, y: 0 },
              { x: 0, y: 25 },
            ],
          },
        ],
      };
      const profiles = {
        'sk-1': boxProfile('sk-1', 0, 20, 0),
        'sk-top': boxProfile('sk-top', 5, 15, 25),
        'sk-sweep-prof': boxProfile('sk-sweep-prof', -2, 2, 0),
        'sk-path': pathProfile,
      };

      // 1. Shell (20^3 = 8000 -> inside 2mm open top face -> much smaller wall volume)
      const shellFeat: ShellFeature = {
        id: 'sh-1',
        name: 'Shell 1',
        suppressed: false,
        kind: 'shell',
        bodyId: 'ex-1',
        thicknessMm: 2,
        direction: 'inside',
        openFaces: [{ kind: 'face', featureId: 'ex-1', role: 'cap:end' }],
      };
      const resShell = runRebuild(session, { features: [ex, shellFeat], profiles });
      expect(resShell.status).toBe('ok');
      expect(resShell.shapes[0]?.volumeMm3 ?? 0).toBeLessThan(6000);
      expect(resShell.shapes[0]?.volumeMm3 ?? 0).toBeGreaterThan(3000);

      // 2. Draft (side faces tapered relative to XY reduces volume on +5° inward draft)
      const draftFeat: DraftFeature = {
        id: 'dr-1',
        name: 'Draft 1',
        suppressed: false,
        kind: 'draft',
        bodyId: 'ex-1',
        angleDeg: 5,
        neutralPlane: 'XY',
        faces: [],
      };
      const resDraft = runRebuild(session, { features: [ex, draftFeat], profiles });
      expect(resDraft.status).toBe('ok');
      expect(resDraft.shapes[0]?.volumeMm3 ?? 0).toBeGreaterThan(5000);

      // 3. Loft (20x20 at z=0 to 10x10 at z=25 frustum ~ 5833 mm^3)
      const loftFeat: LoftFeature = {
        id: 'lf-1',
        name: 'Loft 1',
        suppressed: false,
        kind: 'loft',
        profileSketchIds: ['sk-1', 'sk-top'],
        ruled: true,
        operation: 'new-body',
      };
      const resLoft = runRebuild(session, { features: [loftFeat], profiles });
      expect(resLoft.status).toBe('ok');
      expect(resLoft.shapes[0]?.volumeMm3 ?? 0).toBeGreaterThan(5500);

      // 4. Sweep along path
      const sweepFeat: SweepFeature = {
        id: 'sw-1',
        name: 'Sweep 1',
        suppressed: false,
        kind: 'sweep',
        profileSketchId: 'sk-sweep-prof',
        pathSketchId: 'sk-path',
        operation: 'new-body',
      };
      const resSweep = runRebuild(session, { features: [sweepFeat], profiles });
      expect(resSweep.status).toBe('ok');
      expect(resSweep.shapes[0]?.volumeMm3 ?? 0).toBeGreaterThan(300);

      // 5. CircularPattern new-bodies (count 3 => 3 shapes)
      const circFeat: CircularPatternFeature = {
        id: 'cp-1',
        name: 'Circular 1',
        suppressed: false,
        kind: 'circular-pattern',
        bodyId: 'ex-1',
        axis: { kind: 'base', axis: 'z' },
        count: 3,
        totalAngleDeg: 360,
        result: 'new-bodies',
      };
      const resCirc = runRebuild(session, { features: [ex, circFeat], profiles });
      expect(resCirc.status).toBe('ok');
      expect(resCirc.shapes).toHaveLength(3);

      // 6. MirrorBody new-body across YZ => 2 bodies
      const mirrorFeat: MirrorBodyFeature = {
        id: 'mb-1',
        name: 'Mirror 1',
        suppressed: false,
        kind: 'mirror-body',
        bodyId: 'ex-1',
        plane: { kind: 'base', plane: 'YZ' },
        result: 'new-body',
      };
      const resMirror = runRebuild(session, { features: [ex, mirrorFeat], profiles });
      expect(resMirror.status).toBe('ok');
      expect(resMirror.shapes).toHaveLength(2);

      // 7. DirectEdit Push/Pull +10 mm on cap:end increases 20x20x20 (8000) to 12000 mm^3
      const deFeat: DirectEditFeature = {
        id: 'pe-1',
        name: 'Push/Pull 1',
        suppressed: false,
        kind: 'direct-edit',
        bodyId: 'ex-1',
        mode: 'push-pull',
        face: { kind: 'face', featureId: 'ex-1', role: 'cap:end' },
        distanceMm: 10,
      };
      const resDe = runRebuild(session, { features: [ex, deFeat], profiles });
      expect(resDe.status).toBe('ok');
      expect(Math.round(resDe.shapes[0]?.volumeMm3 ?? 0)).toBeCloseTo(12000, -1);

      // 8. Broken-reference DirectEdit keeps last good solid and emits warning report
      const brokenDe: DirectEditFeature = {
        ...deFeat,
        id: 'de-broken',
        face: { kind: 'face', featureId: 'ex-1', role: 'side:deleted' },
      };
      const resBroken = runRebuild(session, { features: [ex, brokenDe], profiles });
      expect(resBroken.status).toBe('ok');
      expect(Math.round(resBroken.shapes[0]?.volumeMm3 ?? 0)).toBeCloseTo(8000, -1);
      expect(resBroken.featureReports[1]).toMatchObject({
        status: 'warning',
        message: 'Original face missing · Re-pick face',
      });
    } finally {
      disposeSolidSession(session);
    }
  });
});
