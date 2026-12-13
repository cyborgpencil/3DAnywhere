import { measureVolume, type Shape3D } from 'replicad';
import type { Feature, FilletFeature, LinearPatternFeature, NodeId, Vec3Mm } from '@3da/core';
import { KernelError } from '../api/types';
import type {
  FeatureRebuildReport,
  KernelProfile2D,
  KernelShapeSummary,
  KernelTaggedFace,
  RebuildRequest,
} from '../protocol/types';
import { extractTaggedFaces } from '../rebuild/faceTagging';
import { hashFeatureInput } from '../rebuild/helpers';
import { recordFeatureLineage, resolveHoleFaceAndTarget } from '../rebuild/holeHelpers';
import {
  resolvePatternInstanceTransforms,
  transformPointByPattern,
  type PatternInstanceTransform,
} from '../rebuild/patternTransforms';
import { attachCarriedFacesAndEdges } from './solidFaceAttach';
import { applyFilletOrChamferEdgeIds, matchEdgeIdsByMidpoints } from './solidFillet';
import { createExtrudedSolid, isSurfaceProfile } from './solidGeometry';
import { buildHoleCutterSolids } from './solidHole';
import { buildLoftSolid, buildSweepSolid } from './solidPartOps';
import { createRevolvedSolid } from './solidRevolve';
import { requireShape, summarizeShape, type SolidSession } from './solidSession';

export type FeaturePatternReplayArgs = {
  readonly session: SolidSession;
  readonly feature: LinearPatternFeature;
  readonly request: RebuildRequest;
  readonly activeFeatures: readonly Feature[];
  readonly built: KernelShapeSummary[];
  readonly featureFaces: Map<NodeId, readonly KernelTaggedFace[]>;
  readonly lineage: Map<NodeId, Set<NodeId>>;
  readonly featureEdgeAnchors: ReadonlyMap<NodeId, readonly Vec3Mm[]>;
  readonly prevHash: string;
};

type SolidOpSeedResult = {
  readonly cutters: Shape3D[];
  readonly mode: 'cut' | 'fuse' | 'intersect';
};

function transformShapeClone(shape: Shape3D, t: PatternInstanceTransform): Shape3D {
  const clone = shape.clone();
  if (t.kind === 'translate') {
    return clone.translate(t.deltaMm.x, t.deltaMm.y, t.deltaMm.z);
  }
  return clone.rotate(
    t.angleDeg,
    [t.originMm.x, t.originMm.y, t.originMm.z],
    [t.axisDir.x, t.axisDir.y, t.axisDir.z],
  );
}

function resolveProfileForSeed(
  profiles: RebuildRequest['profiles'],
  sketchId: NodeId,
  profileId: NodeId | null,
  featureId: NodeId,
): KernelProfile2D {
  const key = profileId ?? sketchId;
  const profile = profiles[key] ?? profiles[sketchId];
  if (!profile) {
    throw new KernelError(
      'not-found',
      `Profile "${key}" missing for feature "${featureId}".`,
      featureId,
    );
  }
  return profile;
}

function buildSeedToolSolids(
  seed: Feature,
  target: KernelShapeSummary,
  args: FeaturePatternReplayArgs,
): SolidOpSeedResult | null {
  const { profiles } = args.request;
  if (seed.kind === 'hole') {
    const { facePlane } = resolveHoleFaceAndTarget(
      seed,
      args.built,
      args.featureFaces,
      args.lineage,
    );
    return { mode: 'cut', cutters: buildHoleCutterSolids(seed, target, facePlane) };
  }
  if (seed.kind === 'cut') {
    const profile = resolveProfileForSeed(profiles, seed.sketchId, seed.profileId, seed.id);
    if (isSurfaceProfile(profile)) {
      throw new KernelError(
        'invalid-input',
        'A surface cannot cut. Enter a thickness to make a solid.',
        args.feature.id,
      );
    }
    return {
      mode: 'cut',
      cutters: [
        createExtrudedSolid({
          profile,
          distanceMm: seed.distanceMm,
          direction: seed.direction,
          featureId: seed.id,
        }),
      ],
    };
  }
  if (seed.kind === 'extrude') {
    const profile = resolveProfileForSeed(profiles, seed.sketchId, seed.profileId, seed.id);
    const mode = seed.operation === 'intersect' ? 'intersect' : 'fuse';
    return {
      mode,
      cutters: [
        createExtrudedSolid({
          profile,
          distanceMm: seed.distanceMm,
          direction: seed.direction,
          featureId: seed.id,
        }),
      ],
    };
  }
  if (seed.kind === 'revolve') {
    const profile = resolveProfileForSeed(profiles, seed.sketchId, seed.profileId, seed.id);
    return {
      mode: seed.operation === 'cut' ? 'cut' : 'fuse',
      cutters: [createRevolvedSolid(seed, profile)],
    };
  }
  if (seed.kind === 'sweep') {
    return {
      mode: seed.operation === 'cut' ? 'cut' : 'fuse',
      cutters: [buildSweepSolid(seed, profiles)],
    };
  }
  if (seed.kind === 'loft') {
    return {
      mode: seed.operation === 'cut' ? 'cut' : 'fuse',
      cutters: [buildLoftSolid(seed, profiles)],
    };
  }
  return null;
}

