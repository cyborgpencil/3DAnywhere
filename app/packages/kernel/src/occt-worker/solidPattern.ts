import { Compound, measureVolume, type Shape3D } from 'replicad';
import type { Feature, LinearPatternFeature, NodeId, Vec3Mm } from '@3da/core';
import { DEFAULT_VOLUME_TOLERANCE_MM3, KernelError } from '../api/types';
import type {
  FeatureRebuildReport,
  KernelShapeSummary,
  KernelTaggedFace,
  RebuildRequest,
} from '../protocol/types';
import { extractTaggedFaces } from '../rebuild/faceTagging';
import { hashFeatureInput } from '../rebuild/helpers';
import { recordFeatureLineage } from '../rebuild/holeHelpers';
import { PATTERN_COMPOUND_WARNING } from '../rebuild/patternHelpers';
import {
  resolvePatternInstanceTransforms,
  type PatternInstanceTransform,
} from '../rebuild/patternTransforms';
import { attachCarriedFacesAndEdges, rotateFaceInfosAroundAxis } from './solidFaceAttach';
import { applySolidFeaturePattern } from './solidFeaturePattern';
import { requireShape, summarizeShape, type SolidSession } from './solidSession';

function transformCopy(source: Shape3D, t: PatternInstanceTransform): Shape3D {
  const clone = source.clone();
  if (t.kind === 'translate') {
    return clone.translate(t.deltaMm.x, t.deltaMm.y, t.deltaMm.z);
  }
  return clone.rotate(
    t.angleDeg,
    [t.originMm.x, t.originMm.y, t.originMm.z],
    [t.axisDir.x, t.axisDir.y, t.axisDir.z],
  );
}

function detectCompoundPatternWarning(shape: Shape3D): string | undefined {
  if (!(shape instanceof Compound)) return undefined;
  const solids = shape.solids;
  const count = solids.length;
  for (const solid of solids) solid.delete();
  return count > 1 ? PATTERN_COMPOUND_WARNING : undefined;
}

function cachedPatternOutputs(
  session: SolidSession,
  feature: LinearPatternFeature,
  instanceCount: number,
  cacheKey: string,
): KernelShapeSummary[] | null {
  if (feature.result === 'join') {
    const entry = session.rebuildCache.get(cacheKey);
    if (!entry || !session.shapes.has(entry.handleId)) return null;
    return [entry.summary];
  }
  const outputs: KernelShapeSummary[] = [];
  for (let i = 1; i < instanceCount; i += 1) {
    const entry = session.rebuildCache.get(`${cacheKey}:copy:${String(i)}`);
    if (!entry || !session.shapes.has(entry.handleId)) return null;
    outputs.push(entry.summary);
  }
  return outputs;
}

function buildJoinedPattern(
  session: SolidSession,
  feature: LinearPatternFeature,
  source: Shape3D,
  target: KernelShapeSummary,
  transforms: readonly PatternInstanceTransform[],
  cacheKey: string,
): { readonly summary: KernelShapeSummary; readonly warningMessage?: string | undefined } {
  let current = source.clone();
  try {
    for (const t of transforms) {
      const copy = transformCopy(source, t);
      let next: Shape3D;
      try {
        next = current.fuse(copy);
      } finally {
        copy.delete();
      }
      current.delete();
      current = next;
    }
  } catch (err) {
    current.delete();
    throw new KernelError(
      'kernel-error',
      err instanceof Error ? err.message : 'Pattern join failed.',
      feature.id,
    );
  }
  if (measureVolume(current) <= DEFAULT_VOLUME_TOLERANCE_MM3) {
    current.delete();
    throw new KernelError('volume-check-failed', 'Pattern produced empty volume.', feature.id);
  }
  const warningMessage = detectCompoundPatternWarning(current);
  const rawSummary = summarizeShape(session, current, target.featureId);
  const { summary } = attachCarriedFacesAndEdges({
    session,
    shape: current,
    rawSummary,
    prevFaces: target.faces,
    ownerFeatureId: target.featureId ?? feature.id,
  });
  session.rebuildCache.set(cacheKey, {
    handleId: summary.handleId,
    summary,
    warningMessage,
  });
  return { summary, warningMessage };
}

