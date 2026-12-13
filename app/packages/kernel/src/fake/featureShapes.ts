import type {
  ExtrudeDirection,
  FilletFeature,
  GeometryFeature,
  MoveFeature,
  NodeId,
  Vec3Mm,
} from '@3da/core';
import { KernelError, type VolumeCheckContext, type VolumeSanityCheck } from '../api/types';
import type {
  KernelEdgeInfo,
  KernelHandleId,
  KernelProfile2D,
  KernelShapeSummary,
  KernelTaggedFace,
} from '../protocol/types';
import { edgeRefKey, findEdgeInfoByRef } from '../rebuild/edgeTagging';
import {
  extractTaggedFaces,
  transformBoundingBoxEulerDeg,
  transformFaceInfos,
} from '../rebuild/faceTagging';
import { movedShapeIndexes } from '../rebuild/helpers';
import { buildFakeBoxEdges, buildFakeExtrudeFaces } from './faceGeometry';
import { computeBooleanBox, computeExtrudeBox } from './geometry';
import { buildFakeRevolveShape } from './revolveShape';

/** The parts of the fake kernel state that building one feature shape needs. */
export type FeatureShapeState = {
  readonly shapes: ReadonlyMap<KernelHandleId, KernelShapeSummary>;
  readonly volumeCheck: VolumeSanityCheck;
};

export function runVolumeCheck(
  checker: VolumeSanityCheck,
  ctx: VolumeCheckContext,
  featureId?: NodeId,
): void {
  const result = checker(ctx);
  if (!result.ok) {
    throw new KernelError('volume-check-failed', result.reason, featureId);
  }
}

export function getRequiredProfile(
  profiles: Readonly<Record<NodeId, KernelProfile2D>>,
  feature: GeometryFeature,
): KernelProfile2D {
  const key = feature.profileId ?? feature.sketchId;
  const profile = profiles[key] ?? profiles[feature.sketchId];
  if (!profile) {
    throw new KernelError(
      'not-found',
      `Profile "${key}" not found for feature "${feature.id}".`,
      feature.id,
    );
  }
  return profile;
}

function resolveTargetBody(
  targetBodyIds: readonly NodeId[],
  featureId: NodeId,
  opLabel: string,
  builtShapes: readonly KernelShapeSummary[],
  liveShapes: ReadonlyMap<KernelHandleId, KernelShapeSummary>,
): KernelShapeSummary {
  for (const targetId of targetBodyIds) {
    const inBuilt = builtShapes.find((s) => s.handleId === targetId || s.featureId === targetId);
    if (inBuilt) {
      return inBuilt;
    }
    const inLive = liveShapes.get(targetId);
    if (inLive) {
      return inLive;
    }
  }
  const latest = builtShapes[builtShapes.length - 1];
  if (!latest) {
    throw new KernelError(
      'not-found',
      `${opLabel} feature "${featureId}" has no target body.`,
      featureId,
    );
  }
  return latest;
}

function summarizeBox(
  handleId: KernelHandleId,
  featureId: NodeId,
  box: ReturnType<typeof computeExtrudeBox>,
): KernelShapeSummary {
  return {
    handleId,
    featureId,
    volumeMm3: box.volumeMm3,
    boundingBoxMm: box.boundingBoxMm,
    faceCount: box.faceCount,
    edgeCount: box.edgeCount,
  };
}

