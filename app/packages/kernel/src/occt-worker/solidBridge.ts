import { Compound, measureVolume, Plane, Vector, type Shape3D } from 'replicad';
import type { BridgeFeature, NodeId } from '@3da/core';
import { computeBridgeFrame, JOIN_END_EXTENSION_MM } from '../rebuild/bridgeFrame';
import { DEFAULT_VOLUME_TOLERANCE_MM3, KernelError } from '../api/types';
import type {
  BridgeRayHitInfo,
  BridgeSelfIntersectionInfo,
  FeatureRebuildReport,
  KernelBridgePoint,
  KernelProfile2D,
  KernelShapeSummary,
  KernelTaggedFace,
  RebuildRequest,
} from '../protocol/types';
import { extractTaggedFaces } from '../rebuild/faceTagging';
import { hashFeatureInput } from '../rebuild/helpers';
import { recordFeatureLineage } from '../rebuild/holeHelpers';
import { fuseShapesWithSwapFallback } from './solidBoolean';
import {
  buildBridgeProfileDrawing,
  castOcctSupportRay,
  createSupportSolid,
  detectOcctSegmentSelfIntersection,
  extrudeBridgeDrawing,
  finalizeSolidBridgeSummary,
  findBodyIndexWithLineage,
  findBuiltBodyIdsContainingPoint,
} from './solidBridgeSupport';
import { requireShape, type SolidSession } from './solidSession';

function bridgePointKey(sketchId: NodeId, pointId: NodeId): string {
  return `${sketchId}:${pointId}`;
}

function lastGoodKey(featureId: NodeId): string {
  return `bridge-last-good:${featureId}`;
}

function warningBridgeReport(
  session: SolidSession,
  feature: BridgeFeature,
  built: KernelShapeSummary[],
  prevHash: string,
  message: string,
  extra?: {
    readonly bridgeHit?: BridgeRayHitInfo | undefined;
    readonly bridgeSelfIntersection?: BridgeSelfIntersectionInfo | undefined;
  },
): { readonly nextHash: string; readonly report: FeatureRebuildReport } {
  const cached = session.rebuildCache.get(lastGoodKey(feature.id));
  const live = cached !== undefined && session.shapes.has(cached.handleId) ? cached : undefined;
  if (live && feature.operation === 'new-body') {
    built.push(live.summary);
  }
  return {
    nextHash: prevHash,
    report: {
      featureId: feature.id,
      status: 'warning',
      skipped: false,
      cached: live !== undefined,
      handleId: live ? live.handleId : null,
      volumeMm3: live ? live.summary.volumeMm3 : null,
      message,
      ...(extra?.bridgeHit ? { bridgeHit: extra.bridgeHit } : {}),
      ...(extra?.bridgeSelfIntersection
        ? { bridgeSelfIntersection: extra.bridgeSelfIntersection }
        : {}),
    },
  };
}

function createTwoNodeBridgeSolid(
  feature: BridgeFeature,
  ptA: KernelBridgePoint,
  ptB: KernelBridgePoint,
  customProfile: KernelProfile2D | undefined,
  hasBodyA: boolean,
  hasBodyB: boolean,
): Shape3D {
  const dist = Math.hypot(
    ptB.pointMm.x - ptA.pointMm.x,
    ptB.pointMm.y - ptA.pointMm.y,
    ptB.pointMm.z - ptA.pointMm.z,
  );
  const maxExt = Math.min(JOIN_END_EXTENSION_MM, dist * 0.25);
  const extA = feature.operation === 'join' && hasBodyA ? maxExt : 0;
  const extB = feature.operation === 'join' && hasBodyB ? maxExt : 0;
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
  const plane = new Plane(
    [frame.startMm.x, frame.startMm.y, frame.startMm.z],
    [frame.right.x, frame.right.y, frame.right.z],
    [frame.axis.x, frame.axis.y, frame.axis.z],
  );
  const extrusionVec = new Vector([
    frame.axis.x * frame.spanMm,
    frame.axis.y * frame.spanMm,
    frame.axis.z * frame.spanMm,
  ]);
  try {
    return extrudeBridgeDrawing(
      buildBridgeProfileDrawing(feature, customProfile, 1),
      plane,
      extrusionVec,
    );
  } finally {
    extrusionVec.delete();
    plane.delete();
  }
}

