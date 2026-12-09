import { measureVolume, Plane, type Shape3D } from 'replicad';
import {
  baseSplitPlaneBasis,
  computeSplitPlaneFrame,
  faceSplitPlaneBasis,
  type NodeId,
  type SplitFeature,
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
import { createExtrudedSolid } from './solidGeometry';
import { requireShape, summarizeShape, type SolidSession } from './solidSession';

const MIN_SPLIT_VOLUME_MM3 = 1e-6;
export const SPLIT_MISS_MESSAGE = 'plane does not cross the body';
export const SPLIT_BODY_MISS_MESSAGE = 'tool body does not cross the body';
export const SPLIT_SKETCH_MISS_MESSAGE = 'sketch profile does not cross the body';
export const SPLIT_FACE_MISSING_MESSAGE = 'Split face no longer exists.';

function asTuple(v: Vec3 | Vec3Mm): [number, number, number] {
  return [v.x, v.y, v.z];
}

function createBaseSplitPlane(
  tool: Extract<SplitFeature['tool'], { readonly kind: 'plane' }>,
): Plane {
  const frame = computeSplitPlaneFrame(
    baseSplitPlaneBasis(tool.plane),
    tool.offsetMm,
    tool.tiltUDeg ?? 0,
    tool.tiltVDeg ?? 0,
  );
  return new Plane(asTuple(frame.originMm), asTuple(frame.xAxis), asTuple(frame.normal));
}

function createTaggedFacePlane(
  feature: SplitFeature,
  tool: Extract<SplitFeature['tool'], { readonly kind: 'face' }>,
  featureFaces: ReadonlyMap<NodeId, readonly KernelTaggedFace[]> | undefined,
): Plane {
  const tagged = featureFaces?.get(tool.face.featureId);
  const match = tagged?.find((f) => f.role === tool.face.role);
  if (!match) {
    throw new KernelError('not-found', SPLIT_FACE_MISSING_MESSAGE, feature.id);
  }
  const frame = computeSplitPlaneFrame(
    faceSplitPlaneBasis(match.plane),
    tool.offsetMm,
    tool.tiltUDeg ?? 0,
    tool.tiltVDeg ?? 0,
  );
  return new Plane(asTuple(frame.originMm), asTuple(frame.xAxis), asTuple(frame.normal));
}

function splitByPlaneOrFace(
  shape: Shape3D,
  plane: Plane,
  offsetMm: number,
  featureId: NodeId,
): { readonly pos: Shape3D; readonly neg: Shape3D } {
  const res = (() => {
    try {
      return shape.split(plane, offsetMm);
    } finally {
      plane.delete();
    }
  })();
  res.on?.delete();
  const pos = res.positive;
  const neg = res.negative;
  if (
    pos === null ||
    neg === null ||
    measureVolume(pos) <= MIN_SPLIT_VOLUME_MM3 ||
    measureVolume(neg) <= MIN_SPLIT_VOLUME_MM3
  ) {
    pos?.delete();
    neg?.delete();
    throw new KernelError('invalid-input', SPLIT_MISS_MESSAGE, featureId);
  }
  return { pos, neg };
}

function splitByBodyShape(
  session: SolidSession,
  shape: Shape3D,
  feature: SplitFeature,
  toolBodyId: NodeId,
  built: readonly KernelShapeSummary[],
): { readonly pos: Shape3D; readonly neg: Shape3D } {
  if (toolBodyId === feature.bodyId) {
    throw new KernelError(
      'invalid-input',
      'Tool body must be different from target body.',
      feature.id,
    );
  }
  const toolSummary = built.find((s) => s.featureId === toolBodyId || s.handleId === toolBodyId);
  if (toolSummary === undefined || toolSummary.volumeMm3 <= MIN_SPLIT_VOLUME_MM3) {
    throw new KernelError('not-found', `Cutting body "${toolBodyId}" not found.`, feature.id);
  }
  const toolShape = requireShape(session, toolSummary.handleId, 'as splitting body');
  let outside: Shape3D | null = null;
  let inside: Shape3D | null = null;
  try {
    outside = shape.cut(toolShape);
    inside = shape.intersect(toolShape);
    if (
      measureVolume(outside) <= MIN_SPLIT_VOLUME_MM3 ||
      measureVolume(inside) <= MIN_SPLIT_VOLUME_MM3
    ) {
      outside.delete();
      inside.delete();
      throw new KernelError('invalid-input', SPLIT_BODY_MISS_MESSAGE, feature.id);
    }
    return { pos: outside, neg: inside };
  } catch (error) {
    outside?.delete();
    inside?.delete();
    if (error instanceof KernelError) throw error;
    throw new KernelError('invalid-input', SPLIT_BODY_MISS_MESSAGE, feature.id);
  }
}

function splitBySketchProfile(
  shape: Shape3D,
  sourceBox: BoundingBoxMm,
  feature: SplitFeature,
  profile: KernelProfile2D | undefined,
): { readonly pos: Shape3D; readonly neg: Shape3D } {
  if (!profile || !profile.closed || (profile.loopsMm?.length ?? 0) === 0) {
    throw new KernelError('not-found', 'Split sketch has no closed profile.', feature.id);
  }
  const dx = sourceBox.max.x - sourceBox.min.x;
  const dy = sourceBox.max.y - sourceBox.min.y;
  const dz = sourceBox.max.z - sourceBox.min.z;
  const spanMm = Math.max(100, 2 * Math.hypot(dx, dy, dz) + 20);
  const toolShape = createExtrudedSolid({
    profile,
    distanceMm: spanMm,
    direction: 'symmetric',
    featureId: feature.id,
  });
  let outside: Shape3D | null = null;
  let inside: Shape3D | null = null;
  try {
    outside = shape.cut(toolShape);
    inside = shape.intersect(toolShape);
    if (
      measureVolume(outside) <= MIN_SPLIT_VOLUME_MM3 ||
      measureVolume(inside) <= MIN_SPLIT_VOLUME_MM3
    ) {
      outside.delete();
      inside.delete();
      throw new KernelError('invalid-input', SPLIT_SKETCH_MISS_MESSAGE, feature.id);
    }
    return { pos: outside, neg: inside };
  } catch (error) {
    outside?.delete();
    inside?.delete();
    if (error instanceof KernelError) throw error;
    throw new KernelError('invalid-input', SPLIT_SKETCH_MISS_MESSAGE, feature.id);
  } finally {
    toolShape.delete();
  }
}

function cachedSplitOutputs(
  session: SolidSession,
  feature: SplitFeature,
  splitKey: string,
): KernelShapeSummary[] | null {
  const cachedA = session.rebuildCache.get(`${splitKey}:A`);
  const cachedB = session.rebuildCache.get(`${splitKey}:B`);
  const hasA = cachedA !== undefined && session.shapes.has(cachedA.handleId);
  const hasB = cachedB !== undefined && session.shapes.has(cachedB.handleId);
  if (feature.keep === 'both') {
    return hasA && hasB ? [cachedA.summary, cachedB.summary] : null;
  }
  if (feature.keep === 'a') {
    return hasA ? [cachedA.summary] : null;
  }
  return hasB ? [cachedB.summary] : null;
}

function storeSplitPiece(
  session: SolidSession,
  piece: Shape3D,
  bodyId: string,
  cacheKey: string,
): KernelShapeSummary {
  const summary = summarizeShape(session, piece, bodyId);
  session.rebuildCache.set(cacheKey, { handleId: summary.handleId, summary });
  return summary;
}

function commitSplitPieces(
  session: SolidSession,
  feature: SplitFeature,
  splitKey: string,
  pos: Shape3D,
  neg: Shape3D,
): KernelShapeSummary[] {
  if (feature.keep === 'both') {
    return [
      storeSplitPiece(session, pos, `${feature.id}.A`, `${splitKey}:A`),
      storeSplitPiece(session, neg, `${feature.id}.B`, `${splitKey}:B`),
    ];
  }
  if (feature.keep === 'a') {
    neg.delete();
    return [storeSplitPiece(session, pos, `${feature.id}.A`, `${splitKey}:A`)];
  }
  pos.delete();
  return [storeSplitPiece(session, neg, `${feature.id}.B`, `${splitKey}:B`)];
}

/**
 * Splits a solid by a base plane + offset, tagged planar face + offset, or cutting body in the OCCT worker rebuild.
 * For Plane/Face: Side A is positive normal (`<id>.A`), Side B is negative (`<id>.B`).
 * For Body: Side A is outside the tool (`<id>.A`), Side B is inside the tool (`<id>.B`).
 */
export function applySolidSplit(
  session: SolidSession,
  feature: SplitFeature,
  built: KernelShapeSummary[],
  splitKey: string,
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
  const targetIndex = built.findIndex(
    (s) => s.featureId === feature.bodyId || s.handleId === feature.bodyId,
  );
  if (targetIndex < 0) {
    throw new KernelError('not-found', `Split body "${feature.bodyId}" not found.`, feature.id);
  }
  const cached = cachedSplitOutputs(session, feature, splitKey);
  if (cached !== null) {
    built.splice(targetIndex, 1, ...cached);
    return { outputs: cached, cached: true };
  }
  const source = built[targetIndex];
  if (source === undefined || source.volumeMm3 <= MIN_SPLIT_VOLUME_MM3) {
    throw new KernelError('invalid-input', SPLIT_MISS_MESSAGE, feature.id);
  }
  const shape = requireShape(session, source.handleId, 'to split');
  const pieces =
    feature.tool.kind === 'body'
      ? splitByBodyShape(session, shape, feature, feature.tool.toolBodyId, built)
      : feature.tool.kind === 'sketch'
        ? splitBySketchProfile(
            shape,
            source.boundingBoxMm,
            feature,
            profiles?.[feature.tool.sketchId],
          )
        : feature.tool.kind === 'face'
          ? splitByPlaneOrFace(
              shape,
              createTaggedFacePlane(feature, feature.tool, featureFaces),
              0,
              feature.id,
            )
          : splitByPlaneOrFace(shape, createBaseSplitPlane(feature.tool), 0, feature.id);
  const outputs = commitSplitPieces(session, feature, splitKey, pieces.pos, pieces.neg);
  built.splice(targetIndex, 1, ...outputs);
  return { outputs, cached: false };
}