function buildFakeCutShape(
  feature: Extract<GeometryFeature, { readonly kind: 'cut' }>,
  toolReq: {
    readonly profile: KernelProfile2D;
    readonly distanceMm: number;
    readonly direction: ExtrudeDirection;
    readonly featureId: NodeId;
    readonly planeOriginMm?: Vec3Mm | undefined;
  },
  toolBox: ReturnType<typeof computeExtrudeBox>,
  handleId: KernelHandleId,
  builtShapes: readonly KernelShapeSummary[],
  state: FeatureShapeState,
): {
  readonly shape: KernelShapeSummary;
  readonly taggedFaces?: readonly KernelTaggedFace[] | undefined;
} {
  const target = resolveTargetBody(
    feature.targetBodyIds,
    feature.id,
    'Cut',
    builtShapes,
    state.shapes,
  );
  const toolSummary = summarizeBox(`${handleId}-tool`, feature.id, toolBox);
  const cutResult = computeBooleanBox('cut', target, toolSummary);
  runVolumeCheck(
    state.volumeCheck,
    {
      op: 'boolean',
      booleanOp: 'cut',
      featureId: feature.id,
      volumeBeforeMm3: target.volumeMm3,
      volumeAfterMm3: cutResult.volumeMm3,
    },
    feature.id,
  );
  const cutFaces = buildFakeExtrudeFaces(toolReq, toolBox.boundingBoxMm, true);
  const faces = target.faces;
  const edges = faces ? buildFakeBoxEdges(faces, feature.id) : undefined;
  return {
    shape: {
      handleId,
      featureId: feature.id,
      volumeMm3: cutResult.volumeMm3,
      boundingBoxMm: cutResult.boundingBoxMm,
      faceCount: target.faceCount + 4,
      edgeCount: target.edgeCount + 8,
      ...(faces ? { faces } : {}),
      ...(edges ? { edges } : {}),
    },
    taggedFaces: extractTaggedFaces(cutFaces),
  };
}

function buildFakeExtrudeCombine(
  feature: Extract<GeometryFeature, { readonly kind: 'extrude' }>,
  toolReq: {
    readonly profile: KernelProfile2D;
    readonly distanceMm: number;
    readonly direction: ExtrudeDirection;
    readonly featureId: NodeId;
    readonly planeOriginMm?: Vec3Mm | undefined;
  },
  toolBox: ReturnType<typeof computeExtrudeBox>,
  handleId: KernelHandleId,
  builtShapes: readonly KernelShapeSummary[],
  state: FeatureShapeState,
) {
  const target = resolveTargetBody(
    feature.targetBodyIds ?? [],
    feature.id,
    feature.operation === 'intersect' ? 'Intersect' : 'Join',
    builtShapes,
    state.shapes,
  );
  const toolSummary = summarizeBox(`${handleId}-tool`, feature.id, toolBox);
  const boolKind = feature.operation === 'intersect' ? 'intersect' : 'union';
  const combined = computeBooleanBox(boolKind, target, toolSummary);
  runVolumeCheck(
    state.volumeCheck,
    {
      op: 'boolean',
      booleanOp: boolKind,
      featureId: feature.id,
      volumeBeforeMm3: target.volumeMm3,
      volumeAfterMm3: combined.volumeMm3,
    },
    feature.id,
  );
  const faces = buildFakeExtrudeFaces(toolReq, combined.boundingBoxMm, false);
  const edges = buildFakeBoxEdges(faces, target.featureId);
  return {
    shape: {
      handleId,
      featureId: target.featureId,
      volumeMm3: combined.volumeMm3,
      boundingBoxMm: combined.boundingBoxMm,
      faceCount: target.faceCount + faces.length,
      edgeCount: target.edgeCount + edges.length,
      faces,
      edges,
    },
    taggedFaces: extractTaggedFaces(faces),
  };
}

