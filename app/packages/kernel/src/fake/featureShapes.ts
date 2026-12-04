import type { CutFeature, ExtrudeFeature, MoveFeature, NodeId } from '@3da/core';
import { KernelError, type VolumeCheckContext, type VolumeSanityCheck } from '../api/types';
import type {
  KernelHandleId,
  KernelProfile2D,
  KernelShapeSummary,
  KernelTaggedFace,
} from '../protocol/types';
import { extractTaggedFaces, translateFaceInfos } from '../rebuild/faceTagging';
import { movedShapeIndexes } from '../rebuild/helpers';
import { buildFakeExtrudeFaces } from './faceGeometry';
import { computeBooleanBox, computeExtrudeBox } from './geometry';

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
  feature: ExtrudeFeature | CutFeature,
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

function resolveCutTarget(
  feature: CutFeature,
  builtShapes: readonly KernelShapeSummary[],
  liveShapes: ReadonlyMap<KernelHandleId, KernelShapeSummary>,
): KernelShapeSummary {
  for (const targetId of feature.targetBodyIds) {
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
      `Cut feature "${feature.id}" has no target body.`,
      feature.id,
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

export function buildFeatureShape(
  feature: ExtrudeFeature | CutFeature,
  profile: KernelProfile2D,
  cacheKey: string,
  builtShapes: readonly KernelShapeSummary[],
  state: FeatureShapeState,
): {
  readonly shape: KernelShapeSummary;
  readonly taggedFaces?: readonly KernelTaggedFace[] | undefined;
} {
  const handleId = `fake-rebuild-${feature.id}-${cacheKey.slice(-8)}`;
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
    return {
      shape: { ...summarizeBox(handleId, feature.id, toolBox), faces },
      taggedFaces: extractTaggedFaces(faces),
    };
  }

  const target = resolveCutTarget(feature, builtShapes, state.shapes);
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
  return {
    shape: {
      handleId,
      featureId: feature.id,
      volumeMm3: cutResult.volumeMm3,
      boundingBoxMm: cutResult.boundingBoxMm,
      faceCount: target.faceCount + 4,
      edgeCount: target.edgeCount + 8,
      ...(target.faces ? { faces: target.faces } : {}),
    },
    taggedFaces: extractTaggedFaces(cutFaces),
  };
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
  const { x, y, z } = feature.deltaMm;
  for (const index of indexes) {
    const source = builtShapes[index];
    if (source === undefined) continue;
    const key = `${cacheKey}>${source.handleId}`;
    const { min, max } = source.boundingBoxMm;
    const movedFaces = translateFaceInfos(source.faces, feature.deltaMm);
    const moved: KernelShapeSummary = cache.get(key) ?? {
      ...source,
      handleId: `fake-move-${feature.id}-${source.handleId}`,
      boundingBoxMm: {
        min: { x: min.x + x, y: min.y + y, z: min.z + z },
        max: { x: max.x + x, y: max.y + y, z: max.z + z },
      },
      ...(movedFaces ? { faces: movedFaces } : {}),
    };
    cache.set(key, moved);
    builtShapes[index] = moved;
  }
  return indexes.length;
}
