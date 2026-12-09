import {
  baseSplitPlaneBasis,
  computeSplitPlaneFrame,
  faceSplitPlaneBasis,
  type BasePlaneName,
  type NodeId,
  type SplitFeature,
  type SplitPlaneBasis,
  type Vec3,
  type Vec3Mm,
} from '@3da/core';
import { KernelError } from '../api/types';
import type {
  BoundingBoxMm,
  KernelProfile2D,
  KernelShapeSummary,
  KernelTaggedFace,
} from '../protocol/types';

const SPLIT_TOL_MM = 1e-6;
export const FAKE_SPLIT_MISS_MESSAGE = 'plane does not cross the body';
export const FAKE_SPLIT_BODY_MISS_MESSAGE = 'tool body does not cross the body';
export const FAKE_SPLIT_SKETCH_MISS_MESSAGE = 'sketch profile does not cross the body';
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

function splitBoxBySketchProfile(
  source: KernelShapeSummary,
  profile: KernelProfile2D | undefined,
  feature: SplitFeature,
  cacheKey: string,
): { readonly a: KernelShapeSummary; readonly b: KernelShapeSummary } {
  if (!profile || !profile.closed || (profile.loopsMm?.length ?? 0) === 0) {
    throw new KernelError('not-found', 'Split sketch has no closed profile.', feature.id);
  }
  const o = profile.planeOriginMm ?? { x: 0, y: 0, z: 0 };
  const n = profile.planeNormal ?? { x: 0, y: 0, z: 1 };
  const x = profile.planeXAxis ?? { x: 1, y: 0, z: 0 };
  const y = {
    x: n.y * x.z - n.z * x.y,
    y: n.z * x.x - n.x * x.z,
    z: n.x * x.y - n.y * x.x,
  };
  const halfSpan =
    Math.max(
      100,
      Math.hypot(
        source.boundingBoxMm.max.x - source.boundingBoxMm.min.x,
        source.boundingBoxMm.max.y - source.boundingBoxMm.min.y,
        source.boundingBoxMm.max.z - source.boundingBoxMm.min.z,
      ) + 10,
    ) * 0.5;
  const { minX, minY, maxX, maxY } = profile.boundsMm;
  let bMin = { x: Infinity, y: Infinity, z: Infinity };
  let bMax = { x: -Infinity, y: -Infinity, z: -Infinity };
  for (const ux of [minX, maxX]) {
    for (const uy of [minY, maxY]) {
      for (const uz of [-halfSpan, halfSpan]) {
        const px = o.x + ux * x.x + uy * y.x + uz * n.x;
        const py = o.y + ux * x.y + uy * y.y + uz * n.y;
        const pz = o.z + ux * x.z + uy * y.z + uz * n.z;
        bMin = { x: Math.min(bMin.x, px), y: Math.min(bMin.y, py), z: Math.min(bMin.z, pz) };
        bMax = { x: Math.max(bMax.x, px), y: Math.max(bMax.y, py), z: Math.max(bMax.z, pz) };
      }
    }
  }
  const syntheticTool: KernelShapeSummary = {
    handleId: `fake-split-sketch-tool-${feature.id}`,
    featureId: feature.tool.kind === 'sketch' ? feature.tool.sketchId : feature.id,
    volumeMm3: Math.max(1, (maxX - minX) * (maxY - minY) * halfSpan * 2),
    boundingBoxMm: { min: bMin, max: bMax },
    faceCount: 6,
    edgeCount: 12,
  };
  try {
    return splitBoxByBody(
      source,
      syntheticTool,
      feature,
      syntheticTool.featureId ?? feature.id,
      cacheKey,
    );
  } catch (err) {
    if (err instanceof KernelError && err.code === 'invalid-input') {
      throw new KernelError('invalid-input', FAKE_SPLIT_SKETCH_MISS_MESSAGE, feature.id);
    }
    throw err;
  }
}