function applyToolSolidOp(
  current: Shape3D,
  tool: Shape3D,
  mode: SolidOpSeedResult['mode'],
): { readonly next: Shape3D; readonly changed: boolean } {
  const volBefore = measureVolume(current);
  const next =
    mode === 'cut'
      ? current.cut(tool)
      : mode === 'intersect'
        ? current.intersect(tool)
        : current.fuse(tool);
  const volAfter = measureVolume(next);
  return { next, changed: Math.abs(volAfter - volBefore) > 1e-6 };
}

function applyFilletSeedInstances(
  current: Shape3D,
  seed: FilletFeature,
  anchors: readonly Vec3Mm[],
  transforms: readonly PatternInstanceTransform[],
): { shape: Shape3D; changedCount: number; missedCount: number } {
  let shape = current;
  let changedCount = 0;
  let missedCount = 0;
  for (const t of transforms) {
    const shifted = anchors.map((p) => transformPointByPattern(p, t));
    const edgeIds = matchEdgeIdsByMidpoints(shape, shifted);
    if (edgeIds.size === 0) {
      missedCount += 1;
      continue;
    }
    const next = applyFilletOrChamferEdgeIds(shape, seed, edgeIds);
    shape.delete();
    shape = next;
    changedCount += 1;
  }
  return { shape, changedCount, missedCount };
}

function resolveSeedFeatures(
  feature: LinearPatternFeature,
  activeFeatures: readonly Feature[],
): Feature[] {
  const wanted = feature.featureIds ?? [];
  if (wanted.length === 0) {
    throw new KernelError('invalid-input', 'Select at least one feature to pattern.', feature.id);
  }
  const patIdx = activeFeatures.findIndex((f) => f.id === feature.id);
  const pool = patIdx >= 0 ? activeFeatures.slice(0, patIdx) : activeFeatures;
  const seeds: Feature[] = [];
  for (const sid of wanted) {
    const found = pool.find((f) => f.id === sid);
    if (!found) {
      throw new KernelError(
        'not-found',
        `Patterned feature "${sid}" was not found upstream.`,
        feature.id,
      );
    }
    if (!found.suppressed) seeds.push(found);
  }
  return seeds;
}

function resolveHostBodyIndex(
  feature: LinearPatternFeature,
  seeds: readonly Feature[],
  built: readonly KernelShapeSummary[],
  lineage: ReadonlyMap<NodeId, ReadonlySet<NodeId>>,
): number {
  let idx = built.findIndex((s) => s.featureId === feature.bodyId || s.handleId === feature.bodyId);
  if (idx >= 0) return idx;
  const firstSeed = seeds[0];
  if (firstSeed) {
    idx = built.findIndex(
      (s) => s.featureId !== null && (lineage.get(s.featureId)?.has(firstSeed.id) ?? false),
    );
  }
  return idx;
}

function applyNonFilletSeedInstances(
  current: Shape3D,
  seed: Feature,
  target: KernelShapeSummary,
  args: FeaturePatternReplayArgs,
  transforms: readonly PatternInstanceTransform[],
): { shape: Shape3D; changedCount: number; missedCount: number } {
  const builtTool = buildSeedToolSolids(seed, target, args);
  if (!builtTool) {
    throw new KernelError(
      'invalid-input',
      `Feature kind "${seed.kind}" cannot be patterned.`,
      args.feature.id,
    );
  }
  let shape = current;
  let changedCount = 0;
  let missedCount = 0;
  try {
    for (const t of transforms) {
      let instanceChanged = false;
      for (const cutter of builtTool.cutters) {
        const transformed = transformShapeClone(cutter, t);
        try {
          const { next, changed } = applyToolSolidOp(shape, transformed, builtTool.mode);
          if (changed) instanceChanged = true;
          shape.delete();
          shape = next;
        } finally {
          transformed.delete();
        }
      }
      if (instanceChanged) changedCount += 1;
      else missedCount += 1;
    }
  } finally {
    for (const c of builtTool.cutters) c.delete();
  }
  return { shape, changedCount, missedCount };
}

function executeAllSeedPatterns(
  source: Shape3D,
  seeds: readonly Feature[],
  target: KernelShapeSummary,
  args: FeaturePatternReplayArgs,
  transforms: readonly PatternInstanceTransform[],
): { readonly shape: Shape3D; readonly totalChanged: number; readonly totalMissed: number } {
  let current = source.clone();
  let totalChanged = 0;
  let totalMissed = 0;
  try {
    for (const seed of seeds) {
      const res =
        seed.kind === 'fillet'
          ? applyFilletSeedInstances(
              current,
              seed,
              args.featureEdgeAnchors.get(seed.id) ?? [],
              transforms,
            )
          : applyNonFilletSeedInstances(current, seed, target, args, transforms);
      current = res.shape;
      totalChanged += res.changedCount;
      totalMissed += res.missedCount;
    }
  } catch (err) {
    current.delete();
    if (err instanceof KernelError) throw err;
    throw new KernelError(
      'rebuild-failed',
      err instanceof Error ? err.message : 'Feature pattern failed.',
      args.feature.id,
    );
  }
  return { shape: current, totalChanged, totalMissed };
}

