import type { HoleFeature, NodeId } from '@3da/core';
import type { VolumeSanityCheck } from '../api/types';
import type {
  BoundingBoxMm,
  KernelFacePlane,
  KernelShapeSummary,
  KernelTaggedFace,
} from '../protocol/types';
import { hashFeatureInput, isSolidMove, movedShapeIndexes } from '../rebuild/helpers';
import {
  computeEffectiveHoleDepthMm,
  estimateSingleHoleVolumeMm3,
  holePointWorld,
  resolveHoleFaceAndTarget,
  shiftFeatureFacesForMove,
  validateHoleFeature,
} from '../rebuild/holeHelpers';
import type { FeatureRebuildReport } from '../protocol/types';
import { applyFakeMove, runVolumeCheck } from './featureShapes';
import type { MoveFeature } from '@3da/core';

function pointNearTargetBox(
  entryMm: { readonly x: number; readonly y: number; readonly z: number },
  bbox: BoundingBoxMm,
  radiusMm: number,
  plane: KernelFacePlane,
): boolean {
  const tolX = Math.abs(plane.normal.x) > 0.9 ? 1e-2 : radiusMm;
  const tolY = Math.abs(plane.normal.y) > 0.9 ? 1e-2 : radiusMm;
  const tolZ = Math.abs(plane.normal.z) > 0.9 ? 1e-2 : radiusMm;
  return (
    entryMm.x >= bbox.min.x - tolX &&
    entryMm.x <= bbox.max.x + tolX &&
    entryMm.y >= bbox.min.y - tolY &&
    entryMm.y <= bbox.max.y + tolY &&
    entryMm.z >= bbox.min.z - tolZ &&
    entryMm.z <= bbox.max.z + tolZ
  );
}

function throughDepthAlongNormal(bbox: BoundingBoxMm, plane: KernelFacePlane): number {
  const spanX = bbox.max.x - bbox.min.x;
  const spanY = bbox.max.y - bbox.min.y;
  const spanZ = bbox.max.z - bbox.min.z;
  return (
    Math.abs(plane.normal.x) * spanX +
    Math.abs(plane.normal.y) * spanY +
    Math.abs(plane.normal.z) * spanZ
  );
}

/** FakeKernel mirror of `applySolidHole`: validates face ref, estimates removed volume, keeps target body id. */
export function applyFakeHole(
  feature: HoleFeature,
  cacheKey: string,
  builtShapes: readonly KernelShapeSummary[],
  featureFaces: ReadonlyMap<NodeId, readonly KernelTaggedFace[]>,
  lineage: ReadonlyMap<NodeId, ReadonlySet<NodeId>>,
  volumeCheck: VolumeSanityCheck,
): { readonly shape: KernelShapeSummary; readonly targetIndex: number } {
  validateHoleFeature(feature);
  const { facePlane, targetIndex, target } = resolveHoleFaceAndTarget(
    feature,
    builtShapes,
    featureFaces,
    lineage,
  );
  const spanNormal = throughDepthAlongNormal(target.boundingBoxMm, facePlane);
  const effectiveDepth =
    feature.depth === 'through'
      ? Math.max(spanNormal, 1e-3)
      : Math.min(feature.depth, computeEffectiveHoleDepthMm(feature, target.boundingBoxMm));
  const outerRadius =
    feature.holeType === 'counterbore' || feature.holeType === 'counterdrill'
      ? (feature.counterboreDiameterMm ?? feature.diameterMm) / 2
      : feature.holeType === 'countersink'
        ? (feature.countersinkDiameterMm ?? feature.diameterMm) / 2
        : feature.diameterMm / 2;

  let removed = 0;
  let hits = 0;
  for (const pt of feature.pointsMm) {
    const frame = holePointWorld(facePlane, pt);
    if (pointNearTargetBox(frame.entryMm, target.boundingBoxMm, outerRadius, facePlane)) {
      hits += 1;
      removed += estimateSingleHoleVolumeMm3(feature, effectiveDepth);
    }
  }
  const volumeAfter = hits === 0 ? target.volumeMm3 : Math.max(0, target.volumeMm3 - removed);
  runVolumeCheck(
    volumeCheck,
    {
      op: 'boolean',
      booleanOp: 'cut',
      featureId: feature.id,
      volumeBeforeMm3: target.volumeMm3,
      volumeAfterMm3: volumeAfter,
    },
    feature.id,
  );
  const extraFacesPerHole =
    feature.holeType === 'simple' ? 1 : feature.holeType === 'counterdrill' ? 3 : 2;
  const shape: KernelShapeSummary = {
    handleId: `fake-hole-${feature.id}-${cacheKey.slice(-8)}`,
    featureId: target.featureId,
    volumeMm3: volumeAfter,
    boundingBoxMm: target.boundingBoxMm,
    faceCount: target.faceCount + hits * extraFacesPerHole,
    edgeCount: target.edgeCount + hits * 2 * extraFacesPerHole,
    ...(target.faces ? { faces: target.faces } : {}),
  };
  return { shape, targetIndex };
}

