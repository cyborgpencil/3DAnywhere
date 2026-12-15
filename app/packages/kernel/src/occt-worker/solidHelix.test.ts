import { beforeAll, describe, expect, it } from 'vitest';
import { getOC, measureVolume, setOC } from 'replicad';
import initOpenCascade from 'replicad-opencascadejs';
import type { ExtrudeFeature, SweepFeature } from '@3da/core';
import type { KernelMeshData, KernelProfile2D } from '../protocol/types';
import { runExportMesh, tessellateStoredShape } from './solidIo';
import { runRebuild } from './solidRebuild';
import {
  createSolidSession,
  disposeSolidSession,
  requireShape,
  type SolidSession,
} from './solidSession';

function axialToothProfile(
  id: string,
  pts: readonly { readonly r: number; readonly z: number }[],
): KernelProfile2D {
  const first = pts[0] ?? { r: 0, z: 0 };
  let minR = Infinity;
  let maxR = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  for (const p of pts) {
    minR = Math.min(minR, p.r);
    maxR = Math.max(maxR, p.r);
    minZ = Math.min(minZ, p.z);
    maxZ = Math.max(maxZ, p.z);
  }
  return {
    id,
    closed: true,
    boundsMm: { minX: minR, maxX: maxR, minY: minZ, maxY: maxZ },
    planeOriginMm: { x: 0, y: 0, z: 0 },
    planeXAxis: { x: 1, y: 0, z: 0 },
    planeNormal: { x: 0, y: -1, z: 0 },
    loopsMm: [
      {
        pointsMm: pts.map((p) => ({ x: p.r, y: p.z })),
        startMm: { x: first.r, y: first.z },
        segmentsMm: pts.map((_p, idx) => {
          const next = pts[(idx + 1) % pts.length] ?? first;
          return { kind: 'line' as const, endMm: { x: next.r, y: next.z } };
        }),
      },
    ],
  };
}

function circleWithOptionalHole(id: string, outerR: number, holeR?: number): KernelProfile2D {
  return {
    id,
    closed: true,
    boundsMm: { minX: -outerR, maxX: outerR, minY: -outerR, maxY: outerR },
    planeOriginMm: { x: 0, y: 0, z: 0 },
    planeXAxis: { x: 1, y: 0, z: 0 },
    planeNormal: { x: 0, y: 0, z: 1 },
    loopsMm: [
      {
        pointsMm: [],
        segmentsMm: [{ kind: 'circle' as const, centerMm: { x: 0, y: 0 }, radiusMm: outerR }],
        ...(holeR !== undefined
          ? {
              holesMm: [
                {
                  pointsMm: [],
                  segmentsMm: [
                    { kind: 'circle' as const, centerMm: { x: 0, y: 0 }, radiusMm: holeR },
                  ],
                },
              ],
            }
          : {}),
      },
    ],
  };
}

function countOpenBoundaryEdges(mesh: KernelMeshData): number {
  const counts = new Map<string, number>();
  const p = mesh.positionsMm;
  const idx = mesh.indices;
  const keyFor = (i: number): string =>
    `${String(Math.round((p[i * 3] ?? 0) * 1e4))},${String(Math.round((p[i * 3 + 1] ?? 0) * 1e4))},${String(Math.round((p[i * 3 + 2] ?? 0) * 1e4))}`;
  const bump = (a: string, b: string): void => {
    const k = a < b ? `${a}|${b}` : `${b}|${a}`;
    counts.set(k, (counts.get(k) ?? 0) + 1);
  };
  for (let i = 0; i + 2 < idx.length; i += 3) {
    const ia = idx[i];
    const ib = idx[i + 1];
    const ic = idx[i + 2];
    if (ia === undefined || ib === undefined || ic === undefined) continue;
    const ka = keyFor(ia);
    const kb = keyFor(ib);
    const kc = keyFor(ic);
    bump(ka, kb);
    bump(kb, kc);
    bump(kc, ka);
  }
  let open = 0;
  for (const c of counts.values()) {
    if (c !== 2) open += 1;
  }
  return open;
}

function isBRepValid(handleId: string, session: SolidSession): boolean {
  const oc = getOC();
  const shape = requireShape(session, handleId, 'for validation');
  const checker = new oc.BRepCheck_Analyzer(shape.wrapped, true);
  try {
    return checker.IsValid();
  } finally {
    checker.delete();
  }
}

type HelixCylinderSpec = {
  readonly idPrefix: string;
  readonly op: 'join' | 'cut';
  readonly outerR: number;
  readonly holeR?: number | undefined;
  readonly height: number;
  readonly lead: number;
  readonly starts: number;
  readonly leftHand: boolean;
  readonly rInner: number;
  readonly rOuter: number;
  readonly halfInner: number;
  readonly halfOuter: number;
};