function buildFeaturePatternReport(
  featureId: string,
  cached: boolean,
  summary: KernelShapeSummary,
  warningMessage?: string,
): FeatureRebuildReport {
  return {
    featureId,
    status: warningMessage ? 'warning' : 'ok',
    skipped: false,
    cached,
    handleId: summary.handleId,
    volumeMm3: summary.volumeMm3,
    ...(warningMessage ? { message: warningMessage } : {}),
  };
}

function recordFeaturePatternMetadata(
  args: FeaturePatternReplayArgs,
  target: KernelShapeSummary,
  taggedFaces: readonly KernelTaggedFace[],
): void {
  if (taggedFaces.length > 0) {
    args.featureFaces.set(args.feature.id, taggedFaces);
    if (target.featureId) {
      args.featureFaces.set(target.featureId, taggedFaces);
    }
  }
  recordFeatureLineage(
    args.lineage,
    args.feature.id,
    target.featureId ? [target.featureId] : [args.feature.bodyId],
  );
  if (target.featureId) {
    recordFeatureLineage(args.lineage, target.featureId, [target.featureId, args.feature.id]);
  }
}

function commitFeaturePatternSummary(
  args: FeaturePatternReplayArgs,
  target: KernelShapeSummary,
  targetIndex: number,
  current: Shape3D,
  cacheKey: string,
  totalMissed: number,
): FeatureRebuildReport {
  const { session, feature, built } = args;
  const rawSummary = summarizeShape(session, current, target.featureId);
  const { summary, taggedFaces } = attachCarriedFacesAndEdges({
    session,
    shape: current,
    rawSummary,
    prevFaces: target.faces,
    ownerFeatureId: target.featureId ?? feature.id,
  });
  recordFeaturePatternMetadata(args, target, taggedFaces);
  const warningMessage =
    totalMissed > 0 ? `${String(totalMissed)} patterned instance(s) missed the body.` : undefined;
  session.rebuildCache.set(cacheKey, {
    handleId: summary.handleId,
    summary,
    warningMessage,
  });
  built[targetIndex] = summary;
  return buildFeaturePatternReport(feature.id, false, summary, warningMessage);
}

/** Replays a feature-targeted Linear / Grid / Circular pattern in OCCT, keeping host body id intact. */
export function applySolidFeaturePattern(args: FeaturePatternReplayArgs): {
  readonly cacheKey: string;
  readonly report: FeatureRebuildReport;
} {
  const { session, feature, built, activeFeatures, lineage, prevHash } = args;
  const seeds = resolveSeedFeatures(feature, activeFeatures);
  const targetIndex = resolveHostBodyIndex(feature, seeds, built, lineage);
  const target = built[targetIndex];
  if (targetIndex < 0 || !target) {
    throw new KernelError(
      'not-found',
      `Pattern host body "${feature.bodyId}" not found.`,
      feature.id,
    );
  }
  const cacheKey = `${feature.id}:${hashFeatureInput(feature, undefined, prevHash)}:${target.handleId}`;
  const cached = session.rebuildCache.get(cacheKey);
  if (cached && session.shapes.has(cached.handleId)) {
    recordFeaturePatternMetadata(args, target, extractTaggedFaces(cached.summary.faces) ?? []);
    built[targetIndex] = cached.summary;
    return {
      cacheKey,
      report: buildFeaturePatternReport(feature.id, true, cached.summary, cached.warningMessage),
    };
  }
  if (seeds.length === 0) {
    return {
      cacheKey,
      report: {
        featureId: feature.id,
        status: 'warning',
        skipped: false,
        cached: false,
        handleId: target.handleId,
        volumeMm3: target.volumeMm3,
        message: 'Selected features are suppressed.',
      },
    };
  }
  const transforms = resolvePatternInstanceTransforms(
    feature,
    args.request.axes,
    target.boundingBoxMm,
  );
  const source = requireShape(session, target.handleId, 'to pattern features');
  const {
    shape: current,
    totalChanged,
    totalMissed,
  } = executeAllSeedPatterns(source, seeds, target, args, transforms);
  if (totalChanged === 0) {
    current.delete();
    throw new KernelError(
      'volume-check-failed',
      'Patterned features did not intersect or modify the host body.',
      feature.id,
    );
  }
  return {
    cacheKey,
    report: commitFeaturePatternSummary(args, target, targetIndex, current, cacheKey, totalMissed),
  };
}
