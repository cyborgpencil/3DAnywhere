import type { BasePlaneName, NodeId, SplitFeature, Vec3, Vec3Mm } from '@3da/core';
import { KernelError } from '../api/types';
import type { BoundingBoxMm, KernelShapeSummary, KernelTaggedFace } from '../protocol/types';

const SPLIT_TOL_MM = 1e-6;
export const FAKE_SPLIT_MISS_MESSAGE = 'plane does not cross the body';
export const FAKE_SPLIT_BODY_MISS_MESSAGE = 'tool body does not cross the body';
export const FAKE_SPLIT_FACE_MISSING_MESSAGE = 'Split face no longer exists.';

function planeAxis(plane: BasePlaneName): 'x' | 'y' | 'z' {
  if (plane === 'XY') return 'z';
  if (plane === 'XZ') return 'y';
  return 'x';
}

function dominantAxis(normal: Vec3): { readonly axis: 'x' | 'y' | 'z'; readonly sign: 1 | -1 } {
  const ax = Math.abs(normal.x);
  const ay = Math.abs(normal.y);
  const az = Math.abs(normal.z);
  if (ax >= ay && ax >= az) return { axis: 'x', sign: normal.x >= 0 ? 1 : -1 };
  if (ay >= az) return { axis: 'y', sign: normal.y >= 0 ? 1 : -1 };
  return { axis: 'z', sign: normal.z >= 0 ? 1 : -1 };
}

function withAxisCoord(v: Vec3Mm, axis: 'x' | 'y' | 'z', value: number): Vec3Mm {
  return { ...v, [axis]: value };
}

function splitBoxAlongAxis(
  source: KernelShapeSummary,
  feature: SplitFeature,
  axis: 'x' | 'y' | 'z',
  cut: number,
  positiveDirection: 1 | -1,
  cacheKey: string,
): { readonly a: KernelShapeSummary; readonly b: KernelShapeSummary } {
  const { min, max } = source.boundingBoxMm;
  const lo = min[axis];
  const hi = max[axis];
  if (source.volumeMm3 <= SPLIT_TOL_MM || !(cut > lo + SPLIT_TOL_MM && cut < hi - SPLIT_TOL_MM)) {
    throw new KernelError('invalid-input', FAKE_SPLIT_MISS_MESSAGE, feature.id);
  }
  const span = hi - lo;
  const fracUpper = (hi - cut) / span;
  const fracLower = (cut - lo) / span;
  const fracA = positiveDirection === 1 ? fracUpper : fracLower;
  const fracB = positiveDirection === 1 ? fracLower : fracUpper;
  const suffix = cacheKey.slice(-8);
  const upperBox: BoundingBoxMm = { min: withAxisCoord(min, axis, cut), max: { ...max } };
  const lowerBox: BoundingBoxMm = { min: { ...min }, max: withAxisCoord(max, axis, cut) };
  return {
    a: {
      handleId: `fake-split-${feature.id}-a-${suffix}`,
      featureId: `${feature.id}.A`,
      volumeMm3: source.volumeMm3 * fracA,
      boundingBoxMm: positiveDirection === 1 ? upperBox : lowerBox,
      faceCount: source.faceCount,
      edgeCount: source.edgeCount,
    },
    b: {
      handleId: `fake-split-${feature.id}-b-${suffix}`,
      featureId: `${feature.id}.B`,
      volumeMm3: source.volumeMm3 * fracB,
      boundingBoxMm: positiveDirection === 1 ? lowerBox : upperBox,
      faceCount: source.faceCount,
      edgeCount: source.edgeCount,
    },
  };
}