function fuseBridgeTargets(args: {
  readonly session: SolidSession;
  readonly feature: BridgeFeature;
  readonly primary: KernelShapeSummary;
  readonly secondaryIndexes: readonly number[];
  readonly solid: Shape3D;
  readonly built: readonly KernelShapeSummary[];
}): { readonly fused: Shape3D; readonly absorbedIds: readonly NodeId[] } {
  const { session, feature, primary, secondaryIndexes, solid, built } = args;
  let cur = requireShape(session, primary.handleId, 'as primary Bridge join target').clone();
  const merged = fuseShapesWithSwapFallback(cur, solid, feature.id);
  solid.delete();
  cur.delete();
  cur = merged;
  const absorbedIds: NodeId[] = primary.featureId ? [primary.featureId] : [];
  for (const extraIdx of secondaryIndexes) {
    const extra = built[extraIdx];
    if (!extra) continue;
    const extraShape = requireShape(session, extra.handleId, 'as secondary Bridge join target');
    const nextFused = fuseShapesWithSwapFallback(cur, extraShape, feature.id);
    cur.delete();
    cur = nextFused;
    if (extra.featureId) absorbedIds.push(extra.featureId);
  }
  if (cur instanceof Compound) {
    const parts = cur.solids;
    const count = parts.length;
    for (const p of parts) p.delete();
    if (count > 1) {
      cur.delete();
      throw new KernelError(
        'invalid-input',
        'Bridge join could not connect the target bodies.',
        feature.id,
      );
    }
  }
  return { fused: cur, absorbedIds };
}

function applySolidBridgeJoin(args: {
  readonly session: SolidSession;
  readonly feature: BridgeFeature;
  readonly ptA: KernelBridgePoint;
  readonly ptB: KernelBridgePoint | undefined;
  readonly hitTargetBodyId?: NodeId | null | undefined;
  readonly touchTargetIds?: readonly NodeId[] | undefined;
  readonly solid: Shape3D;
  readonly built: KernelShapeSummary[];
  readonly featureFaces: Map<NodeId, readonly KernelTaggedFace[]>;
  readonly lineage: Map<NodeId, Set<NodeId>>;
}): KernelShapeSummary {
  const {
    session,
    feature,
    ptA,
    ptB,
    hitTargetBodyId,
    touchTargetIds,
    solid,
    built,
    featureFaces,
    lineage,
  } = args;
  const rawTargets = [
    ...(touchTargetIds ?? []),
    ptA.ownerBodyId,
    ptB?.ownerBodyId,
    hitTargetBodyId ?? undefined,
    ...(feature.targetBodyIds ?? []),
  ].filter((id): id is NodeId => typeof id === 'string' && id.length > 0);
  const targetIndexes: number[] = [];
  for (const id of rawTargets) {
    const idx = findBodyIndexWithLineage(built, id, lineage);
    if (idx >= 0 && !targetIndexes.includes(idx)) targetIndexes.push(idx);
  }
  const primaryIdx = targetIndexes[0];
  const primary = primaryIdx !== undefined ? built[primaryIdx] : undefined;
  if (primary === undefined || primaryIdx === undefined) {
    const summary = finalizeSolidBridgeSummary({
      session,
      feature,
      solid,
      ownerFeatureId: feature.id,
    });
    built.push(summary);
    recordFeatureLineage(lineage, feature.id, []);
    return summary;
  }
  const { fused, absorbedIds } = fuseBridgeTargets({
    session,
    feature,
    primary,
    secondaryIndexes: targetIndexes.slice(1),
    solid,
    built,
  });
  const summary = finalizeSolidBridgeSummary({
    session,
    feature,
    solid: fused,
    ownerFeatureId: primary.featureId,
    existingFaces: primary.faces,
  });
  built[primaryIdx] = summary;
  for (const idx of targetIndexes.slice(1).sort((a, b) => b - a)) built.splice(idx, 1);
  if (primary.featureId) recordFeatureLineage(lineage, primary.featureId, absorbedIds);
  recordFeatureLineage(lineage, feature.id, absorbedIds);
  const tagged = extractTaggedFaces(summary.faces);
  if (tagged && tagged.length > 0 && primary.featureId) featureFaces.set(primary.featureId, tagged);
  return summary;
}

function resolveBridgeCustomProfile(
  feature: BridgeFeature,
  request: RebuildRequest,
): KernelProfile2D | undefined {
  if (feature.profile.kind !== 'sketch') return undefined;
  return (
    request.profiles[feature.profile.profileId ?? feature.profile.sketchId] ??
    request.profiles[feature.profile.sketchId]
  );
}

