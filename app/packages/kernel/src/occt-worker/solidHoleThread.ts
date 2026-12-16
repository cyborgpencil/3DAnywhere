import { makeCylinder, measureVolume, type Shape3D } from 'replicad';
import {
  computeThreadToothProfile,
  type HoleFeature,
  type HoleThreadSpec,
  type SweepFeature,
  type Vec2Mm,
  type Vec3,
  type Vec3Mm,
} from '@3da/core';
import { defaultVolumeSanityCheck, KernelError } from '../api/types';
import type { BoundingBoxMm, KernelFacePlane, KernelShapeSummary } from '../protocol/types';
import {
  holePointWorld,
  resolveHoleFaceAndTarget,
  validateHoleFeature,
} from '../rebuild/holeHelpers';
import { carryRolesAfterMove, inspectShapeEdges } from './solidFaceTags';
import { buildHelixSweepStarts } from './solidHelix';
import { buildExternalThreadCutters } from './solidHoleExternalThread';
import {
  addVec,
  asTuple,
  buildRevolvedRingCut,
  crossVec,
  makeMeridianProfile,
  normVec,
  OVER_CUT_MM,
  threadSpecToGeom,
} from './solidHoleThreadUtils';
import { requireShape, summarizeShape, type SolidSession } from './solidSession';

function effectiveThroughBboxSpan(
  entryMm: Vec3Mm,
  inward: Vec3,
  bbox: BoundingBoxMm,
  feature: HoleFeature,
): number {
  if (feature.depth !== 'through') {
    return feature.depth;
  }
  let maxProj = 0;
  for (const x of [bbox.min.x, bbox.max.x]) {
    for (const y of [bbox.min.y, bbox.max.y]) {
      for (const z of [bbox.min.z, bbox.max.z]) {
        const dot =
          (x - entryMm.x) * inward.x + (y - entryMm.y) * inward.y + (z - entryMm.z) * inward.z;
        if (dot > maxProj) maxProj = dot;
      }
    }
  }
  return Math.max(maxProj + 0.5, 1);
}

function unwrapSingleSolid(shape: Shape3D): { readonly s: Shape3D; readonly owned: boolean } {
  if (shape.constructor.name !== 'Compound') return { s: shape, owned: false };
  const solids = shape.solids;
  if (solids.length === 1 && solids[0]) {
    return { s: solids[0], owned: true };
  }
  for (const x of solids) x.delete();
  return { s: shape, owned: false };
}

function cutSolidsSequential(
  targetShape: Shape3D,
  featureId: string,
  cutters: readonly Shape3D[],
): Shape3D {
  let current: Shape3D | null = null;
  for (let idx = 0; idx < cutters.length; idx += 1) {
    const cutter = cutters[idx];
    if (!cutter) continue;
    const base: Shape3D = current ?? targetShape;
    const uBase = unwrapSingleSolid(base);
    const uCut = unwrapSingleSolid(cutter);
    try {
      const next: Shape3D = uBase.s.cut(uCut.s);
      if (current !== null) current.delete();
      current = next;
    } catch (err) {
      current?.delete();
      const msg = err instanceof Error ? err.message : String(err);
      throw new KernelError('rebuild-failed', `Threaded hole cut failed: ${msg}`, featureId);
    } finally {
      if (uBase.owned) uBase.s.delete();
      if (uCut.owned) uCut.s.delete();
      cutter.delete();
    }
  }
  if (!current) {
    throw new KernelError('invalid-input', 'Threaded hole produced no cutters.', featureId);
  }
  return current;
}

function buildInternalThreadStarts(
  feature: HoleFeature,
  ts: HoleThreadSpec,
  entryMm: Vec3Mm,
  inward: Vec3,
  xAxis: Vec3,
  depthMm: number,
): readonly Shape3D[] {
  const geom = threadSpecToGeom(ts);
  const embed = Math.min(0.1, Math.max(0.04, ts.minorDiaMm * 0.03));
  const tooth = computeThreadToothProfile(geom, 'internal', embed);
  const merNormal = normVec(crossVec(xAxis, inward));
  const contourPts: readonly Vec2Mm[] = tooth.profile.map((p) => ({ x: p.r, y: p.z }));
  const prof = makeMeridianProfile(`${feature.id}:prof`, entryMm, merNormal, xAxis, contourPts);
  const syn: SweepFeature = {
    id: `${feature.id}:helix`,
    name: feature.name,
    suppressed: false,
    kind: 'sweep',
    profileSketchId: '',
    pathSketchId: '',
    operation: 'new-body',
    helix: {
      pitchMm: ts.leadMm,
      heightMm: depthMm,
      radiusMm: tooth.helixRadiusMm,
      centerMm: entryMm,
      axis: inward,
      leftHand: ts.leftHand,
      starts: ts.starts,
      trimRangeMm: {
        minAxialMm: -0.05,
        maxAxialMm: depthMm + (feature.depth === 'through' ? 0.05 : 0),
        outerRadiusMm: tooth.trimOuterRadiusMm,
      },
    },
  };
  return buildHelixSweepStarts(syn, prof);
}

