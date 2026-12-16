import { beforeAll, describe, expect, it } from 'vitest';
import { measureVolume, setOC } from 'replicad';
import initOpenCascade from 'replicad-opencascadejs';
import {
  DEFAULT_CREST_TRUNCATION_MM,
  DEFAULT_ROOT_CLEARANCE_MM,
  TR_THREAD_SIZES,
  applyThreadFitToGeometry,
  computeThreadToothProfile,
  resolveIsoThreadGeometry,
  resolveThreadFit,
  resolveTrapezoidalThreadGeometry,
  type CutFeature,
  type ExtrudeFeature,
  type HoleFeature,
  type HoleThreadSpec,
  type SweepFeature,
  type ThreadGeometryParams,
} from '@3da/core';
import type { KernelMeshData, KernelProfile2D } from '../protocol/types';
import { runExportMesh, tessellateStoredShape } from './solidIo';
import { runRebuild } from './solidRebuild';
import {
  createSolidSession,
  disposeSolidSession,
  requireShape,
  type SolidSession,
} from './solidSession';

function rectProf(id: string, halfW: number, halfH: number, z = 0): KernelProfile2D {
  const p0 = { x: -halfW, y: -halfH };
  const pts = [p0, { x: halfW, y: -halfH }, { x: halfW, y: halfH }, { x: -halfW, y: halfH }];
  return {
    id,
    closed: true,
    boundsMm: { minX: -halfW, maxX: halfW, minY: -halfH, maxY: halfH },
    planeOriginMm: { x: 0, y: 0, z },
    planeXAxis: { x: 1, y: 0, z: 0 },
    planeNormal: { x: 0, y: 0, z: 1 },
    loopsMm: [
      {
        pointsMm: pts,
        startMm: p0,
        segmentsMm: pts.map((_p, i) => ({
          kind: 'line' as const,
          endMm: pts[(i + 1) % pts.length] ?? p0,
        })),
      },
    ],
  };
}

function circleProf(id: string, radiusMm: number, z = 0): KernelProfile2D {
  return {
    id,
    closed: true,
    boundsMm: { minX: -radiusMm, maxX: radiusMm, minY: -radiusMm, maxY: radiusMm },
    planeOriginMm: { x: 0, y: 0, z },
    planeXAxis: { x: 1, y: 0, z: 0 },
    planeNormal: { x: 0, y: 0, z: 1 },
    loopsMm: [
      {
        pointsMm: [],
        segmentsMm: [{ kind: 'circle' as const, centerMm: { x: 0, y: 0 }, radiusMm }],
      },
    ],
  };
}

function toothProf(
  id: string,
  pts: readonly { readonly r: number; readonly z: number }[],
): KernelProfile2D {
  const first = pts[0] ?? { r: 1, z: 0 };
  let minR = Infinity;
  let maxR = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  for (const p of pts) {
    if (p.r < minR) minR = p.r;
    if (p.r > maxR) maxR = p.r;
    if (p.z < minZ) minZ = p.z;
    if (p.z > maxZ) maxZ = p.z;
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
        segmentsMm: pts.map((_p, i) => {
          const next = pts[(i + 1) % pts.length] ?? first;
          return { kind: 'line' as const, endMm: { x: next.r, y: next.z } };
        }),
      },
    ],
  };
}

function countOpenEdges(mesh: KernelMeshData): number {
  const counts = new Map<string, number>();
  const p = mesh.positionsMm;
  const idx = mesh.indices;
  const key = (i: number): string =>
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
    bump(key(ia), key(ib));
    bump(key(ib), key(ic));
    bump(key(ic), key(ia));
  }
  let open = 0;
  for (const c of counts.values()) if (c === 1) open += 1;
  return open;
}

function buildIsoHoleSpec(mode: 'threaded' | 'external-thread'): {
  readonly spec: HoleThreadSpec;
  readonly geom: ThreadGeometryParams;
} {
  const fit = resolveThreadFit({ fitPreset: 'standard' }, true);
  const geom = applyThreadFitToGeometry(resolveIsoThreadGeometry(10, 1.5, 1, 'right', 0), fit);
  const isExt = mode === 'external-thread';
  return {
    geom,
    spec: {
      system: 'metric',
      sizeLabel: 'M10',
      threadSeries: 'coarse',
      fitPreset: 'standard',
      radialClearanceMm: fit.radialClearanceMm,
      matesWithMetal: false,
      crestTruncationMm: DEFAULT_CREST_TRUNCATION_MM,
      rootClearanceMm: DEFAULT_ROOT_CLEARANCE_MM,
      firstTurnChamfer: true,
      entryMode: 'chamfer',
      standard: 'iso',
      majorDiaMm: isExt ? geom.majorDiaMm : geom.nutMajorDiaMm,
      minorDiaMm: isExt ? geom.screwMinorDiaMm : geom.nutMinorDiaMm,
      pitchMm: geom.pitchMm,
      leadMm: geom.leadMm,
      starts: 1,
      leftHand: false,
      flankAngleDeg: 60,
      crestFlatMm: geom.crestFlatMm,
      rootFlatMm: geom.rootFlatMm,
    },
  };
}