function buildPatternCopies(
  session: SolidSession,
  feature: LinearPatternFeature,
  source: Shape3D,
  target: KernelShapeSummary,
  transforms: readonly PatternInstanceTransform[],
  cacheKey: string,
  featureFaces?: Map<NodeId, readonly KernelTaggedFace[]>,
  lineage?: Map<NodeId, Set<NodeId>>,
): KernelShapeSummary[] {
  const outputs: KernelShapeSummary[] = [];
  for (let i = 0; i < transforms.length; i += 1) {
    const t = transforms[i];
    if (!t) continue;
    const copy = transformCopy(source, t);
    const copyId = `${feature.id}.${String(i + 1)}`;
    const rawSummary = summarizeShape(session, copy, copyId);
    const { summary, taggedFaces } = attachCarriedFacesAndEdges({
      session,
      shape: copy,
      rawSummary,
      ownerFeatureId: copyId,
      ...(t.kind === 'translate'
        ? { prevFaces: target.faces, deltaMm: t.deltaMm }
        : {
            candidateFaces: rotateFaceInfosAroundAxis(
              target.faces,
              t.originMm,
              t.axisDir,
              t.angleDeg,
            ),
          }),
    });
    session.rebuildCache.set(`${cacheKey}:copy:${String(i + 1)}`, {
      handleId: summary.handleId,
      summary,
    });
    if (taggedFaces.length > 0 && featureFaces) featureFaces.set(copyId, taggedFaces);
    if (lineage) recordFeatureLineage(lineage, copyId, [feature.bodyId]);
    outputs.push(summary);
  }
  return outputs;
}

function recordBodyPatternMetadata(
  feature: LinearPatternFeature,
  targetId: NodeId | null,
  summaries: readonly KernelShapeSummary[],
  featureFaces?: Map<NodeId, readonly KernelTaggedFace[]>,
  lineage?: Map<NodeId, Set<NodeId>>,
): void {
  if (feature.result === 'join') {
    const joined = summaries[0];
    if (!joined) return;
    const tagged = extractTaggedFaces(joined.faces);
    if (tagged && tagged.length > 0 && featureFaces) {
      featureFaces.set(feature.id, tagged);
      if (targetId) featureFaces.set(targetId, tagged);
    }
    if (lineage) {
      recordFeatureLineage(lineage, feature.id, [feature.bodyId]);
      if (targetId) recordFeatureLineage(lineage, targetId, [targetId, feature.id]);
    }
    return;
  }
  for (let i = 0; i < summaries.length; i += 1) {
    const copySummary = summaries[i];
    if (!copySummary) continue;
    const copyId = `${feature.id}.${String(i + 1)}`;
    const tagged = extractTaggedFaces(copySummary.faces);
    if (tagged && tagged.length > 0 && featureFaces) featureFaces.set(copyId, tagged);
    if (lineage) recordFeatureLineage(lineage, copyId, [feature.bodyId]);
  }
}

function buildPatternReport(
  feature: LinearPatternFeature,
  built: KernelShapeSummary[],
  targetIndex: number,
  outputs: readonly KernelShapeSummary[],
  cached: boolean,
  warningMessage?: string,
): FeatureRebuildReport {
  if (feature.result === 'join' && outputs[0]) {
    built[targetIndex] = outputs[0];
    return {
      featureId: feature.id,
      status: warningMessage ? 'warning' : 'ok',
      skipped: false,
      cached,
      handleId: outputs[0].handleId,
      volumeMm3: outputs[0].volumeMm3,
      ...(warningMessage ? { message: warningMessage } : {}),
    };
  }
  built.push(...outputs);
  return {
    featureId: feature.id,
    status: 'ok',
    skipped: false,
    cached,
    handleId: outputs[0]?.handleId ?? null,
    volumeMm3: outputs.reduce((sum, s) => sum + s.volumeMm3, 0),
  };
}

