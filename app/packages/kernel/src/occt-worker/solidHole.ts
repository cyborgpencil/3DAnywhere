import {
  draw,
  makeCylinder,
  measureVolume,
  Plane,
  revolution,
  type Shape3D,
  type Sketch,
} from 'replicad';
import type { HoleFeature, NodeId, Vec3, Vec3Mm } from '@3da/core';
import { defaultVolumeSanityCheck, KernelError } from '../api/types';
import type { KernelShapeSummary, KernelTaggedFace } from '../protocol/types';
import {
  computeEffectiveHoleDepthMm,
  holePointWorld,
  resolveHoleFaceAndTarget,
  validateHoleFeature,
} from '../rebuild/holeHelpers';
import { carryRolesAfterMove, inspectShapeEdges } from './solidFaceTags';
import { buildThreadedHoleCutters, runSolidThreadedHole } from './solidHoleThread';
import { requireShape, summarizeShape, type SolidSession } from './solidSession';

const OVER_CUT_MM = 0.25;

function asTuple(v: Vec3): [number, number, number] {
  return [v.x, v.y, v.z];
}

function offsetPoint(p: Vec3Mm, dir: Vec3, dist: number): Vec3Mm {
  return { x: p.x + dir.x * dist, y: p.y + dir.y * dist, z: p.z + dir.z * dist };
}

function buildCountersinkCone(args: {
  readonly entryMm: Vec3Mm;
  readonly inward: Vec3;
  readonly xAxis: Vec3;
  readonly yAxis: Vec3;
  readonly rBore: number;
  readonly rCs: number;
  readonly csAngleDeg: number;
  readonly effectiveDepthMm: number;
  readonly straightOverlap?: boolean | undefined;
}): Shape3D {
  const halfRad = (args.csAngleDeg * Math.PI) / 360;
  const tanHalf = Math.tan(halfRad);
  const csDepthFull = (args.rCs - args.rBore) / tanHalf;
  const csDepth = Math.min(csDepthFull, args.effectiveDepthMm);
  const rBottom = csDepth < csDepthFull ? args.rCs - csDepth * tanHalf : args.rBore;
  const dTop = -OVER_CUT_MM;
  const rTop = args.straightOverlap ? args.rCs : args.rCs + OVER_CUT_MM * tanHalf;

  // (xAxis, yAxis, normal) is right-handed so yAxis x xAxis = -normal = inward.
  const meridianPlane = new Plane(asTuple(args.entryMm), asTuple(args.xAxis), asTuple(args.yAxis));
  const path = draw([0, dTop]).lineTo([rTop, dTop]);
  const sketched = (args.straightOverlap ? path.lineTo([args.rCs, 0]) : path)
    .lineTo([rBottom, csDepth])
    .lineTo([0, csDepth])
    .close()
    .sketchOnPlane(meridianPlane) as Sketch;
  const face = sketched.face();
  try {
    return revolution(face, asTuple(args.entryMm), asTuple(args.inward), 360);
  } finally {
    face.delete();
    sketched.delete();
    meridianPlane.delete();
  }
}

function buildPointCutters(
  feature: HoleFeature,
  entryMm: Vec3Mm,
  normal: Vec3,
  inward: Vec3,
  xAxis: Vec3,
  yAxis: Vec3,
  effectiveDepthMm: number,
): Shape3D[] {
  const rBore = feature.diameterMm / 2;
  const start = offsetPoint(entryMm, normal, OVER_CUT_MM);
  const bore = makeCylinder(rBore, effectiveDepthMm + OVER_CUT_MM, asTuple(start), asTuple(inward));
  if (feature.holeType === 'simple') {
    return [bore];
  }
  if (feature.holeType === 'counterbore') {
    const rCb = (feature.counterboreDiameterMm ?? feature.diameterMm) / 2;
    const cbDepth = Math.min(feature.counterboreDepthMm ?? 0, effectiveDepthMm);
    const cb = makeCylinder(rCb, cbDepth + OVER_CUT_MM, asTuple(start), asTuple(inward));
    return [bore, cb];
  }
  if (feature.holeType === 'counterdrill') {
    const rCb = (feature.counterboreDiameterMm ?? feature.diameterMm) / 2;
    const cbDepth = Math.min(feature.counterboreDepthMm ?? 0, effectiveDepthMm);
    const cb = makeCylinder(rCb, cbDepth + OVER_CUT_MM, asTuple(start), asTuple(inward));
    const remDepth = Math.max(0.1, effectiveDepthMm - cbDepth);
    const cone = buildCountersinkCone({
      entryMm: offsetPoint(entryMm, inward, cbDepth),
      inward,
      xAxis,
      yAxis,
      rBore,
      rCs: rCb,
      csAngleDeg: feature.countersinkAngleDeg ?? 90,
      effectiveDepthMm: remDepth,
      straightOverlap: true,
    });
    return [bore, cb, cone];
  }
  const cone = buildCountersinkCone({
    entryMm,
    inward,
    xAxis,
    yAxis,
    rBore,
    rCs: (feature.countersinkDiameterMm ?? feature.diameterMm) / 2,
    csAngleDeg: feature.countersinkAngleDeg ?? 90,
    effectiveDepthMm,
  });
  return [bore, cone];
}

