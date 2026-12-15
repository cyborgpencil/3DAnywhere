import { MIN_BRIDGE_LENGTH_MM, type BridgeFeature, type NodeId, type Vec3Mm } from '@3da/core';
import { computeBridgeFrame, JOIN_END_EXTENSION_MM } from '../rebuild/bridgeFrame';
import { detectBridgeSegmentSelfIntersection } from '../rebuild/bridgeRayCast';
import { KernelError } from '../api/types';
import {
  castFakeSupportRay,
  fakeSupportMetrics,
  findFakeTouchingBodyIds,
  profileAreaMm2,
} from './fakeBridgeSupport';
import type {
  BoundingBoxMm,
  BridgeRayHitInfo,
  BridgeSelfIntersectionInfo,
  FeatureRebuildReport,
  KernelBridgePoint,
  KernelProfile2D,
  KernelShapeSummary,
  RebuildRequest,
} from '../protocol/types';
import { hashFeatureInput } from '../rebuild/helpers';
import { recordFeatureLineage } from '../rebuild/holeHelpers';
import { tessellateBox } from './geometry';

let fakeBridgeSeq = 0;

function nextBridgeHandle(): string {
  fakeBridgeSeq += 1;
  return `fake-bridge-${String(fakeBridgeSeq)}`;
}

function unionBoxes(a: BoundingBoxMm, b: BoundingBoxMm): BoundingBoxMm {
  return {
    min: {
      x: Math.min(a.min.x, b.min.x),
      y: Math.min(a.min.y, b.min.y),
      z: Math.min(a.min.z, b.min.z),
    },
    max: {
      x: Math.max(a.max.x, b.max.x),
      y: Math.max(a.max.y, b.max.y),
      z: Math.max(a.max.z, b.max.z),
    },
  };
}

function makeFakeBridgeSummary(
  featureId: NodeId,
  volumeMm3: number,
  minPt: Vec3Mm,
  maxPt: Vec3Mm,
): KernelShapeSummary {
  return {
    handleId: nextBridgeHandle(),
    featureId,
    volumeMm3,
    boundingBoxMm: { min: minPt, max: maxPt },
    faceCount: 6,
    edgeCount: 12,
  };
}

function applyFakeBridgeJoin(args: {
  readonly feature: BridgeFeature;
  readonly builtShapes: KernelShapeSummary[];
  readonly lineage: Map<NodeId, Set<NodeId>>;
  readonly bridgeVol: number;
  readonly rawTargets: readonly NodeId[];
  readonly minPt: Vec3Mm;
  readonly maxPt: Vec3Mm;
}): KernelShapeSummary {
  const { feature, builtShapes, lineage, bridgeVol, rawTargets, minPt, maxPt } = args;
  const idxs: number[] = [];
  for (const id of rawTargets) {
    const idx = builtShapes.findIndex(
      (s) =>
        s.handleId === id ||
        s.featureId === id ||
        (s.featureId !== null && (lineage.get(s.featureId)?.has(id) ?? false)),
    );
    if (idx >= 0 && !idxs.includes(idx)) idxs.push(idx);
  }
  const primaryIdx = idxs[0];
  const primary = primaryIdx !== undefined ? builtShapes[primaryIdx] : undefined;
  if (primary === undefined || primaryIdx === undefined) {
    const summary = makeFakeBridgeSummary(feature.id, bridgeVol, minPt, maxPt);
    builtShapes.push(summary);
    recordFeatureLineage(lineage, feature.id, []);
    return summary;
  }
  let totalVol = primary.volumeMm3 + bridgeVol;
  let mergedBox = unionBoxes(primary.boundingBoxMm, { min: minPt, max: maxPt });
  const absorbed: NodeId[] = primary.featureId ? [primary.featureId] : [];
  for (const extraIdx of idxs.slice(1)) {
    const extra = builtShapes[extraIdx];
    if (!extra) continue;
    totalVol += extra.volumeMm3;
    mergedBox = unionBoxes(mergedBox, extra.boundingBoxMm);
    if (extra.featureId) absorbed.push(extra.featureId);
  }
  const summary: KernelShapeSummary = {
    ...primary,
    handleId: nextBridgeHandle(),
    volumeMm3: totalVol,
    boundingBoxMm: mergedBox,
  };
  builtShapes[primaryIdx] = summary;
  for (const idx of idxs.slice(1).sort((a, b) => b - a)) builtShapes.splice(idx, 1);
  if (primary.featureId) recordFeatureLineage(lineage, primary.featureId, absorbed);
  recordFeatureLineage(lineage, feature.id, absorbed);
  return summary;
}

