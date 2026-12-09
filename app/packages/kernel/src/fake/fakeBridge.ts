import type { BridgeFeature, NodeId } from '@3da/core';
import { computeBridgeFrame, JOIN_END_EXTENSION_MM } from '../rebuild/bridgeFrame';
import { KernelError } from '../api/types';
import type {
  FeatureRebuildReport,
  KernelProfile2D,
  KernelShapeSummary,
  RebuildRequest,
} from '../protocol/types';
import { hashFeatureInput } from '../rebuild/helpers';
import { recordFeatureLineage } from '../rebuild/holeHelpers';

let fakeBridgeSeq = 0;

function nextBridgeHandle(): string {
  fakeBridgeSeq += 1;
  return `fake-bridge-${String(fakeBridgeSeq)}`;
}

function makeFakeBridgeSummary(
  featureId: NodeId,
  volumeMm3: number,
  minPt: { readonly x: number; readonly y: number; readonly z: number },
  maxPt: { readonly x: number; readonly y: number; readonly z: number },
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
  readonly minPt: { readonly x: number; readonly y: number; readonly z: number };
  readonly maxPt: { readonly x: number; readonly y: number; readonly z: number };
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
  const absorbed: NodeId[] = primary.featureId ? [primary.featureId] : [];
  for (const extraIdx of idxs.slice(1)) {
    const extra = builtShapes[extraIdx];
    if (!extra) continue;
    totalVol += extra.volumeMm3;
    if (extra.featureId) absorbed.push(extra.featureId);
  }
  const summary: KernelShapeSummary = {
    ...primary,
    handleId: nextBridgeHandle(),
    volumeMm3: totalVol,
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
    },
  };
}

function fakeBridgeMetrics(
  feature: BridgeFeature,
  ptA: {
    readonly pointMm: { readonly x: number; readonly y: number; readonly z: number };
    readonly normal: { readonly x: number; readonly y: number; readonly z: number };
  },
  ptB: {
    readonly pointMm: { readonly x: number; readonly y: number; readonly z: number };
    readonly normal: { readonly x: number; readonly y: number; readonly z: number };
  },
  customProfile: KernelProfile2D | undefined,
) {
  const ext = feature.operation === 'join' ? JOIN_END_EXTENSION_MM : 0;
  const frame = computeBridgeFrame(ptA.pointMm, ptB.pointMm, ptA.normal, feature.rotationDeg, ext);
  if (!frame) {
    throw new KernelError('invalid-input', 'Bridge length must be at least 0.1 mm.', feature.id);
  }
  const area =
    feature.profile.kind === 'rect'
      ? feature.profile.widthMm * feature.profile.thicknessMm
      : feature.profile.kind === 'round'
        ? Math.PI * (feature.profile.diameterMm * 0.5) ** 2
        : Math.max(10, customProfile?.areaMm2 ?? 50);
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

/** Deterministic FakeKernel implementation for Schema 10 `Bridge` features. */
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
  const ptA = points?.[`${feature.nodeA.sketchId}:${feature.nodeA.pointId}`];
  const ptB = points?.[`${feature.nodeB.sketchId}:${feature.nodeB.pointId}`];
  if (!ptA || !ptB) {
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
  const { bridgeVol, minPt, maxPt } = fakeBridgeMetrics(feature, ptA, ptB, customProfile);
  const cacheKey = `${feature.id}:${hashFeatureInput(feature, customProfile, prevHash)}:${JSON.stringify({ ptA, ptB })}`;
  let summary: KernelShapeSummary;
  if (feature.operation === 'join') {
    const rawTargets = [ptA.ownerBodyId, ptB.ownerBodyId, ...(feature.targetBodyIds ?? [])].filter(
      (id): id is NodeId => typeof id === 'string' && id.length > 0,
    );
    summary = applyFakeBridgeJoin({
      feature,
      builtShapes,
      lineage,
      bridgeVol,
      rawTargets,
      minPt,
      maxPt,
    });
  } else {
    summary = makeFakeBridgeSummary(feature.id, bridgeVol, minPt, maxPt);
    builtShapes.push(summary);
    recordFeatureLineage(lineage, feature.id, []);
  }
  rebuildCache.set(`bridge-last-good:${feature.id}`, summary);
  return {
    cacheKey,
    report: {
      featureId: feature.id,
      status: 'ok',
      skipped: false,
      cached: false,
      handleId: summary.handleId,
      volumeMm3: summary.volumeMm3,
    },
  };
}
