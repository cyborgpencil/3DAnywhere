import { measureVolume } from 'replicad';
import type { GeometryFeature, MoveFeature, NodeId } from '@3da/core';
import { defaultVolumeSanityCheck, KernelError } from '../api/types';
import type {
  FeatureRebuildReport,
  KernelHandleId,
  KernelProfile2D,
  KernelShapeSummary,
  KernelTaggedFace,
  RebuildRequest,
  RebuildResult,
} from '../protocol/types';
import {
  filterActiveFeatures,
  hashFeatureInput,
  isSolidMove,
  movedShapeIndexes,
} from '../rebuild/helpers';
import { applySolidBoolean } from './solidBoolean';
import { tryReplaySchema7Solid } from './solidPartOps';
import { applySolidLinearPattern } from './solidPattern';
import { extractTaggedFaces } from '../rebuild/faceTagging';
import { recordFeatureLineage, shiftFeatureFacesForMove } from '../rebuild/holeHelpers';
import { carryRolesAfterMove, inspectShapeEdges, tagExtrudeOrCutFaces } from './solidFaceTags';
import { createExtrudedSolid, isSurfaceProfile } from './solidGeometry';
import {
  applyExtrudeCombine,
  rebuildHoleFeature,
  replaySolidFillet,
  replaySolidSplit,
  transformMovedShape,
} from './solidRebuildFeatures';
import { buildRevolveFeatureSolid } from './solidRevolve';
import { requireShape, summarizeShape, type SolidSession } from './solidSession';

function getRequiredProfile(
  profiles: RebuildRequest['profiles'],
  feature: GeometryFeature,
): KernelProfile2D {
  const key = feature.profileId ?? feature.sketchId;
  const profile = profiles[key] ?? profiles[feature.sketchId];
  if (profile === undefined) {
    throw new KernelError(
      'not-found',
      `Profile "${key}" not found for feature "${feature.id}".`,
      feature.id,
    );
  }
  return profile;
}

function resolveTargetBody(
  targetBodyIds: readonly string[],
  featureId: string,
  opLabel: string,
  built: readonly KernelShapeSummary[],
  summaries: ReadonlyMap<KernelHandleId, KernelShapeSummary>,
): KernelShapeSummary {
  for (const targetId of targetBodyIds) {
    const inBuilt = built.find((s) => s.handleId === targetId || s.featureId === targetId);
    if (inBuilt !== undefined) {
      return inBuilt;
    }
    const live = summaries.get(targetId);
    if (live !== undefined) {
      return live;
    }
  }
  const latest = built[built.length - 1];
  if (latest === undefined) {
    throw new KernelError(
      'not-found',
      `${opLabel} feature "${featureId}" has no target body.`,
      featureId,
    );
  }
  return latest;
}

function usesExistingBodyTarget(feature: GeometryFeature): readonly string[] | null {
  if (feature.kind === 'cut') return feature.targetBodyIds;
  if (
    feature.kind === 'extrude' &&
    (feature.operation === 'join' || feature.operation === 'intersect')
  ) {
    return feature.targetBodyIds ?? [];
  }
  if (feature.kind === 'revolve' && feature.operation !== 'new-body') {
    return feature.targetBodyIds ?? [];
  }
  return null;
}

function replaceOrAppend(
  built: KernelShapeSummary[],
  feature: GeometryFeature,
  next: KernelShapeSummary,
): void {
  const targetBodyIds = usesExistingBodyTarget(feature);
  if (targetBodyIds === null) {
    built.push(next);
    return;
  }
  const target = built.findIndex(
    (s) =>
      targetBodyIds.includes(s.handleId) ||
      (s.featureId !== null && targetBodyIds.includes(s.featureId)),
  );
  if (target >= 0) {
    built[target] = next;
    return;
  }
  if (built.length > 0) {
    built[built.length - 1] = next;
    return;
  }
  built.push(next);
}

function dropFailed(session: SolidSession, handleId: KernelHandleId): void {
  const shape = session.shapes.get(handleId);
  session.shapes.delete(handleId);
  session.summaries.delete(handleId);
  shape?.delete();
}