/** Rebuilds or reuses a cached HoleFeature in FakeKernel. */
export function rebuildFakeHoleFeature(args: {
  readonly feature: HoleFeature;
  readonly builtShapes: KernelShapeSummary[];
  readonly rebuildCache: Map<string, KernelShapeSummary>;
  readonly featureFaces: Map<NodeId, readonly KernelTaggedFace[]>;
  readonly lineage: Map<NodeId, Set<NodeId>>;
  readonly volumeCheck: VolumeSanityCheck;
  readonly prevHash: string;
}): { readonly report: FeatureRebuildReport; readonly cacheKey: string } {
  const { feature, builtShapes, rebuildCache, featureFaces, lineage, volumeCheck, prevHash } = args;
  const cacheKey = `${feature.id}:${hashFeatureInput(feature, undefined, prevHash)}`;
  const cachedShape = rebuildCache.get(cacheKey);
  if (cachedShape) {
    const { targetIndex } = resolveHoleFaceAndTarget(feature, builtShapes, featureFaces, lineage);
    builtShapes[targetIndex] = cachedShape;
    return {
      cacheKey,
      report: {
        featureId: feature.id,
        status: 'ok',
        skipped: false,
        cached: true,
        handleId: cachedShape.handleId,
        volumeMm3: cachedShape.volumeMm3,
      },
    };
  }
  const applied = applyFakeHole(feature, cacheKey, builtShapes, featureFaces, lineage, volumeCheck);
  rebuildCache.set(cacheKey, applied.shape);
  builtShapes[applied.targetIndex] = applied.shape;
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

/** Replays a Move feature in FakeKernel while keeping tagged face origins shifted. */
export function rebuildFakeMoveFeature(args: {
  readonly feature: MoveFeature;
  readonly builtShapes: KernelShapeSummary[];
  readonly rebuildCache: Map<string, KernelShapeSummary>;
  readonly featureFaces: Map<NodeId, readonly KernelTaggedFace[]>;
  readonly lineage: Map<NodeId, Set<NodeId>>;
  readonly prevHash: string;
}): { readonly report: FeatureRebuildReport; readonly cacheKey: string } {
  const { feature, builtShapes, rebuildCache, featureFaces, lineage, prevHash } = args;
  const cacheKey = `${feature.id}:${hashFeatureInput(feature, undefined, prevHash)}`;
  if (isSolidMove(feature)) {
    for (const idx of movedShapeIndexes(feature, builtShapes)) {
      const src = builtShapes[idx];
      if (src?.featureId) {
        const pivotMm = feature.pivotMm
          ? { ...feature.pivotMm }
          : {
              x: (src.boundingBoxMm.min.x + src.boundingBoxMm.max.x) / 2,
              y: (src.boundingBoxMm.min.y + src.boundingBoxMm.max.y) / 2,
              z: (src.boundingBoxMm.min.z + src.boundingBoxMm.max.z) / 2,
            };
        shiftFeatureFacesForMove(
          featureFaces,
          lineage,
          src.featureId,
          feature.deltaMm,
          pivotMm,
          feature.rotationDeg,
          feature.scale,
        );
      }
    }
  }
  const moved = isSolidMove(feature)
    ? applyFakeMove(feature, builtShapes, rebuildCache, cacheKey)
    : 0;
  return {
    cacheKey,
    report: {
      featureId: feature.id,
      status: 'ok',
      skipped: moved === 0,
      cached: false,
      handleId: null,
      volumeMm3: null,
    },
  };
}