function buildEntryChamferCutter(
  feature: HoleFeature,
  ts: HoleThreadSpec,
  entryMm: Vec3Mm,
  inward: Vec3,
  xAxis: Vec3,
  depthMm: number,
): Shape3D | null {
  if (ts.entryMode === 'none') return null;
  if (ts.entryMode === 'chamfer' && !ts.firstTurnChamfer) return null;
  const rMinor = ts.minorDiaMm / 2;
  const rCs =
    ts.entryMode === 'countersink'
      ? (feature.countersinkDiameterMm ?? ts.majorDiaMm * 1.25) / 2
      : ts.majorDiaMm / 2 + Math.min(0.5, 0.35 * ts.pitchMm);
  if (!(rCs > rMinor + 0.05)) return null;
  const angleDeg = ts.entryMode === 'countersink' ? (feature.countersinkAngleDeg ?? 90) : 90;
  const tanHalf = Math.tan((angleDeg * Math.PI) / 360);
  const csDepth = Math.min((rCs - rMinor) / Math.max(1e-4, tanHalf), depthMm);
  const rBot = rCs - csDepth * tanHalf;
  const rTop = rCs + OVER_CUT_MM * tanHalf;
  return buildRevolvedRingCut({
    entryMm,
    inward,
    xAxis,
    seamAngleDeg: 67,
    ringPointsRZ: [
      { x: 0, y: -OVER_CUT_MM },
      { x: rTop, y: -OVER_CUT_MM },
      { x: Math.max(0.05, rBot), y: csDepth },
      { x: 0, y: csDepth },
    ],
  });
}

/** Builds all OCCT cutter solids for an internal `threaded` or external `external-thread` HoleFeature. */
export function buildThreadedHoleCutters(
  targetShape: Shape3D,
  feature: HoleFeature,
  target: KernelShapeSummary,
  facePlane: KernelFacePlane,
): Shape3D[] {
  const ts = feature.threadSpec;
  if (!ts) {
    throw new KernelError('invalid-input', 'Missing threadSpec on threaded hole.', feature.id);
  }
  if (feature.holeType === 'external-thread') {
    return buildExternalThreadCutters(targetShape, feature, ts, facePlane);
  }
  const cutters: Shape3D[] = [];
  const rPilot = ts.minorDiaMm * 0.5;
  for (const pt of feature.pointsMm) {
    const frame = holePointWorld(facePlane, pt);
    const depthMm = effectiveThroughBboxSpan(
      frame.entryMm,
      frame.inward,
      target.boundingBoxMm,
      feature,
    );
    const start = addVec(frame.entryMm, frame.normal, OVER_CUT_MM);
    cutters.push(
      ...buildInternalThreadStarts(feature, ts, frame.entryMm, frame.inward, frame.xAxis, depthMm),
    );
    cutters.push(
      makeCylinder(rPilot, depthMm + OVER_CUT_MM, asTuple(start), asTuple(frame.inward)),
    );
    const entryCut = buildEntryChamferCutter(
      feature,
      ts,
      frame.entryMm,
      frame.inward,
      frame.xAxis,
      depthMm,
    );
    if (entryCut) cutters.push(entryCut);
  }
  return cutters;
}

/** Replays an internal `threaded` or external `external-thread` HoleFeature in OCCT. */
export function runSolidThreadedHole(
  session: SolidSession,
  feature: HoleFeature,
  built: readonly KernelShapeSummary[],
  featureFaces: Parameters<typeof resolveHoleFaceAndTarget>[2],
  lineage: Parameters<typeof resolveHoleFaceAndTarget>[3],
): { readonly shape: KernelShapeSummary; readonly targetIndex: number } {
  validateHoleFeature(feature);
  const { facePlane, targetIndex, target } = resolveHoleFaceAndTarget(
    feature,
    built,
    featureFaces,
    lineage,
  );
  const targetShape = requireShape(session, target.handleId, 'as the threaded hole target');
  const volumeBefore = measureVolume(targetShape);
  const cutters = buildThreadedHoleCutters(targetShape, feature, target, facePlane);
  const threadedShape = cutSolidsSequential(targetShape, feature.id, cutters);
  const rawSummary = summarizeShape(session, threadedShape, target.featureId);
  const check = defaultVolumeSanityCheck({
    op: 'boolean',
    booleanOp: 'cut',
    featureId: feature.id,
    volumeBeforeMm3: volumeBefore,
    volumeAfterMm3: rawSummary.volumeMm3,
  });
  if (!check.ok) {
    session.shapes.delete(rawSummary.handleId);
    session.summaries.delete(rawSummary.handleId);
    threadedShape.delete();
    throw new KernelError(
      'volume-check-failed',
      'Threaded hole did not intersect the target body.',
      feature.id,
    );
  }
  const carriedFaces = carryRolesAfterMove(threadedShape, target.faces, { x: 0, y: 0, z: 0 });
  const summary: KernelShapeSummary = {
    ...rawSummary,
    faces: carriedFaces,
    edges: inspectShapeEdges(threadedShape, carriedFaces, target.featureId),
  };
  session.summaries.set(summary.handleId, summary);
  return { shape: summary, targetIndex };
}
