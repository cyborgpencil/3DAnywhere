import {
  basicFaceExtrusion,
  Compound,
  draw,
  drawSingleCircle,
  measureVolume,
  Plane,
  Vector,
  type Shape3D,
} from 'replicad';
import type { BridgeFeature, NodeId } from '@3da/core';
import { computeBridgeFrame, JOIN_END_EXTENSION_MM } from '../rebuild/bridgeFrame';
import { DEFAULT_VOLUME_TOLERANCE_MM3, KernelError } from '../api/types';
import type {
  FeatureRebuildReport,
  KernelBridgePoint,
  KernelFaceInfo,
  KernelProfile2D,
  KernelShapeSummary,
  KernelTaggedFace,
  RebuildRequest,
} from '../protocol/types';
import { extractTaggedFaces } from '../rebuild/faceTagging';
import { hashFeatureInput } from '../rebuild/helpers';
import { recordFeatureLineage } from '../rebuild/holeHelpers';
import { carryRolesAfterMove, inspectShapeEdges, inspectShapeFaces } from './solidFaceTags';
import {
  drawingFromClosedContour,
  extractSketches,
  fuseAll,
  normalizeHole,
  profileLoops,
} from './solidGeometry';
import { requireShape, summarizeShape, type SolidSession } from './solidSession';

function bridgePointKey(sketchId: NodeId, pointId: NodeId): string {
  return `${sketchId}:${pointId}`;
}

function lastGoodKey(featureId: NodeId): string {
  return `bridge-last-good:${featureId}`;
}

function assignBridgeFaceRoles(
  shape: Shape3D,
  featureId: NodeId,
  existingFaces?: readonly KernelFaceInfo[],
): KernelFaceInfo[] {
  const baseFaces = existingFaces
    ? carryRolesAfterMove(shape, existingFaces, { x: 0, y: 0, z: 0 })
    : inspectShapeFaces(shape);
  let idx = 0;
  return baseFaces.map((f) => {
    if (!f.planar || f.role !== undefined) return f;
    idx += 1;
    return {
      ...f,
      sourceFeatureId: f.sourceFeatureId ?? featureId,
      role: `bridge-${String(idx)}`,
    };
  });
}

function warningBridgeReport(
  session: SolidSession,
  feature: BridgeFeature,
  built: KernelShapeSummary[],
  prevHash: string,
  message: string,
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
    },
  };
}

function findBodyIndexWithLineage(
  built: readonly KernelShapeSummary[],
  bodyId: NodeId,
  lineage: ReadonlyMap<NodeId, ReadonlySet<NodeId>>,
): number {
  const direct = built.findIndex((s) => s.handleId === bodyId || s.featureId === bodyId);
  if (direct >= 0) return direct;
  return built.findIndex(
    (s) => s.featureId !== null && (lineage.get(s.featureId)?.has(bodyId) ?? false),
  );
}

function buildCustomBridgeDrawing(custom: KernelProfile2D) {
  const loop = profileLoops(custom)[0];
  if (!loop) return null;
  let drawing = drawingFromClosedContour(loop);
  for (const rawHole of loop.holesMm ?? []) {
    drawing = drawing.cut(drawingFromClosedContour(normalizeHole(rawHole)));
  }
  const cx = (custom.boundsMm.minX + custom.boundsMm.maxX) * 0.5;
  const cy = (custom.boundsMm.minY + custom.boundsMm.maxY) * 0.5;
  return Math.hypot(cx, cy) > 1e-6 ? drawing.translate([-cx, -cy]) : drawing;
}

function createBridgeSolid(
  feature: BridgeFeature,
  ptA: KernelBridgePoint,
  ptB: KernelBridgePoint,
  customProfile: KernelProfile2D | undefined,
): Shape3D {
  const ext = feature.operation === 'join' ? JOIN_END_EXTENSION_MM : 0;
  const frame = computeBridgeFrame(ptA.pointMm, ptB.pointMm, ptA.normal, feature.rotationDeg, ext);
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
  let sketched: ReturnType<typeof extractSketches> = [];
  try {
    let drawing;
    if (feature.profile.kind === 'rect') {
      const hw = feature.profile.widthMm * 0.5;
      const ht = feature.profile.thicknessMm * 0.5;
      drawing = draw([-hw, -ht]).lineTo([hw, -ht]).lineTo([hw, ht]).lineTo([-hw, ht]).close();
    } else if (feature.profile.kind === 'round') {
      drawing = drawSingleCircle(feature.profile.diameterMm * 0.5);
    } else {
      drawing = customProfile ? buildCustomBridgeDrawing(customProfile) : null;
      if (!drawing) {
        throw new KernelError(
          'invalid-input',
          'Bridge sketch profile has no closed loop.',
          feature.id,
        );
      }
    }
    sketched = extractSketches(drawing.sketchOnPlane(plane));
    const solids: Shape3D[] = [];
    for (const item of sketched) {
      const face = item.face();
      try {
        solids.push(basicFaceExtrusion(face, extrusionVec));
      } finally {
        face.delete();
      }
    }
    return fuseAll(solids);
  } finally {
    extrusionVec.delete();
    for (const item of sketched) item.delete();
    plane.delete();
  }
}

