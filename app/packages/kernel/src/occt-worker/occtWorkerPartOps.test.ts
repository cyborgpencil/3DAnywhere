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
import { runTessellate } from './solidIo';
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

function roundedBoxProfile(
  id: string,
  inset: number,
  size: number,
  radius: number,
  z: number,
): KernelProfile2D {
  const x = inset;
  const y = inset;
  const w = size - 2 * inset;
  const r = Math.max(0.25, radius - inset);
  const k = r * (1 - Math.SQRT1_2);
  const start = { x: x + r, y };
  return {
    id,
    closed: true,
    areaMm2: w * w,
    boundsMm: { minX: x, maxX: x + w, minY: y, maxY: y + w },
    planeOriginMm: { x: 0, y: 0, z },
    planeNormal: { x: 0, y: 0, z: 1 },
    planeXAxis: { x: 1, y: 0, z: 0 },
    loopsMm: [
      {
        pointsMm: [],
        startMm: start,
        segmentsMm: [
          { kind: 'line', endMm: { x: x + w - r, y } },
          { kind: 'arc', endMm: { x: x + w, y: y + r }, midMm: { x: x + w - k, y: y + k } },
          { kind: 'line', endMm: { x: x + w, y: y + w - r } },
          { kind: 'arc', endMm: { x: x + w - r, y: y + w }, midMm: { x: x + w - k, y: y + w - k } },
          { kind: 'line', endMm: { x: x + r, y: y + w } },
          { kind: 'arc', endMm: { x, y: y + w - r }, midMm: { x: x + k, y: y + w - k } },
          { kind: 'line', endMm: { x, y: y + r } },
          { kind: 'arc', endMm: start, midMm: { x: x + k, y: y + k } },
        ],
      },
    ],
  };
}

