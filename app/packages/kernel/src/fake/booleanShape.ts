import type { BooleanFeature } from '@3da/core';
import { DEFAULT_VOLUME_TOLERANCE_MM3, KernelError, type VolumeSanityCheck } from '../api/types';
import type { BoundingBoxMm, FeatureRebuildReport, KernelShapeSummary } from '../protocol/types';
import {
  applyBooleanBuiltMutation,
  hashFeatureInput,
  mapBooleanOp,
  resolveBooleanShapeIndexes,
} from '../rebuild/helpers';
import { runVolumeCheck } from './featureShapes';
import { computeBooleanBox } from './geometry';

export type FakeBooleanCacheEntry = {
  readonly summary: KernelShapeSummary;
  readonly warningMessage?: string | undefined;
};

function boxesTouchOrOverlap(a: BoundingBoxMm, b: BoundingBoxMm): boolean {
  const eps = 1e-6;
  return (
    a.max.x + eps >= b.min.x &&
    b.max.x + eps >= a.min.x &&
    a.max.y + eps >= b.min.y &&
    b.max.y + eps >= a.min.y &&
    a.max.z + eps >= b.min.z &&
    b.max.z + eps >= a.min.z
  );
}

function buildFakeBooleanResult(
  feature: BooleanFeature,
  target: KernelShapeSummary,
  tools: readonly KernelShapeSummary[],
  cacheKey: string,
  volumeCheck: VolumeSanityCheck,
): FakeBooleanCacheEntry {
  const opKind = mapBooleanOp(feature.operation);
  let acc: KernelShapeSummary = target;
  let hasDisjointUnion = false;

  for (const tool of tools) {
    if (
      feature.operation === 'union' &&
      !boxesTouchOrOverlap(acc.boundingBoxMm, tool.boundingBoxMm)
    ) {
      hasDisjointUnion = true;
    }
    const next = computeBooleanBox(opKind, acc, tool);
    acc = {
      ...acc,
      boundingBoxMm: next.boundingBoxMm,
      volumeMm3: next.volumeMm3,
      faceCount: acc.faceCount + 2,
      edgeCount: acc.edgeCount + 4,
    };
  }

  runVolumeCheck(
    volumeCheck,
    {
      op: 'boolean',
      booleanOp: opKind,
      featureId: feature.id,
      volumeBeforeMm3: target.volumeMm3,
      volumeAfterMm3: acc.volumeMm3,
    },
    feature.id,
  );
  if (feature.operation === 'subtract' && acc.volumeMm3 <= DEFAULT_VOLUME_TOLERANCE_MM3) {
    throw new KernelError(
      'volume-check-failed',
      'Subtract removed the entire target body.',
      feature.id,
    );
  }

  const summary: KernelShapeSummary = {
    handleId: `fake-bool-${feature.id}-${cacheKey.slice(-8)}`,
    featureId: target.featureId,
    volumeMm3: acc.volumeMm3,
    boundingBoxMm: acc.boundingBoxMm,
    faceCount: acc.faceCount,
    edgeCount: acc.edgeCount,
  };
  return {
    summary,
    warningMessage: hasDisjointUnion ? 'Bodies do not touch; created a compound body.' : undefined,
  };
}

/** Replays a solid Boolean feature in FakeKernel and mutates `builtShapes` in place. */
export function applyFakeBoolean(
  feature: BooleanFeature,
  builtShapes: KernelShapeSummary[],
  cache: Map<string, FakeBooleanCacheEntry>,
  prevHash: string,
  volumeCheck: VolumeSanityCheck,
): { readonly report: FeatureRebuildReport; readonly nextHash: string } {
  const { targetIndex, toolIndexes } = resolveBooleanShapeIndexes(feature, builtShapes);
  const target = builtShapes[targetIndex];
  if (!target) {
    throw new KernelError(
      'not-found',
      `Boolean target "${feature.targetBodyId}" not found.`,
      feature.id,
    );
  }
  const tools = toolIndexes
    .map((idx) => builtShapes[idx])
    .filter((item): item is KernelShapeSummary => item !== undefined);
  const handleSig = `${target.handleId}:${tools.map((t) => t.handleId).join(',')}`;
  const cacheKey = `${feature.id}:${hashFeatureInput(feature, undefined, prevHash)}:${handleSig}`;
  const cached = cache.get(cacheKey);
  const entry = cached ?? buildFakeBooleanResult(feature, target, tools, cacheKey, volumeCheck);
  if (!cached) {
    cache.set(cacheKey, entry);
  }
  applyBooleanBuiltMutation(
    builtShapes,
    targetIndex,
    toolIndexes,
    entry.summary,
    feature.keepTools,
  );
  return {
    nextHash: cacheKey,
    report: {
      featureId: feature.id,
      status: entry.warningMessage ? 'warning' : 'ok',
      skipped: false,
      cached: cached !== undefined,
      handleId: entry.summary.handleId,
      volumeMm3: entry.summary.volumeMm3,
      ...(entry.warningMessage ? { message: entry.warningMessage } : {}),
    },
  };
}
