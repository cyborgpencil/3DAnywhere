import {
  isIdentityScale,
  isUniformScale,
  type CutFeature,
  type ExtrudeFeature,
  type FilletFeature,
  type HoleFeature,
  type NodeId,
  type Vec3,
  type Vec3Mm,
} from '@3da/core';
import { measureVolume, type Shape3D } from 'replicad';
import { defaultVolumeSanityCheck, KernelError } from '../api/types';
import type {
  FeatureRebuildReport,
  KernelHandleId,
  KernelProfile2D,
  KernelShapeSummary,
  KernelTaggedFace,
  RebuildRequest,
} from '../protocol/types';
import { extractTaggedFaces } from '../rebuild/faceTagging';
import { hashFeatureInput } from '../rebuild/helpers';
import { resolveHoleFaceAndTarget } from '../rebuild/holeHelpers';
import { inspectShapeEdges, tagExtrudeOrCutFaces } from './solidFaceTags';
import { applyFilletFeature } from './solidFillet';
import { applySolidHole } from './solidHole';
import { requireShape, summarizeShape, type SolidSession } from './solidSession';
import { applySolidSplit } from './solidSplit';

export function replaySolidSplit(
  session: SolidSession,
  feature: Extract<RebuildRequest['features'][number], { readonly kind: 'split' }>,
  built: KernelShapeSummary[],
  prevHash: string,
  featureFaces?: Map<NodeId, readonly KernelTaggedFace[]>,
  profiles?: RebuildRequest['profiles'],
  lineage?: Map<NodeId, Set<NodeId>>,
): { readonly cacheKey: string; readonly report: FeatureRebuildReport } {
  const splitProfile =
    feature.tool.kind === 'sketch' ? profiles?.[feature.tool.sketchId] : undefined;
  const splitKey = `${feature.id}:${hashFeatureInput(feature, splitProfile, prevHash)}`;
  const { outputs, cached } = applySolidSplit(
    session,
    feature,
    built,
    splitKey,
    featureFaces,
    profiles,
    lineage,
  );
  const firstTagged = outputs[0]?.faces ? extractTaggedFaces(outputs[0].faces) : undefined;
  return {
    cacheKey: splitKey,
    report: {
      featureId: feature.id,
      status: 'ok',
      skipped: false,
      cached,
      handleId: outputs[0]?.handleId ?? null,
      volumeMm3: outputs.reduce((sum, s) => sum + s.volumeMm3, 0),
      ...(firstTagged && firstTagged.length > 0 ? { taggedFaces: firstTagged } : {}),
    },
  };
}

export function replaySolidFillet(
  session: SolidSession,
  feature: FilletFeature,
  built: KernelShapeSummary[],
  prevHash: string,
  featureEdgeAnchors?: Map<NodeId, readonly Vec3Mm[]>,
): { readonly cacheKey: string; readonly report: FeatureRebuildReport } {
  const filletKey = `${feature.id}:${hashFeatureInput(feature, undefined, prevHash)}`;
  const modified = applyFilletFeature(session, feature, built, filletKey, featureEdgeAnchors);
  return {
    cacheKey: filletKey,
    report: {
      featureId: feature.id,
      status: 'ok',
      skipped: false,
      cached: false,
      handleId: modified.handleId,
      volumeMm3: modified.volumeMm3,
    },
  };
}

export function rebuildHoleFeature(
  session: SolidSession,
  feature: HoleFeature,
  built: KernelShapeSummary[],
  featureFaces: Map<NodeId, readonly KernelTaggedFace[]>,
  lineage: Map<NodeId, Set<NodeId>>,
  prevHash: string,
): { readonly report: FeatureRebuildReport; readonly cacheKey: string } {
  const cacheKey = `${feature.id}:${hashFeatureInput(feature, undefined, prevHash)}`;
  const cached = session.rebuildCache.get(cacheKey);
  if (cached !== undefined) {
    const { targetIndex } = resolveHoleFaceAndTarget(feature, built, featureFaces, lineage);
    built[targetIndex] = cached.summary;
    return {
      cacheKey,
      report: {
        featureId: feature.id,
        status: 'ok',
        skipped: false,
        cached: true,
        handleId: cached.summary.handleId,
        volumeMm3: cached.summary.volumeMm3,
      },
    };
  }
  const applied = applySolidHole(session, feature, built, featureFaces, lineage);
  session.rebuildCache.set(cacheKey, {
    handleId: applied.shape.handleId,
    summary: applied.shape,
  });
  built[applied.targetIndex] = applied.shape;
  return {
    cacheKey,
    report: {
      featureId: feature.id,
      status: 'ok',
      skipped: false,
      cached: false,
      handleId: applied.shape.handleId,
      volumeMm3: applied.shape.volumeMm3,
    },
  };
}

