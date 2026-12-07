import { Compound, measureVolume, type Shape3D } from 'replicad';
import type { LinearPatternFeature, Vec3Mm } from '@3da/core';
import { DEFAULT_VOLUME_TOLERANCE_MM3, KernelError } from '../api/types';
import type { FeatureRebuildReport, KernelShapeSummary } from '../protocol/types';
import { hashFeatureInput } from '../rebuild/helpers';
import { PATTERN_COMPOUND_WARNING, resolvePatternStepVector } from '../rebuild/patternHelpers';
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
  const summary = summarizeShape(session, current, target.featureId);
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
  step: Vec3Mm,
  cacheKey: string,
): KernelShapeSummary[] {
  const outputs: KernelShapeSummary[] = [];
  for (let i = 1; i < feature.count; i += 1) {
    const copy = source.clone().translate(step.x * i, step.y * i, step.z * i);
    const summary = summarizeShape(session, copy, `${feature.id}.${String(i)}`);
    session.rebuildCache.set(`${cacheKey}:copy:${String(i)}`, {
      handleId: summary.handleId,
      summary,
    });
    outputs.push(summary);
  }
  return outputs;
}

/** Replays a LinearPatternFeature in OCCT, joining copies into `bodyId` or appending `.1..n`. */
export function applySolidLinearPattern(
  session: SolidSession,
  feature: LinearPatternFeature,
  built: KernelShapeSummary[],
  prevHash: string,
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
    if (feature.result === 'join' && cached[0]) {
      built[targetIndex] = cached[0];
      const warn = session.rebuildCache.get(cacheKey)?.warningMessage;
      return {
        cacheKey,
        report: {
          featureId: feature.id,
          status: warn ? 'warning' : 'ok',
          skipped: false,
          cached: true,
          handleId: cached[0].handleId,
          volumeMm3: cached[0].volumeMm3,
          ...(warn ? { message: warn } : {}),
        },
      };
    }
    built.push(...cached);
    return {
      cacheKey,
      report: {
        featureId: feature.id,
        status: 'ok',
        skipped: false,
        cached: true,
        handleId: cached[0]?.handleId ?? null,
        volumeMm3: cached.reduce((sum, s) => sum + s.volumeMm3, 0),
      },
    };
  }
  const source = requireShape(session, target.handleId, 'to linear-pattern');
  if (feature.result === 'join') {
    const out = buildJoinedPattern(session, feature, source, target, step, cacheKey);
    built[targetIndex] = out.summary;
    return {
      cacheKey,
      report: {
        featureId: feature.id,
        status: out.warningMessage ? 'warning' : 'ok',
        skipped: false,
        cached: false,
        handleId: out.summary.handleId,
        volumeMm3: out.summary.volumeMm3,
        ...(out.warningMessage ? { message: out.warningMessage } : {}),
      },
    };
  }
  const outputs = buildPatternCopies(session, feature, source, step, cacheKey);
  built.push(...outputs);
  return {
    cacheKey,
    report: {
      featureId: feature.id,
      status: 'ok',
      skipped: false,
      cached: false,
      handleId: outputs[0]?.handleId ?? null,
      volumeMm3: outputs.reduce((sum, s) => sum + s.volumeMm3, 0),
    },
  };
}