export function buildFeatureShape(
  feature: GeometryFeature,
  profile: KernelProfile2D,
  cacheKey: string,
  builtShapes: readonly KernelShapeSummary[],
  state: FeatureShapeState,
): {
  readonly shape: KernelShapeSummary;
  readonly taggedFaces?: readonly KernelTaggedFace[] | undefined;
} {
  const handleId = `fake-rebuild-${feature.id}-${cacheKey.slice(-8)}`;
  if (feature.kind === 'revolve') {
    return buildFakeRevolveShape(feature, profile, handleId, builtShapes, state, resolveTargetBody);
  }
  const toolReq = {
    profile,
    distanceMm: feature.distanceMm,
    direction: feature.direction,
    featureId: feature.id,
    ...(profile.planeOriginMm ? { planeOriginMm: profile.planeOriginMm } : {}),
  };
  const toolBox = computeExtrudeBox(toolReq);
  if (feature.kind === 'extrude' && profile.surface === true) {
    // Open-sketch extrude at 0 mm thickness: a surface with no volume.
    return {
      shape: {
        ...summarizeBox(handleId, feature.id, toolBox),
        volumeMm3: 0,
        faceCount: 1,
        edgeCount: 4,
      },
    };
  }
  if (feature.kind === 'extrude') {
    if (feature.operation === 'join' || feature.operation === 'intersect') {
      return buildFakeExtrudeCombine(feature, toolReq, toolBox, handleId, builtShapes, state);
    }
    runVolumeCheck(
      state.volumeCheck,
      {
        op: 'extrude',
        featureId: feature.id,
        volumeBeforeMm3: 0,
        volumeAfterMm3: toolBox.volumeMm3,
      },
      feature.id,
    );
    const faces = buildFakeExtrudeFaces(toolReq, toolBox.boundingBoxMm, false);
    const edges = buildFakeBoxEdges(faces, feature.id);
    return {
      shape: { ...summarizeBox(handleId, feature.id, toolBox), faces, edges },
      taggedFaces: extractTaggedFaces(faces),
    };
  }
  return buildFakeCutShape(feature, toolReq, toolBox, handleId, builtShapes, state);
}

/**
 * Replays a solid Move on the built shapes: each target is replaced by a copy translated by
 * `deltaMm` (same feature id, so later cuts and moves still find it). Returns how many moved.
 */
export function applyFakeMove(
  feature: MoveFeature,
  builtShapes: KernelShapeSummary[],
  cache: Map<string, KernelShapeSummary>,
  cacheKey: string,
): number {
  const indexes = movedShapeIndexes(feature, builtShapes);
  for (const index of indexes) {
    const source = builtShapes[index];
    if (source === undefined) continue;
    const key = `${cacheKey}>${source.handleId}`;
    const { min, max } = source.boundingBoxMm;
    const pivotMm: Vec3Mm = feature.pivotMm
      ? { ...feature.pivotMm }
      : {
          x: (min.x + max.x) / 2,
          y: (min.y + max.y) / 2,
          z: (min.z + max.z) / 2,
        };
    const movedFaces = transformFaceInfos(
      source.faces,
      feature.deltaMm,
      pivotMm,
      feature.rotationDeg,
      feature.scale,
    );
    const sc = feature.scale;
    const volMul = sc ? Math.abs(sc.x * sc.y * sc.z) : 1;
    const moved: KernelShapeSummary = cache.get(key) ?? {
      ...source,
      handleId: `fake-move-${feature.id}-${source.handleId}`,
      volumeMm3: source.volumeMm3 * volMul,
      boundingBoxMm: transformBoundingBoxEulerDeg(
        source.boundingBoxMm,
        feature.deltaMm,
        feature.rotationDeg,
        feature.scale,
        feature.pivotMm,
      ),
      ...(movedFaces ? { faces: movedFaces } : {}),
    };
    cache.set(key, moved);
    builtShapes[index] = moved;
  }
  return indexes.length;
}

function estimateFakeFilletReduction(
  feature: FilletFeature,
  edgeCount: number,
  source: KernelShapeSummary,
): number {
  const { min, max } = source.boundingBoxMm;
  const avgLen = (max.x - min.x + (max.y - min.y) + (max.z - min.z)) / 3;
  if (feature.mode === 'fillet') {
    const r = feature.radiusMm;
    return edgeCount * (1 - Math.PI / 4) * r * r * Math.max(1, avgLen);
  }
  const d1 = feature.distanceMm ?? feature.radiusMm;
  const cType = feature.chamferType ?? 'equal';
  const d2 =
    cType === 'two-distances'
      ? (feature.distance2Mm ?? d1)
      : cType === 'distance-angle'
        ? d1 * Math.tan(((feature.angleDeg ?? 45) * Math.PI) / 180)
        : d1;
  return edgeCount * 0.5 * d1 * d2 * Math.max(1, avgLen);
}