export type SolidPatternContext = {
  readonly request?: RebuildRequest | undefined;
  readonly activeFeatures?: readonly Feature[] | undefined;
  readonly featureFaces?: Map<NodeId, readonly KernelTaggedFace[]> | undefined;
  readonly lineage?: Map<NodeId, Set<NodeId>> | undefined;
  readonly featureEdgeAnchors?: ReadonlyMap<NodeId, readonly Vec3Mm[]> | undefined;
};

function executeBodyPattern(
  session: SolidSession,
  feature: LinearPatternFeature,
  target: KernelShapeSummary,
  targetIndex: number,
  built: KernelShapeSummary[],
  transforms: readonly PatternInstanceTransform[],
  cacheKey: string,
  ctx?: SolidPatternContext,
): FeatureRebuildReport {
  const source = requireShape(session, target.handleId, 'to linear-pattern');
  if (feature.result === 'join') {
    const out = buildJoinedPattern(session, feature, source, target, transforms, cacheKey);
    recordBodyPatternMetadata(
      feature,
      target.featureId,
      [out.summary],
      ctx?.featureFaces,
      ctx?.lineage,
    );
    return buildPatternReport(
      feature,
      built,
      targetIndex,
      [out.summary],
      false,
      out.warningMessage,
    );
  }
  const outputs = buildPatternCopies(
    session,
    feature,
    source,
    target,
    transforms,
    cacheKey,
    ctx?.featureFaces,
    ctx?.lineage,
  );
  return buildPatternReport(feature, built, targetIndex, outputs, false);
}

/** Replays a Linear / Grid / Circular pattern in OCCT for bodies or upstream features. */
export function applySolidLinearPattern(
  session: SolidSession,
  feature: LinearPatternFeature,
  built: KernelShapeSummary[],
  prevHash: string,
  ctx?: SolidPatternContext,
): { readonly cacheKey: string; readonly report: FeatureRebuildReport } {
  if (
    feature.targetKind === 'features' &&
    ctx?.request &&
    ctx.activeFeatures &&
    ctx.featureFaces &&
    ctx.lineage
  ) {
    return applySolidFeaturePattern({
      session,
      feature,
      request: ctx.request,
      activeFeatures: ctx.activeFeatures,
      built,
      featureFaces: ctx.featureFaces,
      lineage: ctx.lineage,
      featureEdgeAnchors: ctx.featureEdgeAnchors ?? new Map(),
      prevHash,
    });
  }
  const targetIndex = built.findIndex(
    (s) => s.featureId === feature.bodyId || s.handleId === feature.bodyId,
  );
  const target = built[targetIndex];
  if (targetIndex < 0 || !target) {
    throw new KernelError('not-found', `Pattern body "${feature.bodyId}" not found.`, feature.id);
  }
  const transforms = resolvePatternInstanceTransforms(
    feature,
    ctx?.request?.axes,
    target.boundingBoxMm,
  );
  const cacheKey = `${feature.id}:${hashFeatureInput(feature, undefined, prevHash)}:${target.handleId}`;
  const cached = cachedPatternOutputs(session, feature, transforms.length + 1, cacheKey);
  if (cached !== null) {
    recordBodyPatternMetadata(feature, target.featureId, cached, ctx?.featureFaces, ctx?.lineage);
    const warn = session.rebuildCache.get(cacheKey)?.warningMessage;
    return {
      cacheKey,
      report: buildPatternReport(feature, built, targetIndex, cached, true, warn),
    };
  }
  return {
    cacheKey,
    report: executeBodyPattern(
      session,
      feature,
      target,
      targetIndex,
      built,
      transforms,
      cacheKey,
      ctx,
    ),
  };
}