function fakeWarningResult(
  feature: BridgeFeature,
  builtShapes: KernelShapeSummary[],
  rebuildCache: Map<string, KernelShapeSummary>,
  prevHash: string,
  message: string,
  extra?: {
    readonly bridgeHit?: BridgeRayHitInfo | undefined;
    readonly bridgeSelfIntersection?: BridgeSelfIntersectionInfo | undefined;
  },
): { readonly cacheKey: string; readonly report: FeatureRebuildReport } {
  const cached = rebuildCache.get(`bridge-last-good:${feature.id}`);
  if (cached && feature.operation === 'new-body') builtShapes.push(cached);
  return {
    cacheKey: prevHash,
    report: {
      featureId: feature.id,
      status: 'warning',
      skipped: false,
      cached: Boolean(cached),
      handleId: cached?.handleId ?? null,
      volumeMm3: cached?.volumeMm3 ?? null,
      message,
      ...(extra?.bridgeHit ? { bridgeHit: extra.bridgeHit } : {}),
      ...(extra?.bridgeSelfIntersection
        ? { bridgeSelfIntersection: extra.bridgeSelfIntersection }
        : {}),
    },
  };
}

function fakeTwoNodeMetrics(
  feature: BridgeFeature,
  ptA: KernelBridgePoint,
  ptB: KernelBridgePoint,
  customProfile: KernelProfile2D | undefined,
  touchA: readonly NodeId[],
  touchB: readonly NodeId[],
) {
  const dist = Math.hypot(
    ptB.pointMm.x - ptA.pointMm.x,
    ptB.pointMm.y - ptA.pointMm.y,
    ptB.pointMm.z - ptA.pointMm.z,
  );
  const maxExt = Math.min(JOIN_END_EXTENSION_MM, dist * 0.25);
  const extA =
    feature.operation === 'join' && (touchA.length > 0 || Boolean(ptA.ownerBodyId)) ? maxExt : 0;
  const extB =
    feature.operation === 'join' && (touchB.length > 0 || Boolean(ptB.ownerBodyId)) ? maxExt : 0;
  const frame = computeBridgeFrame(
    ptA.pointMm,
    ptB.pointMm,
    ptA.normal,
    feature.rotationDeg,
    extA,
    extB,
  );
  if (!frame) {
    throw new KernelError('invalid-input', 'Bridge length must be at least 0.1 mm.', feature.id);
  }
  const area = profileAreaMm2(feature, customProfile);
  const minPt = {
    x: Math.min(ptA.pointMm.x, ptB.pointMm.x) - 5,
    y: Math.min(ptA.pointMm.y, ptB.pointMm.y) - 5,
    z: Math.min(ptA.pointMm.z, ptB.pointMm.z) - 5,
  };
  const maxPt = {
    x: Math.max(ptA.pointMm.x, ptB.pointMm.x) + 5,
    y: Math.max(ptA.pointMm.y, ptB.pointMm.y) + 5,
    z: Math.max(ptA.pointMm.z, ptB.pointMm.z) + 5,
  };
  return { bridgeVol: area * frame.spanMm, minPt, maxPt };
}

type FakeBridgeEval =
  | {
      readonly ok: true;
      readonly metrics: {
        readonly bridgeVol: number;
        readonly minPt: Vec3Mm;
        readonly maxPt: Vec3Mm;
      };
      readonly bridgeHit?: BridgeRayHitInfo | undefined;
      readonly bridgeSelfIntersection?: BridgeSelfIntersectionInfo | undefined;
    }
  | {
      readonly ok: false;
      readonly warning: { readonly cacheKey: string; readonly report: FeatureRebuildReport };
    };