/** Cuts an Extrude Cut tool solid out of its resolved target body and preserves carried face roles. */
export function applyExtrudeCut(args: {
  readonly session: SolidSession;
  readonly feature: CutFeature;
  readonly profile: KernelProfile2D;
  readonly extruded: Shape3D;
  readonly built: readonly KernelShapeSummary[];
  readonly resolveTargetBody: (
    targetBodyIds: readonly string[],
    featureId: string,
    opLabel: string,
    built: readonly KernelShapeSummary[],
    summaries: ReadonlyMap<KernelHandleId, KernelShapeSummary>,
  ) => KernelShapeSummary;
  readonly dropFailed: (session: SolidSession, handleId: KernelHandleId) => void;
}): KernelShapeSummary {
  const { session, feature, profile, extruded, built, resolveTargetBody, dropFailed } = args;
  const target = resolveTargetBody(
    feature.targetBodyIds,
    feature.id,
    'Cut',
    built,
    session.summaries,
  );
  const targetShape = requireShape(session, target.handleId, 'as the cut target');
  const volumeBefore = measureVolume(targetShape);
  const cutShape = targetShape.cut(extruded);
  extruded.delete();
  const rawSummary = summarizeShape(session, cutShape, feature.id);
  const check = defaultVolumeSanityCheck({
    op: 'boolean',
    booleanOp: 'cut',
    featureId: feature.id,
    volumeBeforeMm3: volumeBefore,
    volumeAfterMm3: rawSummary.volumeMm3,
  });
  if (!check.ok) {
    dropFailed(session, rawSummary.handleId);
    throw new KernelError('volume-check-failed', check.reason, feature.id);
  }
  const cutFaces = tagExtrudeOrCutFaces(cutShape, feature, profile, target.faces);
  const cutEdges = inspectShapeEdges(cutShape, cutFaces, feature.id);
  const summary: KernelShapeSummary = {
    ...rawSummary,
    faces: cutFaces,
    edges: cutEdges,
  };
  session.summaries.set(summary.handleId, summary);
  return summary;
}

/** Joins or intersects an Extrude solid into its resolved target body (Schema 5). */
export function applyExtrudeCombine(args: {
  readonly session: SolidSession;
  readonly feature: ExtrudeFeature;
  readonly profile: KernelProfile2D;
  readonly extruded: Shape3D;
  readonly target: KernelShapeSummary;
  readonly dropFailed: (session: SolidSession, handleId: KernelHandleId) => void;
}): KernelShapeSummary {
  const { session, feature, profile, extruded, target, dropFailed } = args;
  const targetShape = requireShape(session, target.handleId, 'as the extrude target');
  const volumeBefore = measureVolume(targetShape);
  const op = feature.operation === 'intersect' ? 'intersect' : 'join';
  let combined: Shape3D;
  try {
    combined = op === 'intersect' ? targetShape.intersect(extruded) : targetShape.fuse(extruded);
  } catch (error) {
    extruded.delete();
    if (op === 'intersect') {
      throw new KernelError(
        'volume-check-failed',
        'Intersection is empty — the sketch profile does not overlap the target body.',
        feature.id,
      );
    }
    throw new KernelError(
      'kernel-error',
      error instanceof Error ? error.message : 'Extrude boolean failed.',
      feature.id,
    );
  }
  extruded.delete();
  let rawSummary: KernelShapeSummary;
  try {
    rawSummary = summarizeShape(session, combined, target.featureId);
  } catch (error) {
    combined.delete();
    throw new KernelError(
      'volume-check-failed',
      op === 'intersect'
        ? 'Intersection is empty — the sketch profile does not overlap the target body.'
        : error instanceof Error
          ? error.message
          : 'Extrude boolean failed.',
      feature.id,
    );
  }
  const check = defaultVolumeSanityCheck({
    op: 'boolean',
    booleanOp: op === 'intersect' ? 'intersect' : 'union',
    featureId: feature.id,
    volumeBeforeMm3: volumeBefore,
    volumeAfterMm3: rawSummary.volumeMm3,
  });
  if (!check.ok) {
    dropFailed(session, rawSummary.handleId);
    throw new KernelError(
      'volume-check-failed',
      op === 'intersect'
        ? 'Intersection is empty — the sketch profile does not overlap the target body.'
        : check.reason,
      feature.id,
    );
  }
  const faces = tagExtrudeOrCutFaces(combined, feature, profile, target.faces);
  const summary: KernelShapeSummary = {
    ...rawSummary,
    faces,
    edges: inspectShapeEdges(combined, faces, target.featureId),
  };
  session.summaries.set(summary.handleId, summary);
  return summary;
}

/** Clones `shape`, applies optional uniform scale + XYZ Euler rotation around `customPivotMm` or `box` center, then translates. */
export function transformMovedShape(
  shape: Shape3D,
  box: { readonly min: Vec3Mm; readonly max: Vec3Mm },
  deltaMm: Vec3Mm,
  rotationDeg?: Vec3,
  scaleFactor?: Vec3,
  featureId?: NodeId,
  customPivotMm?: Vec3Mm,
): { readonly moved: Shape3D; readonly pivotMm: Vec3Mm } {
  const pivotMm: Vec3Mm = customPivotMm
    ? { ...customPivotMm }
    : {
        x: (box.min.x + box.max.x) / 2,
        y: (box.min.y + box.max.y) / 2,
        z: (box.min.z + box.max.z) / 2,
      };
  let moved = shape.clone();
  const c: [number, number, number] = [pivotMm.x, pivotMm.y, pivotMm.z];
  if (scaleFactor && !isIdentityScale(scaleFactor)) {
    if (!isUniformScale(scaleFactor)) {
      moved.delete();
      throw new KernelError(
        'invalid-input',
        'Non-uniform scaling on CAD solids requires Uniform Scale ON.',
        featureId,
      );
    }
    moved = moved.scale(scaleFactor.x, c);
  }
  if (rotationDeg) {
    if (Math.abs(rotationDeg.x) > 1e-9) moved = moved.rotate(rotationDeg.x, c, [1, 0, 0]);
    if (Math.abs(rotationDeg.y) > 1e-9) moved = moved.rotate(rotationDeg.y, c, [0, 1, 0]);
    if (Math.abs(rotationDeg.z) > 1e-9) moved = moved.rotate(rotationDeg.z, c, [0, 0, 1]);
  }
  moved = moved.translate(deltaMm.x, deltaMm.y, deltaMm.z);
  return { moved, pivotMm };
}