function rebuildThreadedCylinder(session: SolidSession, spec: HelixCylinderSpec): string {
  const baseFeat: ExtrudeFeature = {
    id: `${spec.idPrefix}-base`,
    name: `${spec.idPrefix} Base`,
    kind: 'extrude',
    suppressed: false,
    sketchId: `${spec.idPrefix}-sk-base`,
    profileId: null,
    distanceMm: spec.height,
    direction: 'positive',
    operation: 'new-body',
  };
  const sweepFeat: SweepFeature = {
    id: `${spec.idPrefix}-helix`,
    name: `${spec.idPrefix} Helix`,
    kind: 'sweep',
    suppressed: false,
    profileSketchId: `${spec.idPrefix}-sk-tooth`,
    pathSketchId: `${spec.idPrefix}-sk-tooth`,
    operation: spec.op,
    targetBodyIds: [baseFeat.id],
    helix: {
      pitchMm: spec.lead,
      heightMm: spec.height,
      radiusMm: (spec.rInner + spec.rOuter) * 0.5,
      centerMm: { x: 0, y: 0, z: 0 },
      axis: { x: 0, y: 0, z: 1 },
      leftHand: spec.leftHand,
      starts: spec.starts,
      trimRangeMm: { minAxialMm: 0, maxAxialMm: spec.height, outerRadiusMm: spec.rOuter + 2 },
    },
  };
  const res = runRebuild(session, {
    features: [baseFeat, sweepFeat],
    profiles: {
      [baseFeat.sketchId]: circleWithOptionalHole(baseFeat.sketchId, spec.outerR, spec.holeR),
      [sweepFeat.profileSketchId]: axialToothProfile(sweepFeat.profileSketchId, [
        { r: spec.rInner, z: -spec.halfInner },
        { r: spec.rOuter, z: -spec.halfOuter },
        { r: spec.rOuter, z: spec.halfOuter },
        { r: spec.rInner, z: spec.halfInner },
      ]),
    },
    rollback: { mode: 'end' },
  });
  expect(res.status).toBe('ok');
  const handleId = res.shapes[0]?.handleId;
  expect(handleId).toBeDefined();
  if (!handleId) throw new Error(`Missing handle for ${spec.idPrefix}`);
  expect(isBRepValid(handleId, session)).toBe(true);
  expect(countOpenBoundaryEdges(tessellateStoredShape(session, handleId, 'standard'))).toBe(0);
  return handleId;
}

function measureMateIntersection(
  sessionA: SolidSession,
  handleA: string,
  sessionB: SolidSession,
  handleB: string,
): { readonly hitVol: number; readonly volA: number } {
  const shapeA = requireShape(sessionA, handleA, 'for mate check');
  const shapeB = requireShape(sessionB, handleB, 'for mate check');
  const hit = shapeA.intersect(shapeB);
  try {
    return { hitVol: measureVolume(hit), volA: measureVolume(shapeA) };
  } finally {
    hit.delete();
  }
}

