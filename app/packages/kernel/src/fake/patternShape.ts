import type { Feature, LinearPatternFeature, Vec3Mm } from '@3da/core';
import { KernelError } from '../api/types';
import type {
  BoundingBoxMm,
  FeatureRebuildReport,
  KernelAxisFrame,
  KernelShapeSummary,
} from '../protocol/types';
import { hashFeatureInput } from '../rebuild/helpers';
import {
  resolvePatternInstanceTransforms,
  transformPointByPattern,
  type PatternInstanceTransform,
} from '../rebuild/patternTransforms';

function unionBoxes(boxes: readonly BoundingBoxMm[]): BoundingBoxMm {
  const first = boxes[0];
  if (!first) return { min: { x: 0, y: 0, z: 0 }, max: { x: 0, y: 0, z: 0 } };
  let minX = first.min.x;
  let minY = first.min.y;
  let minZ = first.min.z;
  let maxX = first.max.x;
  let maxY = first.max.y;
  let maxZ = first.max.z;
  for (const b of boxes) {
    minX = Math.min(minX, b.min.x);
    minY = Math.min(minY, b.min.y);
    minZ = Math.min(minZ, b.min.z);
    maxX = Math.max(maxX, b.max.x);
    maxY = Math.max(maxY, b.max.y);
    maxZ = Math.max(maxZ, b.max.z);
  }
  return { min: { x: minX, y: minY, z: minZ }, max: { x: maxX, y: maxY, z: maxZ } };
}

function transformBox(box: BoundingBoxMm, t: PatternInstanceTransform): BoundingBoxMm {
  const corners: Vec3Mm[] = [
    { x: box.min.x, y: box.min.y, z: box.min.z },
    { x: box.max.x, y: box.max.y, z: box.max.z },
    { x: box.min.x, y: box.max.y, z: box.min.z },
    { x: box.max.x, y: box.min.y, z: box.max.z },
  ].map((p) => transformPointByPattern(p, t));
  return unionBoxes(corners.map((p) => ({ min: p, max: p })));
}

function estimateTransformedVolume(
  source: KernelShapeSummary,
  transforms: readonly PatternInstanceTransform[],
): number {
  const { min, max } = source.boundingBoxMm;
  const sx = Math.max(1e-6, max.x - min.x);
  const sy = Math.max(1e-6, max.y - min.y);
  const sz = Math.max(1e-6, max.z - min.z);
  const boxVol = sx * sy * sz;
  let total = source.volumeMm3;
  const first = transforms[0];
  if (first?.kind === 'translate') {
    const ox = Math.max(0, sx - Math.abs(first.deltaMm.x));
    const oy = Math.max(0, sy - Math.abs(first.deltaMm.y));
    const oz = Math.max(0, sz - Math.abs(first.deltaMm.z));
    const overlapFrac = Math.min(1, (ox * oy * oz) / boxVol);
    const overlapPerStep = source.volumeMm3 * overlapFrac;
    total += transforms.length * (source.volumeMm3 - overlapPerStep);
    return total;
  }
  return total + transforms.length * source.volumeMm3;
}

function replayFakeFeaturePattern(
  feature: LinearPatternFeature,
  targetIndex: number,
  source: KernelShapeSummary,
  transforms: readonly PatternInstanceTransform[],
  builtShapes: KernelShapeSummary[],
  rebuildCache: Map<string, KernelShapeSummary>,
  activeFeatures: readonly Feature[],
  cacheKey: string,
): { readonly cacheKey: string; readonly report: FeatureRebuildReport } {
  const wanted = feature.featureIds ?? [];
  if (wanted.length === 0) {
    throw new KernelError('invalid-input', 'Select at least one feature to pattern.', feature.id);
  }
  const patIdx = activeFeatures.findIndex((f) => f.id === feature.id);
  const pool = patIdx >= 0 ? activeFeatures.slice(0, patIdx) : activeFeatures;
  const seeds = wanted.map((id) => {
    const found = pool.find((f) => f.id === id);
    if (!found) {
      throw new KernelError(
        'not-found',
        `Patterned feature "${id}" was not found upstream.`,
        feature.id,
      );
    }
    return found;
  });
  const cached = rebuildCache.get(cacheKey);
  if (cached) {
    builtShapes[targetIndex] = cached;
    return {
      cacheKey,
      report: {
        featureId: feature.id,
        status: 'ok',
        skipped: false,
        cached: true,
        handleId: cached.handleId,
        volumeMm3: cached.volumeMm3,
      },
    };
  }
  const isAdditive = seeds.some(
    (s) => s.kind === 'extrude' || s.kind === 'revolve' || s.kind === 'sweep' || s.kind === 'loft',
  );
  const perInstanceDelta = source.volumeMm3 * 0.02;
  const delta = perInstanceDelta * transforms.length;
  const volumeMm3 = Math.max(
    1e-3,
    isAdditive ? source.volumeMm3 + delta : source.volumeMm3 - delta * 0.5,
  );
  const out: KernelShapeSummary = {
    ...source,
    handleId: `fake-feat-pat-${feature.id}-${cacheKey.slice(-8)}`,
    volumeMm3,
    faceCount: source.faceCount + transforms.length,
    edgeCount: source.edgeCount + transforms.length * 2,
  };
  rebuildCache.set(cacheKey, out);
  builtShapes[targetIndex] = out;
  return {
    cacheKey,
    report: {
      featureId: feature.id,
      status: 'ok',
      skipped: false,
      cached: false,
      handleId: out.handleId,
      volumeMm3: out.volumeMm3,
    },
  };
}