function evaluateFakeBridge(args: {
  readonly feature: BridgeFeature;
  readonly ptA: KernelBridgePoint;
  readonly ptB: KernelBridgePoint | undefined;
  readonly customProfile: KernelProfile2D | undefined;
  readonly builtShapes: KernelShapeSummary[];
  readonly lineage: Map<NodeId, Set<NodeId>>;
  readonly rebuildCache: Map<string, KernelShapeSummary>;
  readonly prevHash: string;
}): FakeBridgeEval {
  const { feature, ptA, ptB, customProfile, builtShapes, lineage, rebuildCache, prevHash } = args;
  if (feature.mode === 'support') {
    const ray = castFakeSupportRay(feature, ptA, builtShapes, lineage);
    const bridgeSelfIntersection = ray.selfIntersection ?? undefined;
    if (!ray.hit) {
      return {
        ok: false,
        warning: fakeWarningResult(
          feature,
          builtShapes,
          rebuildCache,
          prevHash,
          `No face hit along ${(feature.direction ?? '-z').toUpperCase()}`,
          { bridgeSelfIntersection },
        ),
      };
    }
    if (ray.hit.distanceMm - Math.max(0, feature.breakawayGapMm ?? 0) < MIN_BRIDGE_LENGTH_MM) {
      return {
        ok: false,
        warning: fakeWarningResult(
          feature,
          builtShapes,
          rebuildCache,
          prevHash,
          'Support length is too short after contact gap.',
          { bridgeHit: ray.hit, bridgeSelfIntersection },
        ),
      };
    }
    return {
      ok: true,
      metrics: fakeSupportMetrics(feature, ptA, ray.hit, customProfile),
      bridgeHit: ray.hit,
      bridgeSelfIntersection,
    };
  }
  if (!ptB) {
    return {
      ok: false,
      warning: fakeWarningResult(
        feature,
        builtShapes,
        rebuildCache,
        prevHash,
        'Bridge node missing · Re-pick node',
      ),
    };
  }
  let bridgeSelfIntersection: BridgeSelfIntersectionInfo | undefined;
  for (const body of builtShapes) {
    const m = tessellateBox(body.handleId, body.boundingBoxMm, 'preview');
    const hit = detectBridgeSegmentSelfIntersection(
      ptA.pointMm,
      ptB.pointMm,
      { positions: m.positionsMm, indices: m.indices, normals: m.normals },
      body.featureId,
    );
    if (hit && (!bridgeSelfIntersection || hit.lengthMm > bridgeSelfIntersection.lengthMm)) {
      bridgeSelfIntersection = hit;
    }
  }
  const touchA = findFakeTouchingBodyIds(builtShapes, ptA.pointMm);
  const touchB = findFakeTouchingBodyIds(builtShapes, ptB.pointMm);
  return {
    ok: true,
    metrics: fakeTwoNodeMetrics(feature, ptA, ptB, customProfile, touchA, touchB),
    bridgeSelfIntersection,
  };
}

