import type { BasePlaneName, SplitFeature, Vec3Mm } from '@3da/core';
import { KernelError } from '../api/types';
import type { BoundingBoxMm, KernelShapeSummary } from '../protocol/types';

const SPLIT_TOL_MM = 1e-6;
export const FAKE_SPLIT_MISS_MESSAGE = 'plane does not cross the body';

function planeAxis(plane: BasePlaneName): 'x' | 'y' | 'z' {
  if (plane === 'XY') return 'z';
  if (plane === 'XZ') return 'y';
  return 'x';
}

function withAxisCoord(v: Vec3Mm, axis: 'x' | 'y' | 'z', value: number): Vec3Mm {
  return { ...v, [axis]: value };
}

function splitBoxSides(
  source: KernelShapeSummary,
  feature: SplitFeature,
  cacheKey: string,
): { readonly a: KernelShapeSummary; readonly b: KernelShapeSummary } {
  const axis = planeAxis(feature.tool.plane);
  const { min, max } = source.boundingBoxMm;
  const lo = min[axis];
  const hi = max[axis];
  const cut = feature.tool.offsetMm;
  if (source.volumeMm3 <= SPLIT_TOL_MM || !(cut > lo + SPLIT_TOL_MM && cut < hi - SPLIT_TOL_MM)) {
    throw new KernelError('invalid-input', FAKE_SPLIT_MISS_MESSAGE, feature.id);
  }
  const span = hi - lo;
  const fracA = (hi - cut) / span;
  const fracB = (cut - lo) / span;
  const suffix = cacheKey.slice(-8);
  const boxA: BoundingBoxMm = { min: withAxisCoord(min, axis, cut), max: { ...max } };
  const boxB: BoundingBoxMm = { min: { ...min }, max: withAxisCoord(max, axis, cut) };
  return {
    a: {
      handleId: `fake-split-${feature.id}-a-${suffix}`,
      featureId: `${feature.id}.A`,
      volumeMm3: source.volumeMm3 * fracA,
      boundingBoxMm: boxA,
      faceCount: source.faceCount,
      edgeCount: source.edgeCount,
    },
    b: {
      handleId: `fake-split-${feature.id}-b-${suffix}`,
      featureId: `${feature.id}.B`,
      volumeMm3: source.volumeMm3 * fracB,
      boundingBoxMm: boxB,
      faceCount: source.faceCount,
      edgeCount: source.edgeCount,
    },
  };
}

function cachedFakeOutputs(
  cache: Map<string, KernelShapeSummary>,
  feature: SplitFeature,
  cacheKey: string,
): KernelShapeSummary[] | null {
  const a = cache.get(`${cacheKey}:A`);
  const b = cache.get(`${cacheKey}:B`);
  if (feature.keep === 'both') return a && b ? [a, b] : null;
  if (feature.keep === 'a') return a ? [a] : null;
  return b ? [b] : null;
}

/** Deterministic FakeKernel split replay matching `solidSplit.ts` half-space and id rules. */
export function applyFakeSplit(
  feature: SplitFeature,
  builtShapes: KernelShapeSummary[],
  cache: Map<string, KernelShapeSummary>,
  cacheKey: string,
): { readonly outputs: readonly KernelShapeSummary[]; readonly cached: boolean } {
  if (!Number.isFinite(feature.tool.offsetMm)) {
    throw new KernelError('invalid-input', 'Split offset must be finite.', feature.id);
  }
  const targetIndex = builtShapes.findIndex(
    (s) => s.featureId === feature.bodyId || s.handleId === feature.bodyId,
  );
  if (targetIndex < 0) {
    throw new KernelError('not-found', `Split body "${feature.bodyId}" not found.`, feature.id);
  }
  const cached = cachedFakeOutputs(cache, feature, cacheKey);
  if (cached !== null) {
    builtShapes.splice(targetIndex, 1, ...cached);
    return { outputs: cached, cached: true };
  }
  const source = builtShapes[targetIndex];
  if (source === undefined) {
    throw new KernelError('not-found', `Split body "${feature.bodyId}" not found.`, feature.id);
  }
  const { a, b } = splitBoxSides(source, feature, cacheKey);
  cache.set(`${cacheKey}:A`, a);
  cache.set(`${cacheKey}:B`, b);
  const outputs = feature.keep === 'both' ? [a, b] : feature.keep === 'a' ? [a] : [b];
  builtShapes.splice(targetIndex, 1, ...outputs);
  return { outputs, cached: false };
}