type OcctBridgeGeometryResult =
  | {
      readonly ok: true;
      readonly solid: Shape3D;
      readonly touchTargetIds?: readonly NodeId[] | undefined;
      readonly bridgeHit?: BridgeRayHitInfo | undefined;
      readonly bridgeSelfIntersection?: BridgeSelfIntersectionInfo | undefined;
    }
  | {
      readonly ok: false;
      readonly warning: { readonly nextHash: string; readonly report: FeatureRebuildReport };
    };

function buildSolidBridgeGeometry(args: {
  readonly session: SolidSession;
  readonly feature: BridgeFeature;
  readonly ptA: KernelBridgePoint;
  readonly ptB: KernelBridgePoint | undefined;
  readonly customProfile: KernelProfile2D | undefined;
  readonly built: KernelShapeSummary[];
  readonly lineage: Map<NodeId, Set<NodeId>>;
  readonly prevHash: string;
}): OcctBridgeGeometryResult {
  const { session, feature, ptA, ptB, customProfile, built, lineage, prevHash } = args;
  if (feature.mode === 'support') {
    const ray = castOcctSupportRay({ session, feature, ptA, built, lineage });
    const bridgeSelfIntersection = ray.selfIntersection ?? undefined;
    if (!ray.hit) {
      const dirLabel = (feature.direction ?? '-z').toUpperCase();
      return {
        ok: false,
        warning: warningBridgeReport(
          session,
          feature,
          built,
          prevHash,
          `No face hit along ${dirLabel}`,
          {
            bridgeSelfIntersection,
          },
        ),
      };
    }
    if (ray.hit.distanceMm - Math.max(0, feature.breakawayGapMm ?? 0) < 0.1) {
      return {
        ok: false,
        warning: warningBridgeReport(
          session,
          feature,
          built,
          prevHash,
          'Support length is too short after contact gap.',
          { bridgeHit: ray.hit, bridgeSelfIntersection },
        ),
      };
    }
    return {
      ok: true,
      solid: createSupportSolid({ feature, ptA, hit: ray.hit, customProfile }),
      bridgeHit: ray.hit,
      bridgeSelfIntersection,
    };
  }
  if (!ptB) {
    return {
      ok: false,
      warning: warningBridgeReport(
        session,
        feature,
        built,
        prevHash,
        'Bridge node missing · Re-pick node',
      ),
    };
  }
  const touchA =
    feature.operation === 'join'
      ? findBuiltBodyIdsContainingPoint(session, built, ptA.pointMm)
      : [];
  const touchB =
    feature.operation === 'join'
      ? findBuiltBodyIdsContainingPoint(session, built, ptB.pointMm)
      : [];
  const hasA = touchA.length > 0 || Boolean(ptA.ownerBodyId);
  const hasB = touchB.length > 0 || Boolean(ptB.ownerBodyId);
  return {
    ok: true,
    solid: createTwoNodeBridgeSolid(feature, ptA, ptB, customProfile, hasA, hasB),
    touchTargetIds: [...touchA, ...touchB],
    bridgeSelfIntersection:
      detectOcctSegmentSelfIntersection({ session, ptA, ptB, built }) ?? undefined,
  };
}

function commitNewBridgeSummary(args: {
  readonly session: SolidSession;
  readonly feature: BridgeFeature;
  readonly solid: Shape3D;
  readonly built: KernelShapeSummary[];
  readonly lineage: Map<NodeId, Set<NodeId>>;
}): KernelShapeSummary {
  const s = finalizeSolidBridgeSummary({
    session: args.session,
    feature: args.feature,
    solid: args.solid,
    ownerFeatureId: args.feature.id,
  });
  args.built.push(s);
  recordFeatureLineage(args.lineage, args.feature.id, []);
  return s;
}