function commitFakeBridgeSummary(args: {
  readonly feature: BridgeFeature;
  readonly ptA: KernelBridgePoint;
  readonly ptB: KernelBridgePoint | undefined;
  readonly bridgeHit: BridgeRayHitInfo | undefined;
  readonly metrics: {
    readonly bridgeVol: number;
    readonly minPt: Vec3Mm;
    readonly maxPt: Vec3Mm;
  };
  readonly builtShapes: KernelShapeSummary[];
  readonly lineage: Map<NodeId, Set<NodeId>>;
  readonly rebuildCache: Map<string, KernelShapeSummary>;
}): KernelShapeSummary {
  const { feature, ptA, ptB, bridgeHit, metrics, builtShapes, lineage, rebuildCache } = args;
  let summary: KernelShapeSummary;
  if (feature.operation === 'join') {
    const rawTargets = [
      ...findFakeTouchingBodyIds(builtShapes, ptA.pointMm),
      ...(ptB ? findFakeTouchingBodyIds(builtShapes, ptB.pointMm) : []),
      ptA.ownerBodyId,
      ptB?.ownerBodyId,
      bridgeHit?.targetBodyId ?? undefined,
      ...(feature.targetBodyIds ?? []),
    ].filter((id): id is NodeId => typeof id === 'string' && id.length > 0);
    summary = applyFakeBridgeJoin({
      feature,
      builtShapes,
      lineage,
      bridgeVol: metrics.bridgeVol,
      rawTargets,
      minPt: metrics.minPt,
      maxPt: metrics.maxPt,
    });
  } else {
    summary = makeFakeBridgeSummary(feature.id, metrics.bridgeVol, metrics.minPt, metrics.maxPt);
    builtShapes.push(summary);
    recordFeatureLineage(lineage, feature.id, []);
  }
  rebuildCache.set(`bridge-last-good:${feature.id}`, summary);
  return summary;
}

/** Deterministic FakeKernel implementation for Schema 10 `Bridge` features (Two nodes & Support). */
export function replayFakeBridge(args: {
  readonly feature: BridgeFeature;
  readonly profiles: RebuildRequest['profiles'];
  readonly points: RebuildRequest['points'];
  readonly builtShapes: KernelShapeSummary[];
  readonly lineage: Map<NodeId, Set<NodeId>>;
  readonly rebuildCache: Map<string, KernelShapeSummary>;
  readonly prevHash: string;
}): { readonly cacheKey: string; readonly report: FeatureRebuildReport } {
  const { feature, profiles, points, builtShapes, lineage, rebuildCache, prevHash } = args;
  const isSupport = feature.mode === 'support';
  const ptA = points?.[`${feature.nodeA.sketchId}:${feature.nodeA.pointId}`];
  const ptB =
    !isSupport && feature.nodeB
      ? points?.[`${feature.nodeB.sketchId}:${feature.nodeB.pointId}`]
      : undefined;
  if (!ptA || (!isSupport && !ptB)) {
    return fakeWarningResult(
      feature,
      builtShapes,
      rebuildCache,
      prevHash,
      'Bridge node missing · Re-pick node',
    );
  }
  const customProfile: KernelProfile2D | undefined =
    feature.profile.kind === 'sketch'
      ? (profiles[feature.profile.profileId ?? feature.profile.sketchId] ??
        profiles[feature.profile.sketchId])
      : undefined;
  if (feature.profile.kind === 'sketch' && (!customProfile || !customProfile.closed)) {
    return fakeWarningResult(
      feature,
      builtShapes,
      rebuildCache,
      prevHash,
      'Bridge profile missing · Pick a closed sketch',
    );
  }
  const evaluated = evaluateFakeBridge({
    feature,
    ptA,
    ptB,
    customProfile,
    builtShapes,
    lineage,
    rebuildCache,
    prevHash,
  });
  if (!evaluated.ok) return evaluated.warning;

  const { metrics, bridgeHit, bridgeSelfIntersection } = evaluated;
  const cacheKey = `${feature.id}:${hashFeatureInput(feature, customProfile, prevHash)}:${JSON.stringify({ ptA, ptB: ptB ?? null, bridgeHit: bridgeHit ?? null })}`;
  const summary = commitFakeBridgeSummary({
    feature,
    ptA,
    ptB,
    bridgeHit,
    metrics,
    builtShapes,
    lineage,
    rebuildCache,
  });
  return {
    cacheKey,
    report: {
      featureId: feature.id,
      status: 'ok',
      skipped: false,
      cached: false,
      handleId: summary.handleId,
      volumeMm3: summary.volumeMm3,
      ...(bridgeHit ? { bridgeHit } : {}),
      ...(bridgeSelfIntersection ? { bridgeSelfIntersection } : {}),
    },
  };
}