function buildCoaxialHelicalRod(geom: ThreadGeometryParams, lengthMm: number) {
  const tooth = computeThreadToothProfile(geom, 'external');
  const profiles: Record<string, KernelProfile2D> = {
    'core-sk': circleProf('core-sk', geom.screwMinorDiaMm * 0.5, 0),
    'tooth-sk': toothProf('tooth-sk', tooth.profile),
  };
  const core: ExtrudeFeature = {
    id: 'rod-core',
    name: 'Rod Core',
    suppressed: false,
    kind: 'extrude',
    sketchId: 'core-sk',
    profileId: 'core-sk',
    distanceMm: lengthMm,
    direction: 'positive',
    operation: 'new-body',
  };
  const sw: SweepFeature = {
    id: 'rod-helix',
    name: 'Rod Helix',
    suppressed: false,
    kind: 'sweep',
    profileSketchId: 'tooth-sk',
    pathSketchId: '',
    operation: 'join',
    targetBodyIds: ['rod-core'],
    helix: {
      pitchMm: geom.leadMm,
      heightMm: lengthMm,
      radiusMm: tooth.helixRadiusMm,
      centerMm: { x: 0, y: 0, z: 0 },
      axis: { x: 0, y: 0, z: 1 },
      leftHand: false,
      starts: 1,
      trimRangeMm: { minAxialMm: 0, maxAxialMm: lengthMm, outerRadiusMm: tooth.trimOuterRadiusMm },
    },
  };
  return { features: [core, sw], profiles };
}

function buildCoaxialHelicalNut(geom: ThreadGeometryParams, nutHeightMm: number) {
  const tooth = computeThreadToothProfile(geom, 'internal');
  const profiles: Record<string, KernelProfile2D> = {
    'blk-sk': rectProf('blk-sk', 9, 9, 0),
    'bore-sk': circleProf('bore-sk', geom.nutMinorDiaMm * 0.5, 0),
    'tooth-sk': toothProf('tooth-sk', tooth.profile),
  };
  const blk: ExtrudeFeature = {
    id: 'nut-blk',
    name: 'Nut Body',
    suppressed: false,
    kind: 'extrude',
    sketchId: 'blk-sk',
    profileId: 'blk-sk',
    distanceMm: nutHeightMm,
    direction: 'positive',
    operation: 'new-body',
  };
  const bore: CutFeature = {
    id: 'nut-bore',
    name: 'Nut Bore',
    suppressed: false,
    kind: 'cut',
    sketchId: 'bore-sk',
    profileId: 'bore-sk',
    distanceMm: nutHeightMm,
    direction: 'positive',
    targetBodyIds: ['nut-blk'],
  };
  const sw: SweepFeature = {
    id: 'nut-helix',
    name: 'Nut Helix',
    suppressed: false,
    kind: 'sweep',
    profileSketchId: 'tooth-sk',
    pathSketchId: '',
    operation: 'cut',
    targetBodyIds: ['nut-bore'],
    helix: {
      pitchMm: geom.leadMm,
      heightMm: nutHeightMm,
      radiusMm: tooth.helixRadiusMm,
      centerMm: { x: 0, y: 0, z: 0 },
      axis: { x: 0, y: 0, z: 1 },
      leftHand: false,
      starts: 1,
      trimRangeMm: {
        minAxialMm: 0,
        maxAxialMm: nutHeightMm,
        outerRadiusMm: tooth.trimOuterRadiusMm,
      },
    },
  };
  return { features: [blk, bore, sw], profiles };
}