function replayFakeNewBodiesPattern(
  feature: LinearPatternFeature,
  source: KernelShapeSummary,
  transforms: readonly PatternInstanceTransform[],
  builtShapes: KernelShapeSummary[],
  rebuildCache: Map<string, KernelShapeSummary>,
  cacheKey: string,
): { readonly cacheKey: string; readonly report: FeatureRebuildReport } {
  const suffix = cacheKey.slice(-8);
  const outputs: KernelShapeSummary[] = [];
  let allCached = true;
  for (let i = 0; i < transforms.length; i += 1) {
    const t = transforms[i];
    if (!t) continue;
    const key = `${cacheKey}:copy:${String(i + 1)}`;
    let copy = rebuildCache.get(key);
    if (!copy) {
      allCached = false;
      copy = {
        handleId: `fake-pat-${feature.id}-${String(i + 1)}-${suffix}`,
        featureId: `${feature.id}.${String(i + 1)}`,
        volumeMm3: source.volumeMm3,
        boundingBoxMm: transformBox(source.boundingBoxMm, t),
        faceCount: source.faceCount,
        edgeCount: source.edgeCount,
      };
      rebuildCache.set(key, copy);
    }
    outputs.push(copy);
  }
  builtShapes.push(...outputs);
  return {
    cacheKey,
    report: {
      featureId: feature.id,
      status: 'ok',
      skipped: false,
      cached: allCached,
      handleId: outputs[0]?.handleId ?? null,
      volumeMm3: outputs.reduce((sum, s) => sum + s.volumeMm3, 0),
    },
  };
}

/** Replays a Linear / Grid / Circular pattern in FakeKernel for bodies or upstream features. */
export function replayFakeLinearPattern(
  feature: LinearPatternFeature,
  builtShapes: KernelShapeSummary[],
  rebuildCache: Map<string, KernelShapeSummary>,
  prevHash: string,
  activeFeatures: readonly Feature[] = [],
  axes?: Readonly<Record<string, KernelAxisFrame>>,
): { readonly cacheKey: string; readonly report: FeatureRebuildReport } {
  const targetIndex = builtShapes.findIndex(
    (s) => s.featureId === feature.bodyId || s.handleId === feature.bodyId,
  );
  const source = builtShapes[targetIndex];
  if (targetIndex < 0 || !source) {
    throw new KernelError('not-found', `Pattern body "${feature.bodyId}" not found.`, feature.id);
  }
  const transforms = resolvePatternInstanceTransforms(feature, axes, source.boundingBoxMm);
  const cacheKey = `${feature.id}:${hashFeatureInput(feature, undefined, prevHash)}:${source.handleId}`;
  if (feature.targetKind === 'features') {
    return replayFakeFeaturePattern(
      feature,
      targetIndex,
      source,
      transforms,
      builtShapes,
      rebuildCache,
      activeFeatures,
      cacheKey,
    );
  }
  if (feature.result === 'join') {
    const cached = rebuildCache.get(cacheKey);
    const instanceCount = transforms.length + 1;
    const joined: KernelShapeSummary = cached ?? {
      handleId: `fake-pat-${feature.id}-${cacheKey.slice(-8)}`,
      featureId: source.featureId,
      volumeMm3: estimateTransformedVolume(source, transforms),
      boundingBoxMm: unionBoxes([
        source.boundingBoxMm,
        ...transforms.map((t) => transformBox(source.boundingBoxMm, t)),
      ]),
      faceCount: source.faceCount * instanceCount,
      edgeCount: source.edgeCount * instanceCount,
    };
    if (!cached) rebuildCache.set(cacheKey, joined);
    builtShapes[targetIndex] = joined;
    return {
      cacheKey,
      report: {
        featureId: feature.id,
        status: 'ok',
        skipped: false,
        cached: cached !== undefined,
        handleId: joined.handleId,
        volumeMm3: joined.volumeMm3,
      },
    };
  }
  return replayFakeNewBodiesPattern(
    feature,
    source,
    transforms,
    builtShapes,
    rebuildCache,
    cacheKey,
  );
}
