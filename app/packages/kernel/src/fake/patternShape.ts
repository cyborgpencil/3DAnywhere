import type { LinearPatternFeature, Vec3Mm } from '@3da/core';
import { KernelError } from '../api/types';
import type { BoundingBoxMm, FeatureRebuildReport, KernelShapeSummary } from '../protocol/types';
import { hashFeatureInput } from '../rebuild/helpers';
import { resolvePatternStepVector } from '../rebuild/patternHelpers';

function translateBox(box: BoundingBoxMm, step: Vec3Mm, index: number): BoundingBoxMm {
  const dx = step.x * index;
  const dy = step.y * index;
  const dz = step.z * index;
  return {
    min: { x: box.min.x + dx, y: box.min.y + dy, z: box.min.z + dz },
    max: { x: box.max.x + dx, y: box.max.y + dy, z: box.max.z + dz },
  };
}

function unionStepBox(box: BoundingBoxMm, step: Vec3Mm, count: number): BoundingBoxMm {
  const last = translateBox(box, step, count - 1);
  return {
    min: {
      x: Math.min(box.min.x, last.min.x),
      y: Math.min(box.min.y, last.min.y),
      z: Math.min(box.min.z, last.min.z),
    },
    max: {
      x: Math.max(box.max.x, last.max.x),
      y: Math.max(box.max.y, last.max.y),
      z: Math.max(box.max.z, last.max.z),
    },
  };
}

function estimateJoinedVolume(source: KernelShapeSummary, step: Vec3Mm, count: number): number {
  const { min, max } = source.boundingBoxMm;
  const sx = Math.max(1e-6, max.x - min.x);
  const sy = Math.max(1e-6, max.y - min.y);
  const sz = Math.max(1e-6, max.z - min.z);
  const ox = Math.max(0, sx - Math.abs(step.x));
  const oy = Math.max(0, sy - Math.abs(step.y));
  const oz = Math.max(0, sz - Math.abs(step.z));
  const boxVol = sx * sy * sz;
  const overlapFrac = Math.min(1, (ox * oy * oz) / boxVol);
  const overlapPerStep = source.volumeMm3 * overlapFrac;
  return source.volumeMm3 + (count - 1) * (source.volumeMm3 - overlapPerStep);
}

/** Replays a LinearPatternFeature in FakeKernel matching OCCT join vs new-bodies semantics. */
export function replayFakeLinearPattern(
  feature: LinearPatternFeature,
  builtShapes: KernelShapeSummary[],
  rebuildCache: Map<string, KernelShapeSummary>,
  prevHash: string,
): { readonly cacheKey: string; readonly report: FeatureRebuildReport } {
  const step = resolvePatternStepVector(feature);
  const targetIndex = builtShapes.findIndex(
    (s) => s.featureId === feature.bodyId || s.handleId === feature.bodyId,
  );
  const source = builtShapes[targetIndex];
  if (targetIndex < 0 || !source) {
    throw new KernelError('not-found', `Pattern body "${feature.bodyId}" not found.`, feature.id);
  }
  const cacheKey = `${feature.id}:${hashFeatureInput(feature, undefined, prevHash)}:${source.handleId}`;
  const suffix = cacheKey.slice(-8);
  if (feature.result === 'join') {
    const cached = rebuildCache.get(cacheKey);
    const joined: KernelShapeSummary = cached ?? {
      handleId: `fake-pat-${feature.id}-${suffix}`,
      featureId: source.featureId,
      volumeMm3: estimateJoinedVolume(source, step, feature.count),
      boundingBoxMm: unionStepBox(source.boundingBoxMm, step, feature.count),
      faceCount: source.faceCount * feature.count,
      edgeCount: source.edgeCount * feature.count,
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
  const outputs: KernelShapeSummary[] = [];
  let allCached = true;
  for (let i = 1; i < feature.count; i += 1) {
    const key = `${cacheKey}:copy:${String(i)}`;
    let copy = rebuildCache.get(key);
    if (!copy) {
      allCached = false;
      copy = {
        handleId: `fake-pat-${feature.id}-${String(i)}-${suffix}`,
        featureId: `${feature.id}.${String(i)}`,
        volumeMm3: source.volumeMm3,
        boundingBoxMm: translateBox(source.boundingBoxMm, step, i),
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