function applyExtrudeCut(
  session: SolidSession,
  feature: Extract<GeometryFeature, { kind: 'cut' }>,
  profile: KernelProfile2D,
  extruded: ReturnType<typeof createExtrudedSolid>,
  built: readonly KernelShapeSummary[],
): KernelShapeSummary {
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

function buildFeatureSolid(
  session: SolidSession,
  feature: GeometryFeature,
  profile: KernelProfile2D,
  built: readonly KernelShapeSummary[],
): KernelShapeSummary {
  if (feature.kind === 'revolve') {
    return buildRevolveFeatureSolid(
      session,
      feature,
      profile,
      built,
      resolveTargetBody,
      dropFailed,
    );
  }
  if (feature.kind === 'cut' && isSurfaceProfile(profile)) {
    throw new KernelError(
      'invalid-input',
      'A surface cannot cut. Enter a thickness to make a solid.',
      feature.id,
    );
  }
  const extruded = createExtrudedSolid({
    profile,
    distanceMm: feature.distanceMm,
    direction: feature.direction,
    featureId: feature.id,
  });
  if (feature.kind === 'extrude') {
    if (
      (feature.operation === 'join' || feature.operation === 'intersect') &&
      !isSurfaceProfile(profile)
    ) {
      const target = resolveTargetBody(
        feature.targetBodyIds ?? [],
        feature.id,
        feature.operation === 'intersect' ? 'Intersect' : 'Join',
        built,
        session.summaries,
      );
      return applyExtrudeCombine({ session, feature, profile, extruded, target, dropFailed });
    }
    const rawSummary = summarizeShape(session, extruded, feature.id);
    if (isSurfaceProfile(profile)) {
      // A surface (open sketch at 0 mm) encloses no volume; OCCT's measure on a shell is meaningless.
      return { ...rawSummary, volumeMm3: 0 };
    }
    const check = defaultVolumeSanityCheck({
      op: 'extrude',
      featureId: feature.id,
      volumeBeforeMm3: 0,
      volumeAfterMm3: rawSummary.volumeMm3,
    });
    if (!check.ok) {
      dropFailed(session, rawSummary.handleId);
      throw new KernelError('volume-check-failed', check.reason, feature.id);
    }
    const faces = tagExtrudeOrCutFaces(extruded, feature, profile);
    const edges = inspectShapeEdges(extruded, faces, feature.id);
    const summary: KernelShapeSummary = {
      ...rawSummary,
      faces,
      edges,
    };
    session.summaries.set(summary.handleId, summary);
    return summary;
  }
  return applyExtrudeCut(session, feature, profile, extruded, built);
}

export type RebuildProgress = (fraction: number) => void;

function skippedReport(featureId: string): FeatureRebuildReport {
  return {
    featureId,
    status: 'ok',
    skipped: true,
    cached: false,
    handleId: null,
    volumeMm3: null,
  };
}

/**
 * Replays a solid Move: every target in `built` is swapped for a translated copy that keeps the
 * feature id (so later cuts and moves still find it). Results are cached per upstream shape.
 */
function applySolidMove(
  session: SolidSession,
  feature: MoveFeature,
  built: KernelShapeSummary[],
  moveKey: string,
  featureFaces: Map<NodeId, readonly KernelTaggedFace[]>,
  lineage: ReadonlyMap<NodeId, ReadonlySet<NodeId>>,
): number {
  const indexes = movedShapeIndexes(feature, built);
  for (const index of indexes) {
    const source = built[index];
    if (source === undefined) continue;
    if (source.featureId !== null) {
      shiftFeatureFacesForMove(featureFaces, lineage, source.featureId, feature.deltaMm);
    }
    const key = `${moveKey}>${source.handleId}`;
    const cached = session.rebuildCache.get(key);
    if (cached !== undefined) {
      built[index] = cached.summary;
      continue;
    }
    const shape = requireShape(session, source.handleId, 'to move');
    const { moved, pivotMm } = transformMovedShape(
      shape,
      source.boundingBoxMm,
      feature.deltaMm,
      feature.rotationDeg,
      feature.scale,
      feature.id,
    );
    const rawSummary = summarizeShape(session, moved, source.featureId);
    const movedFaces = carryRolesAfterMove(
      moved,
      source.faces,
      feature.deltaMm,
      feature.rotationDeg || feature.scale
        ? { pivotMm, deg: feature.rotationDeg, scale: feature.scale }
        : undefined,
    );
    const movedEdges = inspectShapeEdges(moved, movedFaces, source.featureId);
    const summary: KernelShapeSummary = {
      ...rawSummary,
      faces: movedFaces,
      edges: movedEdges,
      // A surface keeps the 0 volume the extrude reported (OCCT's measure on a shell is not volume).
      ...(source.volumeMm3 === 0 ? { volumeMm3: 0 } : {}),
    };
    session.summaries.set(summary.handleId, summary);
    session.rebuildCache.set(key, { handleId: summary.handleId, summary });
    built[index] = summary;
  }
  return indexes.length;
}

function rebuildGeometryFeature(
  session: SolidSession,
  feature: GeometryFeature,
  profiles: RebuildRequest['profiles'],
  built: KernelShapeSummary[],
  featureFaces: Map<NodeId, readonly KernelTaggedFace[]>,
  lineage: Map<NodeId, Set<NodeId>>,
  prevHash: string,
): { readonly cacheKey: string; readonly report: FeatureRebuildReport } {
  const profile = getRequiredProfile(profiles, feature);
  const cacheKey = `${feature.id}:${hashFeatureInput(feature, profile, prevHash)}`;
  const cached = session.rebuildCache.get(cacheKey);
  const shape = cached?.summary ?? buildFeatureSolid(session, feature, profile, built);
  if (cached === undefined) {
    session.rebuildCache.set(cacheKey, { handleId: shape.handleId, summary: shape });
  }
  replaceOrAppend(built, feature, shape);
  const taggedFaces = extractTaggedFaces(shape.faces);
  if (taggedFaces) {
    featureFaces.set(feature.id, taggedFaces);
  }
  recordFeatureLineage(lineage, feature.id, usesExistingBodyTarget(feature) ?? []);
  return {
    cacheKey,
    report: {
      featureId: feature.id,
      status: 'ok',
      skipped: false,
      cached: cached !== undefined,
      handleId: shape.handleId,
      volumeMm3: shape.volumeMm3,
      ...(taggedFaces && taggedFaces.length > 0 ? { taggedFaces } : {}),
    },
  };
}

function executeFeatureStep(
  session: SolidSession,
  feature: Exclude<RebuildRequest['features'][number], { readonly kind: 'move' }>,
  request: RebuildRequest,
  built: KernelShapeSummary[],
  featureFaces: Map<NodeId, readonly KernelTaggedFace[]>,
  lineage: Map<NodeId, Set<NodeId>>,
  prevHash: string,
): { readonly nextHash: string; readonly report: FeatureRebuildReport } {
  const { profiles } = request;
  if (feature.kind === 'boolean') {
    const outcome = applySolidBoolean(session, feature, built, prevHash);
    return { nextHash: outcome.nextHash, report: outcome.report };
  }
  if (feature.kind === 'split') {
    const step = replaySolidSplit(session, feature, built, prevHash, featureFaces, profiles);
    return { nextHash: step.cacheKey, report: step.report };
  }
  if (feature.kind === 'hole') {
    const step = rebuildHoleFeature(session, feature, built, featureFaces, lineage, prevHash);
    return { nextHash: step.cacheKey, report: step.report };
  }
  if (feature.kind === 'fillet') {
    const step = replaySolidFillet(session, feature, built, prevHash);
    return { nextHash: step.cacheKey, report: step.report };
  }
  if (feature.kind === 'linear-pattern') {
    const step = applySolidLinearPattern(session, feature, built, prevHash);
    return { nextHash: step.cacheKey, report: step.report };
  }
  if (feature.kind !== 'extrude' && feature.kind !== 'cut' && feature.kind !== 'revolve') {
    const s7 = tryReplaySchema7Solid({
      session,
      feature,
      request,
      built,
      featureFaces,
      lineage,
      prevHash,
    });
    if (s7) return s7;
    throw new KernelError('invalid-input', `Unsupported feature kind: ${feature.kind}`, feature.id);
  }
  const step = rebuildGeometryFeature(
    session,
    feature,
    profiles,
    built,
    featureFaces,
    lineage,
    prevHash,
  );
  return { nextHash: step.cacheKey, report: step.report };
}

function executeRebuild(
  session: SolidSession,
  request: RebuildRequest,
  onProgress?: RebuildProgress,
): { readonly built: KernelShapeSummary[]; readonly reports: FeatureRebuildReport[] } {
  const { active, skippedAfterRollback } = filterActiveFeatures(request.features, request.rollback);
  const built: KernelShapeSummary[] = [];
  const reports: FeatureRebuildReport[] = [];
  const featureFaces = new Map<NodeId, readonly KernelTaggedFace[]>();
  const lineage = new Map<NodeId, Set<NodeId>>();
  let prevHash = 'root';
  for (let i = 0; i < active.length; i += 1) {
    const feature = active[i];
    if (feature === undefined) {
      continue;
    }
    if (feature.suppressed) {
      reports.push(skippedReport(feature.id));
      continue;
    }
    if (feature.kind === 'move') {
      const moveKey = `${feature.id}:${hashFeatureInput(feature, undefined, prevHash)}`;
      prevHash = moveKey;
      const moved = isSolidMove(feature)
        ? applySolidMove(session, feature, built, moveKey, featureFaces, lineage)
        : 0;
      reports.push(
        moved === 0 ? skippedReport(feature.id) : { ...skippedReport(feature.id), skipped: false },
      );
      continue;
    }
    const outcome = executeFeatureStep(
      session,
      feature,
      request,
      built,
      featureFaces,
      lineage,
      prevHash,
    );
    prevHash = outcome.nextHash;
    reports.push(outcome.report);
    onProgress?.((i + 1) / Math.max(1, active.length));
  }
  for (const skipped of skippedAfterRollback) {
    reports.push(skippedReport(skipped.id));
  }
  return { built, reports };
}

function rollbackResult(session: SolidSession, error: KernelError): RebuildResult {
  const lastGood = session.lastGoodRebuild.get();
  const failedReport: FeatureRebuildReport | null =
    error.featureId !== undefined
      ? {
          featureId: error.featureId,
          status: 'failed',
          skipped: false,
          cached: false,
          handleId: null,
          volumeMm3: null,
          message: error.message,
        }
      : null;
  if (lastGood === null) {
    return {
      status: 'rolled-back',
      shapes: [],
      featureReports: failedReport ? [failedReport] : [],
      rolledBackToLastGood: false,
      error: error.toPayload(),
    };
  }
  const featureReports = failedReport
    ? [
        ...lastGood.featureReports.filter((r) => r.featureId !== failedReport.featureId),
        failedReport,
      ]
    : lastGood.featureReports;
  return {
    ...lastGood,
    status: 'rolled-back',
    featureReports,
    rolledBackToLastGood: true,
    error: error.toPayload(),
  };
}

export type RunRebuildOptions = {
  readonly recordLastGood?: boolean | undefined;
};

export function runRebuild(
  session: SolidSession,
  request: RebuildRequest,
  onProgress?: RebuildProgress,
  options?: RunRebuildOptions,
): RebuildResult {
  const recordLastGood = options?.recordLastGood !== false;
  try {
    const { built, reports } = executeRebuild(session, request, onProgress);
    const result: RebuildResult = {
      status: 'ok',
      shapes: built,
      featureReports: reports,
      rolledBackToLastGood: false,
    };
    if (recordLastGood) {
      session.lastGoodRebuild.commit(result);
      session.lastGoodHandles = built.map((s) => s.handleId);
    }
    return result;
  } catch (error) {
    if (error instanceof KernelError) {
      return rollbackResult(session, error);
    }
    const message = error instanceof Error ? error.message : String(error);
    return rollbackResult(session, new KernelError('kernel-error', message));
  }
}