function cutAllPoints(
  targetShape: Shape3D,
  feature: HoleFeature,
  cutters: readonly Shape3D[],
): Shape3D {
  let current: Shape3D | null = null;
  for (const cutter of cutters) {
    try {
      const base: Shape3D = current ?? targetShape;
      const next: Shape3D = base.cut(cutter);
      if (current !== null) {
        current.delete();
      }
      current = next;
    } catch (err) {
      current?.delete();
      const msg = err instanceof Error ? err.message : String(err);
      throw new KernelError('rebuild-failed', `Hole cut failed: ${msg}`, feature.id);
    } finally {
      cutter.delete();
    }
  }
  if (current === null) {
    throw new KernelError('invalid-input', 'Hole produced no cutters.', feature.id);
  }
  return current;
}

/** Builds all OCCT cutter solids for a HoleFeature against `target` without applying the boolean cut. */
export function buildHoleCutterSolids(
  feature: HoleFeature,
  target: KernelShapeSummary,
  facePlane: Parameters<typeof holePointWorld>[0],
  targetShape?: Shape3D,
): Shape3D[] {
  if ((feature.holeType === 'threaded' || feature.holeType === 'external-thread') && targetShape) {
    return buildThreadedHoleCutters(targetShape, feature, target, facePlane);
  }
  const effectiveDepthMm = computeEffectiveHoleDepthMm(feature, target.boundingBoxMm);
  const cutters: Shape3D[] = [];
  for (const pt of feature.pointsMm) {
    const frame = holePointWorld(facePlane, pt);
    cutters.push(
      ...buildPointCutters(
        feature,
        frame.entryMm,
        frame.normal,
        frame.inward,
        frame.xAxis,
        frame.yAxis,
        effectiveDepthMm,
      ),
    );
  }
  return cutters;
}

/**
 * Replays a Hole feature in OCCT: builds cylinder (+ counterbore cylinder or countersink cone)
 * cutters along the resolved face normal at every 2D point and cuts them all in one feature.
 */
export function applySolidHole(
  session: SolidSession,
  feature: HoleFeature,
  built: readonly KernelShapeSummary[],
  featureFaces: ReadonlyMap<NodeId, readonly KernelTaggedFace[]>,
  lineage: ReadonlyMap<NodeId, ReadonlySet<NodeId>>,
): { readonly shape: KernelShapeSummary; readonly targetIndex: number } {
  if (feature.holeType === 'threaded' || feature.holeType === 'external-thread') {
    return runSolidThreadedHole(session, feature, built, featureFaces, lineage);
  }
  validateHoleFeature(feature);
  const { facePlane, targetIndex, target } = resolveHoleFaceAndTarget(
    feature,
    built,
    featureFaces,
    lineage,
  );
  const targetShape = requireShape(session, target.handleId, 'as the hole target');
  const volumeBefore = measureVolume(targetShape);
  const cutters = buildHoleCutterSolids(feature, target, facePlane);

  const holedShape = cutAllPoints(targetShape, feature, cutters);
  const rawSummary = summarizeShape(session, holedShape, target.featureId);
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
    holedShape.delete();
    throw new KernelError(
      'volume-check-failed',
      'Hole did not intersect the target body.',
      feature.id,
    );
  }

  const carriedFaces = carryRolesAfterMove(holedShape, target.faces, { x: 0, y: 0, z: 0 });
  const summary: KernelShapeSummary = {
    ...rawSummary,
    faces: carriedFaces,
    edges: inspectShapeEdges(holedShape, carriedFaces, target.featureId),
  };
  session.summaries.set(summary.handleId, summary);
  return { shape: summary, targetIndex };
}