function finalizeSolidBridgeSummary(args: {
  readonly session: SolidSession;
  readonly feature: BridgeFeature;
  readonly solid: Shape3D;
  readonly ownerFeatureId: NodeId | null;
  readonly existingFaces?: readonly KernelFaceInfo[] | undefined;
}): KernelShapeSummary {
  const raw = summarizeShape(args.session, args.solid, args.ownerFeatureId);
  const faces = assignBridgeFaceRoles(
    args.solid,
    args.ownerFeatureId ?? args.feature.id,
    args.existingFaces,
  );
  const summary: KernelShapeSummary = {
    ...raw,
    faces,
    edges: inspectShapeEdges(args.solid, faces, args.ownerFeatureId),
  };
  args.session.summaries.set(summary.handleId, summary);
  return summary;
}

function applySolidBridgeJoin(args: {
  readonly session: SolidSession;
  readonly feature: BridgeFeature;
  readonly ptA: KernelBridgePoint;
  readonly ptB: KernelBridgePoint;
  readonly solid: Shape3D;
  readonly built: KernelShapeSummary[];
  readonly featureFaces: Map<NodeId, readonly KernelTaggedFace[]>;
  readonly lineage: Map<NodeId, Set<NodeId>>;
}): KernelShapeSummary {
  const { session, feature, ptA, ptB, solid, built, featureFaces, lineage } = args;
  const rawTargets = [ptA.ownerBodyId, ptB.ownerBodyId, ...(feature.targetBodyIds ?? [])].filter(
    (id): id is NodeId => typeof id === 'string' && id.length > 0,
  );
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
  let cur = requireShape(session, primary.handleId, 'as primary Bridge join target').clone();
  const merged = cur.fuse(solid);
  solid.delete();
  cur.delete();
  cur = merged;
  const absorbedIds: NodeId[] = primary.featureId ? [primary.featureId] : [];
  for (const extraIdx of targetIndexes.slice(1)) {
    const extra = built[extraIdx];
    if (!extra) continue;
    const extraShape = requireShape(session, extra.handleId, 'as secondary Bridge join target');
    const nextFused = cur.fuse(extraShape);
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
  const summary = finalizeSolidBridgeSummary({
    session,
    feature,
    solid: cur,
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

/** Replays a Schema 10 `Bridge` feature in the OCCT worker session. */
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
  const ptA = request.points?.[bridgePointKey(feature.nodeA.sketchId, feature.nodeA.pointId)];
  const ptB = request.points?.[bridgePointKey(feature.nodeB.sketchId, feature.nodeB.pointId)];
  if (!ptA || !ptB) {
    return warningBridgeReport(
      session,
      feature,
      built,
      prevHash,
      'Bridge node missing · Re-pick node',
    );
  }
  const customProfile =
    feature.profile.kind === 'sketch'
      ? (request.profiles[feature.profile.profileId ?? feature.profile.sketchId] ??
        request.profiles[feature.profile.sketchId])
      : undefined;
  if (feature.profile.kind === 'sketch' && (!customProfile || !customProfile.closed)) {
    return warningBridgeReport(
      session,
      feature,
      built,
      prevHash,
      'Bridge profile missing · Pick a closed sketch',
    );
  }
  const bridgeHash = JSON.stringify({
    feature: hashFeatureInput(feature, customProfile, prevHash),
    ptA,
    ptB,
  });
  const solid = createBridgeSolid(feature, ptA, ptB, customProfile);
  if (measureVolume(solid) <= DEFAULT_VOLUME_TOLERANCE_MM3) {
    solid.delete();
    throw new KernelError('volume-check-failed', 'Bridge produced empty volume.', feature.id);
  }
  let summary: KernelShapeSummary;
  if (feature.operation === 'join') {
    summary = applySolidBridgeJoin({
      session,
      feature,
      ptA,
      ptB,
      solid,
      built,
      featureFaces,
      lineage,
    });
  } else {
    summary = finalizeSolidBridgeSummary({ session, feature, solid, ownerFeatureId: feature.id });
    built.push(summary);
    recordFeatureLineage(lineage, feature.id, []);
  }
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
    },
  };
}