function chamferBoxProfile(
  id: string,
  inset: number,
  size: number,
  chamfer: number,
  z: number,
): KernelProfile2D {
  const x = inset;
  const y = inset;
  const w = size - 2 * inset;
  const c = Math.max(0.25, chamfer - inset * (2 - Math.SQRT2));
  const pts = [
    { x: x + c, y },
    { x: x + w - c, y },
    { x: x + w, y: y + c },
    { x: x + w, y: y + w - c },
    { x: x + w - c, y: y + w },
    { x: x + c, y: y + w },
    { x, y: y + w - c },
    { x, y: y + c },
  ];
  return {
    id,
    closed: true,
    areaMm2: w * w,
    boundsMm: { minX: x, maxX: x + w, minY: y, maxY: y + w },
    planeOriginMm: { x: 0, y: 0, z },
    planeNormal: { x: 0, y: 0, z: 1 },
    planeXAxis: { x: 1, y: 0, z: 0 },
    loopsMm: [
      {
        pointsMm: pts,
        startMm: pts[0],
        segmentsMm: [...pts.slice(1), pts[0] ?? { x: x + c, y }].map((endMm) => ({
          kind: 'line' as const,
          endMm,
        })),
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
      if (resShell.shapes[0]) {
        const tess = runTessellate(session, { handleId: resShell.shapes[0].handleId });
        expect(tess.mesh.vertexFaceIds?.length).toBe(tess.mesh.positionsMm.length / 3);
        expect(tess.mesh.normals.length).toBe(tess.mesh.positionsMm.length);
        expect(tess.mesh.normals.some((n) => n !== 0)).toBe(true);
        expect((tess.mesh.edgePositionsMm?.length ?? 0) >= 6).toBe(true);
      }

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

  it('lofts rounded and chamfered edge-bevel shells and joins extrusions cleanly in real OCCT', async () => {
    const oc = await initOpenCascade();
    setOC(oc);
    const session = createSolidSession();
    try {
      const profiles: Record<string, KernelProfile2D> = {
        'r-bot': roundedBoxProfile('r-bot', 2, 60, 8, 0),
        'r-top': roundedBoxProfile('r-top', 0, 60, 8, 2),
        'r-cav': roundedBoxProfile('r-cav', 3, 60, 8, 20),
        'c-bot': chamferBoxProfile('c-bot', 0, 60, 10, 0),
        'c-mid': chamferBoxProfile('c-mid', 0, 60, 10, 18),
        'c-top': chamferBoxProfile('c-top', 2, 60, 10, 20),
        'cut-a': roundedBoxProfile('cut-a', 3, 60, 8, 12),
        'cut-b': roundedBoxProfile('cut-b', 8, 60, 8, 17),
      };
      const resRounded = runRebuild(session, {
        features: [
          {
            id: 'r-loft',
            name: 'Bottom Chamfer',
            suppressed: false,
            kind: 'loft',
            profileSketchIds: ['r-bot', 'r-top'],
            ruled: true,
            operation: 'new-body',
          },
          {
            id: 'r-wall',
            name: 'Wall',
            suppressed: false,
            kind: 'extrude',
            sketchId: 'r-top',
            profileId: null,
            distanceMm: 18,
            direction: 'positive',
            operation: 'join',
            targetBodyIds: ['r-loft'],
          },
          {
            id: 'r-cut',
            name: 'Cavity',
            suppressed: false,
            kind: 'cut',
            sketchId: 'r-cav',
            profileId: null,
            distanceMm: 17,
            direction: 'negative',
            targetBodyIds: ['r-loft'],
          },
        ],
        profiles,
      });
      expect(resRounded.status).toBe('ok');
      expect(resRounded.shapes).toHaveLength(1);
      expect(Math.round(resRounded.shapes[0]?.boundingBoxMm.max.z ?? 0)).toBe(20);
      expect(resRounded.shapes[0]?.volumeMm3 ?? 0).toBeGreaterThan(15_000);

      const resChamfer = runRebuild(session, {
        features: [
          {
            id: 'c-wall',
            name: 'Chamfer Wall',
            suppressed: false,
            kind: 'extrude',
            sketchId: 'c-bot',
            profileId: null,
            distanceMm: 18,
            direction: 'positive',
            operation: 'new-body',
          },
          {
            id: 'c-loft',
            name: 'Top Chamfer',
            suppressed: false,
            kind: 'loft',
            profileSketchIds: ['c-mid', 'c-top'],
            ruled: true,
            operation: 'join',
            targetBodyIds: ['c-wall'],
          },
        ],
        profiles,
      });
      expect(resChamfer.status).toBe('ok');
      expect(resChamfer.shapes).toHaveLength(1);
      expect(Math.round(resChamfer.shapes[0]?.boundingBoxMm.max.z ?? 0)).toBe(20);

      // Sloped Loft cut (reused for lid angle-break upper cavity) cuts cleanly and preserves body tip id
      const resCutLoft = runRebuild(session, {
        features: [
          {
            id: 'b-outer',
            name: 'Outer',
            suppressed: false,
            kind: 'extrude',
            sketchId: 'r-top',
            profileId: null,
            distanceMm: 20,
            direction: 'positive',
            operation: 'new-body',
          },
          {
            id: 'b-cut',
            name: 'Angle Cavity',
            suppressed: false,
            kind: 'loft',
            profileSketchIds: ['cut-a', 'cut-b'],
            ruled: true,
            operation: 'cut',
            targetBodyIds: ['b-outer'],
          },
        ],
        profiles,
      });
      expect(resCutLoft.status).toBe('ok');
      expect(resCutLoft.shapes).toHaveLength(1);
      expect(resCutLoft.shapes[0]?.featureId).toBe('b-outer');
      expect(resCutLoft.shapes[0]?.volumeMm3 ?? 0).toBeLessThan(68_000);
      expect(resCutLoft.shapes[0]?.volumeMm3 ?? 0).toBeGreaterThan(50_000);

      // Failed Loft wraps OCCT errors with loft feature.id attribution
      const invalidLoft: LoftFeature = {
        id: 'lf-fail',
        name: 'Coplanar Loft',
        suppressed: false,
        kind: 'loft',
        profileSketchIds: ['co-1', 'co-2'],
        ruled: true,
        operation: 'new-body',
      };
      const rBadLoft = runRebuild(session, {
        features: [invalidLoft],
        profiles: {
          'co-1': boxProfile('co-1', 0, 10, 0),
          'co-2': boxProfile('co-2', 2, 8, 0),
        },
      });
      expect(rBadLoft.status).toBe('rolled-back');
      expect(rBadLoft.error?.featureId).toBe('lf-fail');
    } finally {
      disposeSolidSession(session);
    }
  });

  it('rejects non-touching CircularPattern Join Compound and respects explicit Extrude Join targetBodyIds', () => {
    const session = createSolidSession();
    try {
      const profiles = {
        off: boxProfile('off', 20, 30, 0),
        b1: boxProfile('b1', 0, 10, 0),
        b2: boxProfile('b2', 50, 60, 0),
        cap: boxProfile('cap', 2, 8, 10),
      };
      const disjointCp: CircularPatternFeature = {
        id: 'cp-join',
        name: 'Circular Pattern 1',
        suppressed: false,
        kind: 'circular-pattern',
        bodyId: 'off-ex',
        axis: { kind: 'base', axis: 'z' },
        count: 4,
        totalAngleDeg: 360,
        result: 'join',
      };
      const baseOff: ExtrudeFeature = {
        id: 'off-ex',
        name: 'Off',
        suppressed: false,
        kind: 'extrude',
        sketchId: 'off',
        profileId: null,
        distanceMm: 10,
        direction: 'positive',
        operation: 'new-body',
      };
      const cpFail = runRebuild(session, { features: [baseOff, disjointCp], profiles });
      expect(cpFail.status).toBe('rolled-back');
      expect(cpFail.error?.message).toMatch(/do not touch/i);

      const b1: ExtrudeFeature = { ...baseOff, id: 'ex-1', sketchId: 'b1' };
      const b2: ExtrudeFeature = { ...baseOff, id: 'ex-2', sketchId: 'b2' };
      const joinFirst: ExtrudeFeature = {
        id: 'ex-3',
        name: 'Cap',
        suppressed: false,
        kind: 'extrude',
        sketchId: 'cap',
        profileId: null,
        distanceMm: 5,
        direction: 'positive',
        operation: 'join',
        targetBodyIds: ['ex-1'],
      };
      const joinRes = runRebuild(session, { features: [b1, b2, joinFirst], profiles });
      expect(joinRes.status).toBe('ok');
      expect(joinRes.shapes).toHaveLength(2);
      const ex1Shape = joinRes.shapes.find((s) => s.featureId === 'ex-1');
      const ex2Shape = joinRes.shapes.find((s) => s.featureId === 'ex-2');
      expect(Math.round(ex1Shape?.volumeMm3 ?? 0)).toBe(1180);
      expect(Math.round(ex2Shape?.volumeMm3 ?? 0)).toBe(1000);
    } finally {
      disposeSolidSession(session);
    }
  });
});
