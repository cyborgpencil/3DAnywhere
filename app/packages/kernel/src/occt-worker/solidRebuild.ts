import { measureVolume } from 'replicad';
import type { CutFeature, ExtrudeFeature, Feature, MoveFeature } from '@3da/core';
import { defaultVolumeSanityCheck, KernelError } from '../api/types';
import type {
  FeatureRebuildReport,
  KernelHandleId,
  KernelProfile2D,
  KernelShapeSummary,
  RebuildRequest,
  RebuildResult,
} from '../protocol/types';
import { filterActiveFeatures, hashFeatureInput } from '../rebuild/helpers';
import { createExtrudedSolid, isSurfaceProfile } from './solidGeometry';
import { requireShape, summarizeShape, type SolidSession } from './solidSession';

function getRequiredProfile(
  profiles: RebuildRequest['profiles'],
  feature: ExtrudeFeature | CutFeature,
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

function resolveCutTarget(
  feature: CutFeature,
  built: readonly KernelShapeSummary[],
  summaries: ReadonlyMap<KernelHandleId, KernelShapeSummary>,
): KernelShapeSummary {
  for (const targetId of feature.targetBodyIds) {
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
      `Cut feature "${feature.id}" has no target body.`,
      feature.id,
    );
  }
  return latest;
}

