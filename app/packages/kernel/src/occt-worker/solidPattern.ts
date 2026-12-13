import { Compound, measureVolume, type Shape3D } from 'replicad';
import type { LinearPatternFeature, NodeId, Vec3Mm } from '@3da/core';
import { DEFAULT_VOLUME_TOLERANCE_MM3, KernelError } from '../api/types';
import type { FeatureRebuildReport, KernelShapeSummary, KernelTaggedFace } from '../protocol/types';
import { hashFeatureInput } from '../rebuild/helpers';
import { recordFeatureLineage } from '../rebuild/holeHelpers';
import { PATTERN_COMPOUND_WARNING, resolvePatternStepVector } from '../rebuild/patternHelpers';
import { attachCarriedFacesAndEdges } from './solidFaceAttach';
import { requireShape, summarizeShape, type SolidSession } from './solidSession';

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
  cacheKey: string,
): KernelShapeSummary[] | null {
  if (feature.result === 'join') {
    const entry = session.rebuildCache.get(cacheKey);
    if (!entry || !session.shapes.has(entry.handleId)) return null;
    return [entry.summary];
  }
  const outputs: KernelShapeSummary[] = [];
  for (let i = 1; i < feature.count; i += 1) {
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
  step: Vec3Mm,
  cacheKey: string,
): { readonly summary: KernelShapeSummary; readonly warningMessage?: string | undefined } {
  let current = source.clone();
  try {
    for (let i = 1; i < feature.count; i += 1) {
      const copy = source.clone().translate(step.x * i, step.y * i, step.z * i);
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
  step: Vec3Mm,
  cacheKey: string,
  featureFaces?: Map<NodeId, readonly KernelTaggedFace[]>,
  lineage?: Map<NodeId, Set<NodeId>>,
): KernelShapeSummary[] {
  const outputs: KernelShapeSummary[] = [];
  for (let i = 1; i < feature.count; i += 1) {
    const copy = source.clone().translate(step.x * i, step.y * i, step.z * i);
    const copyId = `${feature.id}.${String(i)}`;
    const rawSummary = summarizeShape(session, copy, copyId);
    const { summary, taggedFaces } = attachCarriedFacesAndEdges({
      session,
      shape: copy,
      rawSummary,
      prevFaces: target.faces,
      ownerFeatureId: copyId,
      deltaMm: { x: step.x * i, y: step.y * i, z: step.z * i },
    });
    session.rebuildCache.set(`${cacheKey}:copy:${String(i)}`, {
      handleId: summary.handleId,
      summary,
    });
    if (taggedFaces.length > 0 && featureFaces) featureFaces.set(copyId, taggedFaces);
    if (lineage) recordFeatureLineage(lineage, copyId, [feature.bodyId]);
    outputs.push(summary);
  }
  return outputs;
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

/** Replays a LinearPatternFeature in OCCT, joining copies into `bodyId` or appending `.1..n`. */
export function applySolidLinearPattern(
  session: SolidSession,
  feature: LinearPatternFeature,
  built: KernelShapeSummary[],
  prevHash: string,
  featureFaces?: Map<NodeId, readonly KernelTaggedFace[]>,
  lineage?: Map<NodeId, Set<NodeId>>,
): { readonly cacheKey: string; readonly report: FeatureRebuildReport } {
  const step = resolvePatternStepVector(feature);
  const targetIndex = built.findIndex(
    (s) => s.featureId === feature.bodyId || s.handleId === feature.bodyId,
  );
  const target = built[targetIndex];
  if (targetIndex < 0 || !target) {
    throw new KernelError('not-found', `Pattern body "${feature.bodyId}" not found.`, feature.id);
  }
  const cacheKey = `${feature.id}:${hashFeatureInput(feature, undefined, prevHash)}:${target.handleId}`;
  const cached = cachedPatternOutputs(session, feature, cacheKey);
  if (cached !== null) {
    const warn = session.rebuildCache.get(cacheKey)?.warningMessage;
    return {
      cacheKey,
      report: buildPatternReport(feature, built, targetIndex, cached, true, warn),
    };
  }
  const source = requireShape(session, target.handleId, 'to linear-pattern');
  if (feature.result === 'join') {
    const out = buildJoinedPattern(session, feature, source, target, step, cacheKey);
    return {
      cacheKey,
      report: buildPatternReport(
        feature,
        built,
        targetIndex,
        [out.summary],
        false,
        out.warningMessage,
      ),
    };
  }
  const outputs = buildPatternCopies(
    session,
    feature,
    source,
    target,
    step,
    cacheKey,
    featureFaces,
    lineage,
  );
  return {
    cacheKey,
    report: buildPatternReport(feature, built, targetIndex, outputs, false),
  };
}