describe('OCCT helical thread engine (solidHelix)', () => {
  beforeAll(async () => {
    const oc = await initOpenCascade();
    setOC(oc);
  }, 60_000);

  it('builds watertight mating M10x1.5 ISO screw and nut with zero overlap and clean STL export', () => {
    const screwSession = createSolidSession();
    const nutSession = createSolidSession();
    try {
      const pitch = 1.5;
      const height = 9;
      const dMajor = 10;
      const hTri = (Math.sqrt(3) / 2) * pitch;
      const rCore = dMajor * 0.5 - (5 / 8) * hTri;
      const rRootEmbed = rCore - 0.1;
      const rCrest = dMajor * 0.5;
      const halfCrest = pitch / 16;
      const tan30 = Math.tan(Math.PI / 6);

      const boltId = rebuildThreadedCylinder(screwSession, {
        idPrefix: 'm10-bolt',
        op: 'join',
        outerR: rCore,
        height,
        lead: pitch,
        starts: 1,
        leftHand: false,
        rInner: rRootEmbed,
        rOuter: rCrest,
        halfInner: halfCrest + (rCrest - rRootEmbed) * tan30,
        halfOuter: halfCrest,
      });
      const boltStl = runExportMesh(screwSession, { handleIds: [boltId], format: 'stl' });
      expect(boltStl.bytes.byteLength).toBeGreaterThan(1000);
      expect(boltStl.triangleCount).toBeGreaterThan(200);

      const clearance = 0.25;
      const rNutBore = rCore + clearance;
      const rCutInner = rNutBore - 0.15;
      const rCutOuter = rCrest + clearance;
      const nutId = rebuildThreadedCylinder(nutSession, {
        idPrefix: 'm10-nut',
        op: 'cut',
        outerR: 9,
        holeR: rNutBore,
        height,
        lead: pitch,
        starts: 1,
        leftHand: false,
        rInner: rCutInner,
        rOuter: rCutOuter,
        halfInner: halfCrest + (rCutOuter - rCutInner) * tan30,
        halfOuter: halfCrest,
      });
      const { hitVol, volA } = measureMateIntersection(screwSession, boltId, nutSession, nutId);
      expect(hitVol).toBeLessThan(volA * 0.02);
      expect(hitVol).toBe(0);
    } finally {
      disposeSolidSession(screwSession);
      disposeSolidSession(nutSession);
    }
  }, 120_000);

  it('builds 4-start Tr8x8 trapezoidal leadscrew + mating nut (RH) and distinct LH variant', () => {
    const screwSession = createSolidSession();
    const nutSession = createSolidSession();
    const lhSession = createSolidSession();
    try {
      const pitch = 2.0;
      const starts = 4;
      const lead = pitch * starts;
      const height = 6;
      const d = 8;
      const ac = 0.25;
      const rMinorScrew = (d - 2 * (0.5 * pitch + ac)) * 0.5;
      const rRootEmbed = rMinorScrew - 0.12;
      const rMajorScrew = d * 0.5;
      const tan15 = Math.tan((15 * Math.PI) / 180);
      const halfCrest = 0.366 * pitch * 0.5;

      const screwOpts = {
        op: 'join' as const,
        outerR: rMinorScrew,
        height,
        lead,
        starts,
        rInner: rRootEmbed,
        rOuter: rMajorScrew,
        halfInner: halfCrest + (rMajorScrew - rRootEmbed) * tan15,
        halfOuter: halfCrest,
      };
      const rhId = rebuildThreadedCylinder(screwSession, {
        ...screwOpts,
        idPrefix: 'tr8x8-rh',
        leftHand: false,
      });
      const lhId = rebuildThreadedCylinder(lhSession, {
        ...screwOpts,
        idPrefix: 'tr8x8-lh',
        leftHand: true,
      });

      const rNutBore = rMinorScrew + 0.2;
      const rCutInner = rNutBore - 0.15;
      const rCutOuter = (d + 2 * ac) * 0.5;
      const nutId = rebuildThreadedCylinder(nutSession, {
        idPrefix: 'tr8x8-nut',
        op: 'cut',
        outerR: 8.5,
        holeR: rNutBore,
        height,
        lead,
        starts,
        leftHand: false,
        rInner: rCutInner,
        rOuter: rCutOuter,
        halfInner: halfCrest + (rCutOuter - rCutInner) * tan15,
        halfOuter: halfCrest,
      });

      const rhMate = measureMateIntersection(screwSession, rhId, nutSession, nutId);
      expect(rhMate.hitVol).toBeLessThan(rhMate.volA * 0.02);
      expect(rhMate.hitVol).toBe(0);
      const lhMate = measureMateIntersection(lhSession, lhId, nutSession, nutId);
      expect(lhMate.hitVol).toBeGreaterThan(rhMate.hitVol + 1);
    } finally {
      disposeSolidSession(screwSession);
      disposeSolidSession(nutSession);
      disposeSolidSession(lhSession);
    }
  }, 120_000);

  it('builds watertight ACME 29 deg 1/2-10 LH screw distinct from RH variant', () => {
    const rhSession = createSolidSession();
    const lhSession = createSolidSession();
    try {
      const d = 12.7;
      const pitch = 2.54;
      const rCore = d * 0.5 - 0.5 * pitch - 0.127;
      const rRootEmbed = rCore - 0.1;
      const rCrest = d * 0.5;
      const halfCrest = 0.3707 * pitch * 0.5;
      const halfRoot = halfCrest + (rCrest - rRootEmbed) * Math.tan((14.5 * Math.PI) / 180);
      const acmeOpts = {
        op: 'join' as const,
        outerR: rCore,
        height: 8,
        lead: pitch,
        starts: 1,
        rInner: rRootEmbed,
        rOuter: rCrest,
        halfInner: halfRoot,
        halfOuter: halfCrest,
      };
      const rhId = rebuildThreadedCylinder(rhSession, {
        ...acmeOpts,
        idPrefix: 'acme-rh',
        leftHand: false,
      });
      const lhId = rebuildThreadedCylinder(lhSession, {
        ...acmeOpts,
        idPrefix: 'acme-lh',
        leftHand: true,
      });
      const { hitVol, volA } = measureMateIntersection(lhSession, lhId, rhSession, rhId);
      expect(hitVol).toBeLessThan(volA * 0.98);
    } finally {
      disposeSolidSession(rhSession);
      disposeSolidSession(lhSession);
    }
  }, 120_000);
});