function resolveFakeFilletTargets(
  feature: FilletFeature,
  builtShapes: readonly KernelShapeSummary[],
): Map<number, Set<string>> {
  const byShape = new Map<number, Set<string>>();
  for (const ref of feature.edges) {
    let matchedIdx = -1;
    for (let i = 0; i < builtShapes.length; i += 1) {
      const shape = builtShapes[i];
      if (shape && findEdgeInfoByRef(shape.edges, ref)) {
        matchedIdx = i;
        break;
      }
    }
    if (matchedIdx < 0) {
      throw new KernelError(
        'not-found',
        `Edge reference (${ref.roleA} / ${ref.roleB}) no longer exists. Edit ${feature.name} to re-pick edges.`,
        feature.id,
      );
    }
    const set = byShape.get(matchedIdx) ?? new Set<string>();
    set.add(edgeRefKey(ref));
    byShape.set(matchedIdx, set);
  }
  return byShape;
}

/**
 * Replays a Fillet or Chamfer feature in FakeKernel, validating references and size limits
 * and returning the modified shape summary.
 */
export function applyFakeFillet(
  feature: FilletFeature,
  builtShapes: KernelShapeSummary[],
  cache: Map<string, KernelShapeSummary>,
  cacheKey: string,
): KernelShapeSummary {
  if (feature.edges.length === 0) {
    throw new KernelError('invalid-input', 'Select at least one edge first.', feature.id);
  }
  const effectiveSize =
    feature.mode === 'fillet' ? feature.radiusMm : (feature.distanceMm ?? feature.radiusMm);
  if (!Number.isFinite(effectiveSize) || effectiveSize <= 0) {
    throw new KernelError('invalid-input', 'Fillet/Chamfer size must be positive.', feature.id);
  }
  const byShape = resolveFakeFilletTargets(feature, builtShapes);
  let lastModified: KernelShapeSummary | undefined;
  for (const [idx, consumedKeys] of byShape) {
    const source = builtShapes[idx];
    if (!source) continue;
    const key = `${cacheKey}>${source.handleId}`;
    const cached = cache.get(key);
    if (cached) {
      builtShapes[idx] = cached;
      lastModified = cached;
      continue;
    }
    const { min, max } = source.boundingBoxMm;
    const minSpan = Math.min(max.x - min.x, max.y - min.y, max.z - min.z);
    if (effectiveSize >= minSpan / 2) {
      const label = feature.mode === 'chamfer' ? 'Chamfer' : 'Fillet';
      throw new KernelError(
        'rebuild-failed',
        `${label} failed — size may be too large for the selected edges.`,
        feature.id,
      );
    }
    const reduction = estimateFakeFilletReduction(feature, consumedKeys.size, source);
    const volumeMm3 = Math.max(1e-3, source.volumeMm3 - reduction);
    const nextEdges: KernelEdgeInfo[] = (source.edges ?? []).filter(
      (e) =>
        !(
          e.featureId !== undefined &&
          e.roleA !== undefined &&
          e.roleB !== undefined &&
          consumedKeys.has(edgeRefKey({ featureId: e.featureId, roleA: e.roleA, roleB: e.roleB }))
        ),
    );
    const modified: KernelShapeSummary = {
      ...source,
      handleId: `fake-fillet-${feature.id}-${source.handleId}`,
      volumeMm3,
      faceCount: source.faceCount + consumedKeys.size,
      edgeCount: source.edgeCount + consumedKeys.size * 2,
      edges: nextEdges,
    };
    cache.set(key, modified);
    builtShapes[idx] = modified;
    lastModified = modified;
  }
  if (!lastModified) {
    throw new KernelError('not-found', 'Fillet target solid not found.', feature.id);
  }
  return lastModified;
}
