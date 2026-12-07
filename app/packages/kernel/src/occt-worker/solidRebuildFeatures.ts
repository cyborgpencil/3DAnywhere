import type { FilletFeature, HoleFeature, NodeId } from '@3da/core';
import type {
  FeatureRebuildReport,
  KernelShapeSummary,
  KernelTaggedFace,
  RebuildRequest,
} from '../protocol/types';
import { hashFeatureInput } from '../rebuild/helpers';
import { resolveHoleFaceAndTarget } from '../rebuild/holeHelpers';
import { applyFilletFeature } from './solidFillet';
import { applySolidHole } from './solidHole';
import type { SolidSession } from './solidSession';
import { applySolidSplit } from './solidSplit';

export function replaySolidSplit(
  session: SolidSession,
  feature: Extract<RebuildRequest['features'][number], { readonly kind: 'split' }>,
  built: KernelShapeSummary[],
  prevHash: string,
  featureFaces?: ReadonlyMap<NodeId, readonly KernelTaggedFace[]>,
): { readonly cacheKey: string; readonly report: FeatureRebuildReport } {
  const splitKey = `${feature.id}:${hashFeatureInput(feature, undefined, prevHash)}`;
  const { outputs, cached } = applySolidSplit(session, feature, built, splitKey, featureFaces);
  return {
    cacheKey: splitKey,
    report: {
      featureId: feature.id,
      status: 'ok',
      skipped: false,
      cached,
      handleId: outputs[0]?.handleId ?? null,
      volumeMm3: outputs.reduce((sum, s) => sum + s.volumeMm3, 0),
    },
  };
}

export function replaySolidFillet(
  session: SolidSession,
  feature: FilletFeature,
  built: KernelShapeSummary[],
  prevHash: string,
): { readonly cacheKey: string; readonly report: FeatureRebuildReport } {
  const filletKey = `${feature.id}:${hashFeatureInput(feature, undefined, prevHash)}`;
  const modified = applyFilletFeature(session, feature, built, filletKey);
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
