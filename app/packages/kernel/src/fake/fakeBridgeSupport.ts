import { MIN_BRIDGE_LENGTH_MM, type BridgeFeature, type NodeId, type Vec3Mm } from '@3da/core';
import { JOIN_END_EXTENSION_MM } from '../rebuild/bridgeFrame';
import {
  castBridgeSupportRay,
  isPointInExpandedBox,
  supportDirectionVector,
} from '../rebuild/bridgeRayCast';
import type {
  BridgeRayHitInfo,
  BridgeSelfIntersectionInfo,
  KernelBridgePoint,
  KernelProfile2D,
  KernelShapeSummary,
} from '../protocol/types';
import { tessellateBox } from './geometry';

export function findFakeTouchingBodyIds(
  builtShapes: readonly KernelShapeSummary[],
  point: Vec3Mm,
): NodeId[] {
  const out: NodeId[] = [];
  for (const body of builtShapes) {
    if (!isPointInExpandedBox(point, body.boundingBoxMm)) continue;
    const id = body.featureId ?? body.handleId;
    if (!out.includes(id)) out.push(id);
  }
  return out;
}

export function profileAreaMm2(
  feature: BridgeFeature,
  customProfile: KernelProfile2D | undefined,
): number {
  if (feature.profile.kind === 'rect') {
    return feature.profile.widthMm * feature.profile.thicknessMm;
  }
  if (feature.profile.kind === 'round') {
    return Math.PI * (feature.profile.diameterMm * 0.5) ** 2;
  }
  return Math.max(10, customProfile?.areaMm2 ?? 50);
}

export function castFakeSupportRay(
  feature: BridgeFeature,
  ptA: KernelBridgePoint,
  builtShapes: readonly KernelShapeSummary[],
  lineage: ReadonlyMap<NodeId, ReadonlySet<NodeId>>,
): {
  readonly hit: BridgeRayHitInfo | null;
  readonly selfIntersection: BridgeSelfIntersectionInfo | null;
} {
  const dirVec = supportDirectionVector(feature.direction ?? '-z');
  const preferredId = ptA.ownerBodyId ?? feature.targetBodyIds?.[0];
  const preferred = preferredId
    ? builtShapes.find(
        (s) =>
          s.handleId === preferredId ||
          s.featureId === preferredId ||
          (s.featureId !== null && (lineage.get(s.featureId)?.has(preferredId) ?? false)),
      )
    : undefined;
  const candidates = preferred ? [preferred] : builtShapes;
  let bestHit: BridgeRayHitInfo | null = null;
  let bestSelf: BridgeSelfIntersectionInfo | null = null;
  for (const body of candidates) {
    const mesh = tessellateBox(body.handleId, body.boundingBoxMm, 'preview');
    const res = castBridgeSupportRay(
      ptA.pointMm,
      dirVec,
      { positions: mesh.positionsMm, indices: mesh.indices, normals: mesh.normals },
      body.featureId ?? preferredId ?? null,
    );
    if (res.hit && (!bestHit || res.hit.distanceMm < bestHit.distanceMm)) bestHit = res.hit;
    if (res.selfIntersection && (!bestSelf || res.selfIntersection.lengthMm > bestSelf.lengthMm)) {
      bestSelf = res.selfIntersection;
    }
  }
  return { hit: bestHit, selfIntersection: bestSelf };
}

export function fakeSupportMetrics(
  feature: BridgeFeature,
  ptA: KernelBridgePoint,
  hit: BridgeRayHitInfo,
  customProfile: KernelProfile2D | undefined,
) {
  const dir = supportDirectionVector(feature.direction ?? '-z');
  const gap = Math.max(0, feature.breakawayGapMm ?? 0);
  const effectiveLen = hit.distanceMm - gap;
  const startExt =
    feature.operation === 'join' ? Math.min(JOIN_END_EXTENSION_MM, effectiveLen * 0.25) : 0;
  const endExt =
    feature.operation === 'join' && gap === 0
      ? Math.min(JOIN_END_EXTENSION_MM, effectiveLen * 0.25)
      : 0;
  const span = effectiveLen + startExt + endExt;
  const area = profileAreaMm2(feature, customProfile);
  const contactEnd = feature.contactEnd ?? 'none';
  let bridgeVol = area * span;
  if (contactEnd === 'taper') {
    bridgeVol = (7 / 12) * area * span;
  } else if (contactEnd === 'foot') {
    const footH = Math.min(Math.max(2, Math.sqrt(area) * 0.4), effectiveLen * 0.3);
    bridgeVol = area * span + 1.25 * area * (footH + endExt);
  }
  const endPt = {
    x: ptA.pointMm.x + dir.x * effectiveLen,
    y: ptA.pointMm.y + dir.y * effectiveLen,
    z: ptA.pointMm.z + dir.z * effectiveLen,
  };
  const half =
    feature.profile.kind === 'rect'
      ? Math.max(feature.profile.widthMm, feature.profile.thicknessMm) * 0.5
      : 5;
  const padX = Math.abs(dir.x) > 0.5 ? 0 : half;
  const padY = Math.abs(dir.y) > 0.5 ? 0 : half;
  const padZ = Math.abs(dir.z) > 0.5 ? 0 : half;
  if (effectiveLen < MIN_BRIDGE_LENGTH_MM) {
    throw new Error('Support length too short.');
  }
  return {
    bridgeVol,
    minPt: {
      x: Math.min(ptA.pointMm.x, endPt.x) - padX,
      y: Math.min(ptA.pointMm.y, endPt.y) - padY,
      z: Math.min(ptA.pointMm.z, endPt.z) - padZ,
    },
    maxPt: {
      x: Math.max(ptA.pointMm.x, endPt.x) + padX,
      y: Math.max(ptA.pointMm.y, endPt.y) + padY,
      z: Math.max(ptA.pointMm.z, endPt.z) + padZ,
    },
  };
}
