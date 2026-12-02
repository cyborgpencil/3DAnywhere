import type { CutFeature, ExtrudeFeature, MoveFeature, NodeId, Vec3Mm } from '@3da/core';
import { KernelError, type VolumeCheckContext, type VolumeSanityCheck } from '../api/types';
import type { KernelHandleId, KernelProfile2D, KernelShapeSummary } from '../protocol/types';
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
): KernelShapeSummary {
  const handleId = `fake-rebuild-${feature.id}-${cacheKey.slice(-8)}`;
  const toolBox = computeExtrudeBox({
    profile,
    distanceMm: feature.distanceMm,
    direction: feature.direction,
    featureId: feature.id,
  });
  if (feature.kind === 'extrude' && profile.surface === true) {
    // Open-sketch extrude at 0 mm thickness: a surface with no volume.
    return {
      ...summarizeBox(handleId, feature.id, toolBox),
      volumeMm3: 0,
      faceCount: 1,
      edgeCount: 4,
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
    return summarizeBox(handleId, feature.id, toolBox);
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
  return {
    handleId,
    featureId: feature.id,
    volumeMm3: cutResult.volumeMm3,
    boundingBoxMm: cutResult.boundingBoxMm,
    faceCount: target.faceCount + 4,
    edgeCount: target.edgeCount + 8,
  };
}

/** Translates a fake shape summary's bounding box by deltaMm while preserving its source featureId. */
export function translateFakeShape(
  target: KernelShapeSummary,
  deltaMm: Vec3Mm,
  handleId: KernelHandleId,
): KernelShapeSummary {
  const { min, max } = target.boundingBoxMm;
  return {
    ...target,
    handleId,
    boundingBoxMm: {
      min: { x: min.x + deltaMm.x, y: min.y + deltaMm.y, z: min.z + deltaMm.z },
      max: { x: max.x + deltaMm.x, y: max.y + deltaMm.y, z: max.z + deltaMm.z },
    },
  };
}

/** Applies a MoveFeature onto matching fake shapes in-place. */
export function applyFakeMoveFeature(
  feature: MoveFeature,
  builtShapes: KernelShapeSummary[],
  rebuildCache: Map<string, KernelShapeSummary>,
  nextHash: string,
): { readonly lastShape: KernelShapeSummary | null; readonly allCached: boolean } {
  const indices: number[] = [];
  if (feature.targetBodyIds.length === 0) {
    if (builtShapes.length > 0) indices.push(builtShapes.length - 1);
  } else {
    for (let i = 0; i < builtShapes.length; i += 1) {
      const s = builtShapes[i];
      if (
        s &&
        (feature.targetBodyIds.includes(s.handleId) ||
          (s.featureId !== null && feature.targetBodyIds.includes(s.featureId)))
      ) {
        indices.push(i);
      }
    }
  }
  if (indices.length === 0) {
    throw new KernelError(
      'not-found',
      `Move feature "${feature.id}" has no target body.`,
      feature.id,
    );
  }
  let allCached = true;
  let lastShape: KernelShapeSummary | null = null;
  for (const idx of indices) {
    const target = builtShapes[idx];
    if (!target) continue;
    const key = `${nextHash}:${target.handleId}`;
    const cached = rebuildCache.get(key);
    const next =
      cached ??
      translateFakeShape(target, feature.deltaMm, `fake-move-${feature.id}-${key.slice(-8)}`);
    if (!cached) {
      allCached = false;
      rebuildCache.set(key, next);
    }
    builtShapes[idx] = next;
    lastShape = next;
  }
  return { lastShape, allCached };
}