describe('OCCT solidHoleThread integration', () => {
  beforeAll(async () => {
    const oc = await initOpenCascade();
    setOC(oc);
  }, 60_000);

  it('cuts watertight M10x1.5 threaded hole in a block that accepts a coaxial helical M10 bolt', () => {
    const sHole: SolidSession = createSolidSession();
    const sBolt: SolidSession = createSolidSession();
    try {
      const { geom, spec } = buildIsoHoleSpec('threaded');
      const profiles: Record<string, KernelProfile2D> = { 'sk-blk': rectProf('sk-blk', 20, 20, 0) };
      const ext: ExtrudeFeature = {
        id: 'ex-blk',
        name: 'Block',
        suppressed: false,
        kind: 'extrude',
        sketchId: 'sk-blk',
        profileId: 'sk-blk',
        distanceMm: 16,
        direction: 'positive',
        operation: 'new-body',
      };
      const hole: HoleFeature = {
        id: 'h-thr',
        name: 'Threaded Hole 1',
        suppressed: false,
        kind: 'hole',
        face: { kind: 'face', featureId: 'ex-blk', role: 'cap:start' },
        facePlane: {
          originMm: { x: 0, y: 0, z: 0 },
          normal: { x: 0, y: 0, z: -1 },
          xAxis: { x: 1, y: 0, z: 0 },
        },
        pointsMm: [{ x: 0, y: 0 }],
        holeType: 'threaded',
        diameterMm: spec.minorDiaMm,
        depth: 'through',
        threadSpec: spec,
      };
      const resHole = runRebuild(sHole, { features: [ext, hole], profiles });
      const holeSummary = resHole.shapes[0];
      expect(resHole.status, resHole.error?.message).toBe('ok');
      expect(holeSummary).toBeDefined();
      if (!holeSummary) return;
      expect(holeSummary.volumeMm3).toBeLessThan(40 * 40 * 16);
      expect(countOpenEdges(tessellateStoredShape(sHole, holeSummary.handleId, 'standard'))).toBe(
        0,
      );
      expect(
        runExportMesh(sHole, { handleIds: [holeSummary.handleId], format: 'stl' }).bytes.byteLength,
      ).toBeGreaterThan(1000);

      const resBolt = runRebuild(sBolt, buildCoaxialHelicalRod(geom, 14));
      const rodSummary = resBolt.shapes[0];
      expect(rodSummary).toBeDefined();
      if (!rodSummary) return;
      const hit = requireShape(sHole, holeSummary.handleId, 'holed').intersect(
        requireShape(sBolt, rodSummary.handleId, 'rod'),
      );
      const hitVol = measureVolume(hit);
      hit.delete();
      expect(hitVol).toBeLessThan(1e-3);
    } finally {
      disposeSolidSession(sHole);
      disposeSolidSession(sBolt);
    }
  }, 60_000);

  it('threads a picked Ø10x16 cylindrical boss externally to mate coaxially with an M10 helical nut', () => {
    const sBoss: SolidSession = createSolidSession();
    const sNut: SolidSession = createSolidSession();
    try {
      const { geom, spec } = buildIsoHoleSpec('external-thread');
      const profiles: Record<string, KernelProfile2D> = {
        'sk-boss': circleProf('sk-boss', 5, 0),
      };
      const bossExt: ExtrudeFeature = {
        id: 'ex-boss',
        name: 'Boss',
        suppressed: false,
        kind: 'extrude',
        sketchId: 'sk-boss',
        profileId: 'sk-boss',
        distanceMm: 16,
        direction: 'positive',
        operation: 'new-body',
      };
      const extHole: HoleFeature = {
        id: 'h-ext',
        name: 'Ext Thread 1',
        suppressed: false,
        kind: 'hole',
        face: { kind: 'face', featureId: 'ex-boss', role: 'cyl:0' },
        facePlane: {
          originMm: { x: 0, y: 0, z: 0 },
          normal: { x: 0, y: 0, z: -1 },
          xAxis: { x: 1, y: 0, z: 0 },
        },
        pointsMm: [{ x: 0, y: 0 }],
        holeType: 'external-thread',
        diameterMm: spec.majorDiaMm,
        depth: 12,
        threadSpec: {
          ...spec,
          cylinderAxis: {
            originMm: { x: 0, y: 0, z: 0 },
            axis: { x: 0, y: 0, z: 1 },
            radiusMm: 5,
            lengthMm: 16,
          },
        },
      };
      const resBoss = runRebuild(sBoss, { features: [bossExt, extHole], profiles });
      const bossSummary = resBoss.shapes[0];
      expect(resBoss.status, resBoss.error?.message).toBe('ok');
      expect(bossSummary).toBeDefined();
      if (!bossSummary) return;
      expect(bossSummary.volumeMm3).toBeLessThan(Math.PI * 25 * 16);
      expect(countOpenEdges(tessellateStoredShape(sBoss, bossSummary.handleId, 'standard'))).toBe(
        0,
      );
      expect(
        runExportMesh(sBoss, { handleIds: [bossSummary.handleId], format: 'stl' }).bytes.byteLength,
      ).toBeGreaterThan(1000);

      const resNut = runRebuild(sNut, buildCoaxialHelicalNut(geom, 8));
      const nutSummary = resNut.shapes[0];
      expect(nutSummary).toBeDefined();
      if (!nutSummary) return;
      const nutTranslated = requireShape(sNut, nutSummary.handleId, 'nut')
        .clone()
        .translate(0, 0, spec.pitchMm * 2);
      const hit = requireShape(sBoss, bossSummary.handleId, 'boss').intersect(nutTranslated);
      const hitVol = measureVolume(hit);
      nutTranslated.delete();
      hit.delete();
      expect(hitVol).toBeLessThan(1e-3);
    } finally {
      disposeSolidSession(sBoss);
      disposeSolidSession(sNut);
    }
  }, 60_000);

  it('cuts multi-start Tr8x8 countersunk threaded hole and supports timeline parameter edits', () => {
    const s: SolidSession = createSolidSession();
    try {
      const profiles: Record<string, KernelProfile2D> = { 'sk-blk': rectProf('sk-blk', 15, 15, 0) };
      const ext: ExtrudeFeature = {
        id: 'ex-1',
        name: 'Block',
        suppressed: false,
        kind: 'extrude',
        sketchId: 'sk-blk',
        profileId: 'sk-blk',
        distanceMm: 12,
        direction: 'positive',
        operation: 'new-body',
      };
      const trRow = TR_THREAD_SIZES.find((r) => r.code === 'Tr8x8') ?? TR_THREAD_SIZES[0];
      expect(trRow).toBeDefined();
      if (!trRow) return;
      const stdFit = resolveThreadFit({ fitPreset: 'standard' }, true);
      const looseFit = resolveThreadFit({ fitPreset: 'loose' }, true);
      const gStd = applyThreadFitToGeometry(
        resolveTrapezoidalThreadGeometry(trRow, 4, 'right', 0),
        stdFit,
      );
      const gLoose = applyThreadFitToGeometry(
        resolveTrapezoidalThreadGeometry(trRow, 4, 'left', 0),
        looseFit,
      );

      const mkHole = (g: typeof gStd, fit: typeof stdFit, leftHand: boolean): HoleFeature => ({
        id: 'h-tr',
        name: 'Tr8x8 Hole',
        suppressed: false,
        kind: 'hole',
        face: { kind: 'face', featureId: 'ex-1', role: 'cap:start' },
        facePlane: {
          originMm: { x: 0, y: 0, z: 0 },
          normal: { x: 0, y: 0, z: -1 },
          xAxis: { x: 1, y: 0, z: 0 },
        },
        pointsMm: [{ x: 0, y: 0 }],
        holeType: 'threaded',
        diameterMm: g.nutMinorDiaMm,
        depth: 'through',
        countersinkDiameterMm: 11,
        countersinkAngleDeg: 90,
        threadSpec: {
          system: 'tr',
          sizeLabel: 'Tr8x8',
          fitPreset: fit.preset,
          radialClearanceMm: fit.radialClearanceMm,
          matesWithMetal: false,
          crestTruncationMm: fit.crestTruncationMm,
          rootClearanceMm: fit.rootClearanceMm,
          firstTurnChamfer: true,
          entryMode: 'countersink',
          standard: 'tr',
          majorDiaMm: g.nutMajorDiaMm,
          minorDiaMm: g.nutMinorDiaMm,
          pitchMm: g.pitchMm,
          leadMm: g.leadMm,
          starts: 4,
          leftHand,
          flankAngleDeg: 30,
          crestFlatMm: g.crestFlatMm,
          rootFlatMm: g.rootFlatMm,
        },
      });

      const r1 = runRebuild(s, { features: [ext, mkHole(gStd, stdFit, false)], profiles });
      const sh1 = r1.shapes[0];
      expect(r1.status, r1.error?.message).toBe('ok');
      expect(sh1).toBeDefined();
      if (!sh1) return;
      expect(countOpenEdges(tessellateStoredShape(s, sh1.handleId, 'standard'))).toBe(0);

      const r2 = runRebuild(s, { features: [ext, mkHole(gLoose, looseFit, true)], profiles });
      const sh2 = r2.shapes[0];
      expect(r2.status, r2.error?.message).toBe('ok');
      expect(sh2).toBeDefined();
      if (!sh2) return;
      expect(sh2.volumeMm3).toBeLessThan(sh1.volumeMm3);
      expect(countOpenEdges(tessellateStoredShape(s, sh2.handleId, 'standard'))).toBe(0);
    } finally {
      disposeSolidSession(s);
    }
  }, 60_000);
});