function replaceOrAppend(
  built: KernelShapeSummary[],
  feature: Feature,
  next: KernelShapeSummary,
): void {
  if (feature.kind !== 'cut') {
    built.push(next);
    return;
  }
  const cut = feature;
  const target = built.findIndex(
    (s) =>
      cut.targetBodyIds.includes(s.handleId) ||
      (s.featureId !== null && cut.targetBodyIds.includes(s.featureId)),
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

function buildFeatureSolid(
  session: SolidSession,
  feature: ExtrudeFeature | CutFeature,
  profile: KernelProfile2D,
  built: readonly KernelShapeSummary[],
): KernelShapeSummary {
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
    const summary = summarizeShape(session, extruded, feature.id);
    if (isSurfaceProfile(profile)) {
      // A surface (open sketch at 0 mm) encloses no volume; OCCT's measure on a shell is meaningless.
      return { ...summary, volumeMm3: 0 };
    }
    const check = defaultVolumeSanityCheck({
      op: 'extrude',
      featureId: feature.id,
      volumeBeforeMm3: 0,
      volumeAfterMm3: summary.volumeMm3,
    });
    if (!check.ok) {
      dropFailed(session, summary.handleId);
      throw new KernelError('volume-check-failed', check.reason, feature.id);
    }
    return summary;
  }
  const target = resolveCutTarget(feature, built, session.summaries);
  const targetShape = requireShape(session, target.handleId, 'as the cut target');
  const volumeBefore = measureVolume(targetShape);
  const cutShape = targetShape.cut(extruded);
  extruded.delete();
  const summary = summarizeShape(session, cutShape, feature.id);
  const check = defaultVolumeSanityCheck({
    op: 'boolean',
    booleanOp: 'cut',
    featureId: feature.id,
    volumeBeforeMm3: volumeBefore,
    volumeAfterMm3: summary.volumeMm3,
  });
  if (!check.ok) {
    dropFailed(session, summary.handleId);
    throw new KernelError('volume-check-failed', check.reason, feature.id);
  }
  return summary;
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

function findMoveTargetIndices(
  feature: MoveFeature,
  built: readonly KernelShapeSummary[],
): number[] {
  if (feature.targetBodyIds.length === 0) {
    return built.length > 0 ? [built.length - 1] : [];
  }
  const indices: number[] = [];
  for (let i = 0; i < built.length; i += 1) {
    const s = built[i];
    if (
      s !== undefined &&
      (feature.targetBodyIds.includes(s.handleId) ||
        (s.featureId !== null && feature.targetBodyIds.includes(s.featureId)))
    ) {
      indices.push(i);
    }
  }
  return indices;
}

function applyMoveFeature(
  session: SolidSession,
  feature: MoveFeature,
  built: KernelShapeSummary[],
  prevHash: string,
): { readonly report: FeatureRebuildReport; readonly nextHash: string } {
  const { x: dx, y: dy, z: dz } = feature.deltaMm;
  if (!Number.isFinite(dx) || !Number.isFinite(dy) || !Number.isFinite(dz)) {
    throw new KernelError('invalid-input', 'Move delta must be finite numbers.', feature.id);
  }
  const indices = findMoveTargetIndices(feature, built);
  if (indices.length === 0) {
    throw new KernelError(
      'not-found',
      `Move feature "${feature.id}" has no target body.`,
      feature.id,
    );
  }
  const nextHash = `${feature.id}:${hashFeatureInput(feature, undefined, prevHash)}`;
  let allCached = true;
  let lastMoved: KernelShapeSummary | null = null;
  for (const idx of indices) {
    const target = built[idx];
    if (target === undefined) continue;
    if (Math.hypot(dx, dy, dz) < 1e-9) {
      lastMoved = target;
      continue;
    }
    const key = `${nextHash}:${target.handleId}`;
    const cached = session.rebuildCache.get(key);
    let movedSummary: KernelShapeSummary;
    if (cached !== undefined) {
      movedSummary = cached.summary;
    } else {
      allCached = false;
      const source = requireShape(session, target.handleId, 'as the move target');
      // replicad's Shape.translate deletes `this`; clone first so cached source handles stay alive on undo.
      const translated = source.clone().translate(dx, dy, dz);
      movedSummary = summarizeShape(session, translated, target.featureId);
      session.rebuildCache.set(key, { handleId: movedSummary.handleId, summary: movedSummary });
    }
    built[idx] = movedSummary;
    lastMoved = movedSummary;
  }
  return {
    nextHash,
    report: {
      featureId: feature.id,
      status: 'ok',
      skipped: false,
      cached: allCached,
      handleId: lastMoved?.handleId ?? null,
      volumeMm3: lastMoved?.volumeMm3 ?? null,
    },
  };
}

function executeRebuild(
  session: SolidSession,
  request: RebuildRequest,
  onProgress?: RebuildProgress,
): { readonly built: KernelShapeSummary[]; readonly reports: FeatureRebuildReport[] } {
  const { active, skippedAfterRollback } = filterActiveFeatures(request.features, request.rollback);
  const built: KernelShapeSummary[] = [];
  const reports: FeatureRebuildReport[] = [];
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
      const moved = applyMoveFeature(session, feature, built, prevHash);
      prevHash = moved.nextHash;
      reports.push(moved.report);
      onProgress?.((i + 1) / Math.max(1, active.length));
      continue;
    }
    const profile = getRequiredProfile(request.profiles, feature);
    const cacheKey = `${feature.id}:${hashFeatureInput(feature, profile, prevHash)}`;
    prevHash = cacheKey;
    const cached = session.rebuildCache.get(cacheKey);
    const shape = cached?.summary ?? buildFeatureSolid(session, feature, profile, built);
    if (cached === undefined) {
      session.rebuildCache.set(cacheKey, { handleId: shape.handleId, summary: shape });
    }
    replaceOrAppend(built, feature, shape);
    reports.push({
      featureId: feature.id,
      status: 'ok',
      skipped: false,
      cached: cached !== undefined,
      handleId: shape.handleId,
      volumeMm3: shape.volumeMm3,
    });
    onProgress?.((i + 1) / Math.max(1, active.length));
  }
  for (const skipped of skippedAfterRollback) {
    reports.push(skippedReport(skipped.id));
  }
  return { built, reports };
}

function rollbackResult(session: SolidSession, error: KernelError): RebuildResult {
  const lastGood = session.lastGoodRebuild.get();
  if (lastGood === null) {
    return {
      status: 'rolled-back',
      shapes: [],
      featureReports: [],
      rolledBackToLastGood: false,
      error: error.toPayload(),
    };
  }
  return {
    ...lastGood,
    status: 'rolled-back',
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