function splitBoxByBody(
  source: KernelShapeSummary,
  tool: KernelShapeSummary | undefined,
  feature: SplitFeature,
  toolBodyId: NodeId,
  cacheKey: string,
): { readonly a: KernelShapeSummary; readonly b: KernelShapeSummary } {
  if (!tool || tool.volumeMm3 <= SPLIT_TOL_MM) {
    throw new KernelError('not-found', `Cutting body "${toolBodyId}" not found.`, feature.id);
  }
  const sMin = source.boundingBoxMm.min;
  const sMax = source.boundingBoxMm.max;
  const tMin = tool.boundingBoxMm.min;
  const tMax = tool.boundingBoxMm.max;
  const iMin = {
    x: Math.max(sMin.x, tMin.x),
    y: Math.max(sMin.y, tMin.y),
    z: Math.max(sMin.z, tMin.z),
  };
  const iMax = {
    x: Math.min(sMax.x, tMax.x),
    y: Math.min(sMax.y, tMax.y),
    z: Math.min(sMax.z, tMax.z),
  };
  const dx = iMax.x - iMin.x;
  const dy = iMax.y - iMin.y;
  const dz = iMax.z - iMin.z;
  const interVol = dx > SPLIT_TOL_MM && dy > SPLIT_TOL_MM && dz > SPLIT_TOL_MM ? dx * dy * dz : 0;
  if (interVol <= SPLIT_TOL_MM || source.volumeMm3 - interVol <= SPLIT_TOL_MM) {
    throw new KernelError('invalid-input', FAKE_SPLIT_BODY_MISS_MESSAGE, feature.id);
  }
  const suffix = cacheKey.slice(-8);
  return {
    a: {
      handleId: `fake-split-${feature.id}-a-${suffix}`,
      featureId: `${feature.id}.A`,
      volumeMm3: source.volumeMm3 - interVol,
      boundingBoxMm: source.boundingBoxMm,
      faceCount: source.faceCount,
      edgeCount: source.edgeCount,
    },
    b: {
      handleId: `fake-split-${feature.id}-b-${suffix}`,
      featureId: `${feature.id}.B`,
      volumeMm3: interVol,
      boundingBoxMm: { min: iMin, max: iMax },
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

/** Deterministic FakeKernel split replay matching `solidSplit.ts` plane, face, and body rules. */
export function applyFakeSplit(
  feature: SplitFeature,
  builtShapes: KernelShapeSummary[],
  cache: Map<string, KernelShapeSummary>,
  cacheKey: string,
  featureFaces?: ReadonlyMap<NodeId, readonly KernelTaggedFace[]>,
): { readonly outputs: readonly KernelShapeSummary[]; readonly cached: boolean } {
  if (feature.tool.kind !== 'body' && !Number.isFinite(feature.tool.offsetMm)) {
    throw new KernelError('invalid-input', 'Split offset must be finite.', feature.id);
  }
  if (feature.tool.kind === 'body' && feature.tool.toolBodyId === feature.bodyId) {
    throw new KernelError(
      'invalid-input',
      'Tool body must be different from target body.',
      feature.id,
    );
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
  let sides: { readonly a: KernelShapeSummary; readonly b: KernelShapeSummary };
  if (feature.tool.kind === 'body') {
    const toolId = feature.tool.toolBodyId;
    const tool = builtShapes.find((s) => s.featureId === toolId || s.handleId === toolId);
    sides = splitBoxByBody(source, tool, feature, toolId, cacheKey);
  } else if (feature.tool.kind === 'face') {
    const { face, offsetMm } = feature.tool;
    const match = featureFaces?.get(face.featureId)?.find((f) => f.role === face.role);
    if (!match) throw new KernelError('not-found', FAKE_SPLIT_FACE_MISSING_MESSAGE, feature.id);
    const { axis, sign } = dominantAxis(match.plane.normal);
    const cut = match.plane.originMm[axis] + sign * offsetMm;
    sides = splitBoxAlongAxis(source, feature, axis, cut, sign, cacheKey);
  } else {
    const axis = planeAxis(feature.tool.plane);
    sides = splitBoxAlongAxis(source, feature, axis, feature.tool.offsetMm, 1, cacheKey);
  }
  cache.set(`${cacheKey}:A`, sides.a);
  cache.set(`${cacheKey}:B`, sides.b);
  const outputs =
    feature.keep === 'both' ? [sides.a, sides.b] : feature.keep === 'a' ? [sides.a] : [sides.b];
  builtShapes.splice(targetIndex, 1, ...outputs);
  return { outputs, cached: false };
}