function commitSolidBridgeResult(args: {
  readonly session: SolidSession;
  readonly feature: BridgeFeature;
  readonly ptA: KernelBridgePoint;
  readonly ptB: KernelBridgePoint | undefined;
  readonly customProfile: KernelProfile2D | undefined;
  readonly solid: Shape3D;
  readonly touchTargetIds?: readonly NodeId[] | undefined;
  readonly built: KernelShapeSummary[];
  readonly featureFaces: Map<NodeId, readonly KernelTaggedFace[]>;
  readonly lineage: Map<NodeId, Set<NodeId>>;
  readonly prevHash: string;
  readonly bridgeHit?: BridgeRayHitInfo | undefined;
  readonly bridgeSelfIntersection?: BridgeSelfIntersectionInfo | undefined;
}): { readonly nextHash: string; readonly report: FeatureRebuildReport } {
  const {
    session,
    feature,
    ptA,
    ptB,
    customProfile,
    solid,
    touchTargetIds,
    built,
    featureFaces,
    lineage,
    prevHash,
    bridgeHit,
    bridgeSelfIntersection,
  } = args;
  if (measureVolume(solid) <= DEFAULT_VOLUME_TOLERANCE_MM3) {
    solid.delete();
    throw new KernelError('volume-check-failed', 'Bridge produced empty volume.', feature.id);
  }
  const bridgeHash = JSON.stringify({
    feature: hashFeatureInput(feature, customProfile, prevHash),
    ptA,
    ptB: ptB ?? null,
    bridgeHit: bridgeHit ?? null,
  });
  const summary =
    feature.operation === 'join'
      ? applySolidBridgeJoin({
          session,
          feature,
          ptA,
          ptB,
          hitTargetBodyId: bridgeHit?.targetBodyId,
          touchTargetIds,
          solid,
          built,
          featureFaces,
          lineage,
        })
      : commitNewBridgeSummary({ session, feature, solid, built, lineage });
  const tagged = extractTaggedFaces(summary.faces);
  if (tagged && tagged.length > 0) featureFaces.set(feature.id, tagged);
  session.rebuildCache.set(lastGoodKey(feature.id), { handleId: summary.handleId, summary });
  return {
    nextHash: bridgeHash,
    report: {
      featureId: feature.id,
      status: 'ok',
      skipped: false,
      cached: false,
      handleId: summary.handleId,
      volumeMm3: summary.volumeMm3,
      ...(tagged && tagged.length > 0 ? { taggedFaces: tagged } : {}),
      ...(bridgeHit ? { bridgeHit } : {}),
      ...(bridgeSelfIntersection ? { bridgeSelfIntersection } : {}),
    },
  };
}

/** Replays a Schema 10 `Bridge` feature (Two nodes or Support) in the OCCT worker session. */
export function applySolidBridge(args: {
  readonly session: SolidSession;
  readonly feature: BridgeFeature;
  readonly request: RebuildRequest;
  readonly built: KernelShapeSummary[];
  readonly featureFaces: Map<NodeId, readonly KernelTaggedFace[]>;
  readonly lineage: Map<NodeId, Set<NodeId>>;
  readonly prevHash: string;
}): { readonly nextHash: string; readonly report: FeatureRebuildReport } {
  const { session, feature, request, built, featureFaces, lineage, prevHash } = args;
  const isSupport = feature.mode === 'support';
  const ptA = request.points?.[bridgePointKey(feature.nodeA.sketchId, feature.nodeA.pointId)];
  const ptB =
    !isSupport && feature.nodeB
      ? request.points?.[bridgePointKey(feature.nodeB.sketchId, feature.nodeB.pointId)]
      : undefined;
  if (!ptA || (!isSupport && !ptB)) {
    return warningBridgeReport(
      session,
      feature,
      built,
      prevHash,
      'Bridge node missing · Re-pick node',
    );
  }
  const customProfile = resolveBridgeCustomProfile(feature, request);
  if (feature.profile.kind === 'sketch' && (!customProfile || !customProfile.closed)) {
    return warningBridgeReport(
      session,
      feature,
      built,
      prevHash,
      'Bridge profile missing · Pick a closed sketch',
    );
  }
  const builtGeom = buildSolidBridgeGeometry({
    session,
    feature,
    ptA,
    ptB,
    customProfile,
    built,
    lineage,
    prevHash,
  });
  if (!builtGeom.ok) return builtGeom.warning;

  return commitSolidBridgeResult({
    session,
    feature,
    ptA,
    ptB,
    customProfile,
    solid: builtGeom.solid,
    touchTargetIds: builtGeom.touchTargetIds,
    built,
    featureFaces,
    lineage,
    prevHash,
    bridgeHit: builtGeom.bridgeHit,
    bridgeSelfIntersection: builtGeom.bridgeSelfIntersection,
  });
}