function splitBoxByTiltedPlane(
  source: KernelShapeSummary,
  feature: SplitFeature,
  frame: SplitPlaneBasis,
  cacheKey: string,
): { readonly a: KernelShapeSummary; readonly b: KernelShapeSummary } {
  if (source.volumeMm3 <= SPLIT_TOL_MM) {
    throw new KernelError('invalid-input', FAKE_SPLIT_MISS_MESSAGE, feature.id);
  }
  const { min, max } = source.boundingBoxMm;
  let minD = Infinity;
  let maxD = -Infinity;
  for (const x of [min.x, max.x]) {
    for (const y of [min.y, max.y]) {
      for (const z of [min.z, max.z]) {
        const d =
          (x - frame.originMm.x) * frame.normal.x +
          (y - frame.originMm.y) * frame.normal.y +
          (z - frame.originMm.z) * frame.normal.z;
        if (d < minD) minD = d;
        if (d > maxD) maxD = d;
      }
    }
  }
  if (!(minD < -SPLIT_TOL_MM && maxD > SPLIT_TOL_MM)) {
    throw new KernelError('invalid-input', FAKE_SPLIT_MISS_MESSAGE, feature.id);
  }
  const fracA = maxD / (maxD - minD);
  const fracB = 1 - fracA;
  const suffix = cacheKey.slice(-8);
  return {
    a: {
      handleId: `fake-split-${feature.id}-a-${suffix}`,
      featureId: `${feature.id}.A`,
      volumeMm3: source.volumeMm3 * fracA,
      boundingBoxMm: source.boundingBoxMm,
      faceCount: source.faceCount,
      edgeCount: source.edgeCount,
    },
    b: {
      handleId: `fake-split-${feature.id}-b-${suffix}`,
      featureId: `${feature.id}.B`,
      volumeMm3: source.volumeMm3 * fracB,
      boundingBoxMm: source.boundingBoxMm,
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

function resolveSplitSides(
  feature: SplitFeature,
  source: KernelShapeSummary,
  builtShapes: readonly KernelShapeSummary[],
  cacheKey: string,
  featureFaces?: ReadonlyMap<NodeId, readonly KernelTaggedFace[]>,
  profiles?: Readonly<Record<NodeId, KernelProfile2D>>,
): { readonly a: KernelShapeSummary; readonly b: KernelShapeSummary } {
  if (feature.tool.kind === 'body') {
    const toolId = feature.tool.toolBodyId;
    const tool = builtShapes.find((s) => s.featureId === toolId || s.handleId === toolId);
    return splitBoxByBody(source, tool, feature, toolId, cacheKey);
  }
  if (feature.tool.kind === 'sketch') {
    return splitBoxBySketchProfile(source, profiles?.[feature.tool.sketchId], feature, cacheKey);
  }
  if (feature.tool.kind === 'face') {
    const { face, offsetMm, tiltUDeg = 0, tiltVDeg = 0 } = feature.tool;
    const match = featureFaces?.get(face.featureId)?.find((f) => f.role === face.role);
    if (!match) throw new KernelError('not-found', FAKE_SPLIT_FACE_MISSING_MESSAGE, feature.id);
    if (Math.abs(tiltUDeg) >= 1e-6 || Math.abs(tiltVDeg) >= 1e-6) {
      const frame = computeSplitPlaneFrame(
        faceSplitPlaneBasis(match.plane),
        offsetMm,
        tiltUDeg,
        tiltVDeg,
      );
      return splitBoxByTiltedPlane(source, feature, frame, cacheKey);
    }
    const { axis, sign } = dominantAxis(match.plane.normal);
    const cut = match.plane.originMm[axis] + sign * offsetMm;
    return splitBoxAlongAxis(source, feature, axis, cut, sign, cacheKey);
  }
  const { plane, offsetMm, tiltUDeg = 0, tiltVDeg = 0 } = feature.tool;
  if (Math.abs(tiltUDeg) >= 1e-6 || Math.abs(tiltVDeg) >= 1e-6) {
    const frame = computeSplitPlaneFrame(baseSplitPlaneBasis(plane), offsetMm, tiltUDeg, tiltVDeg);
    return splitBoxByTiltedPlane(source, feature, frame, cacheKey);
  }
  return splitBoxAlongAxis(source, feature, planeAxis(plane), offsetMm, 1, cacheKey);
}

/** Deterministic FakeKernel split replay matching `solidSplit.ts` plane, face, and body rules. */
export function applyFakeSplit(
  feature: SplitFeature,
  builtShapes: KernelShapeSummary[],
  cache: Map<string, KernelShapeSummary>,
  cacheKey: string,
  featureFaces?: ReadonlyMap<NodeId, readonly KernelTaggedFace[]>,
  profiles?: Readonly<Record<NodeId, KernelProfile2D>>,
): { readonly outputs: readonly KernelShapeSummary[]; readonly cached: boolean } {
  if (
    feature.tool.kind !== 'body' &&
    feature.tool.kind !== 'sketch' &&
    (!Number.isFinite(feature.tool.offsetMm) ||
      (feature.tool.tiltUDeg !== undefined && !Number.isFinite(feature.tool.tiltUDeg)) ||
      (feature.tool.tiltVDeg !== undefined && !Number.isFinite(feature.tool.tiltVDeg)))
  ) {
    throw new KernelError('invalid-input', 'Split offset and tilt must be finite.', feature.id);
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
  const sides = resolveSplitSides(feature, source, builtShapes, cacheKey, featureFaces, profiles);
  cache.set(`${cacheKey}:A`, sides.a);
  cache.set(`${cacheKey}:B`, sides.b);
  const outputs =
    feature.keep === 'both' ? [sides.a, sides.b] : feature.keep === 'a' ? [sides.a] : [sides.b];
  builtShapes.splice(targetIndex, 1, ...outputs);
  return { outputs, cached: false };
}
