import {
  basicFaceExtrusion,
  draw,
  drawSingleCircle,
  Plane,
  Vector,
  type Drawing,
  type Shape3D,
  type Sketch,
} from 'replicad';
import {
  MIN_BRIDGE_LENGTH_MM,
  type BridgeFeature,
  type NodeId,
  type Vec3,
  type Vec3Mm,
} from '@3da/core';
import { KernelError } from '../api/types';
import type {
  BridgeRayHitInfo,
  BridgeSelfIntersectionInfo,
  KernelBridgePoint,
  KernelFaceInfo,
  KernelProfile2D,
  KernelShapeSummary,
} from '../protocol/types';
import { computeBridgeFrame, JOIN_END_EXTENSION_MM } from '../rebuild/bridgeFrame';
import {
  BRIDGE_SURFACE_TOL_MM,
  castBridgeSupportRay,
  detectBridgeSegmentSelfIntersection,
  isPointInExpandedBox,
  isPointOnOrInsideMesh,
  supportDirectionVector,
  type RaycastMeshInput,
} from '../rebuild/bridgeRayCast';
import { carryRolesAfterMove, inspectShapeEdges, inspectShapeFaces } from './solidFaceTags';
import {
  drawingFromClosedContour,
  extractSketches,
  fuseAll,
  normalizeHole,
  profileLoops,
} from './solidGeometry';
import { requireShape, summarizeShape, type SolidSession } from './solidSession';

/** Locates a built shape index matching `bodyId` directly or via feature lineage. */
export function findBodyIndexWithLineage(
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

/** Extracts triangle data from an OCCT shape for kernel-side ray-casting. */
export function shapeToRaycastMesh(shape: Shape3D): RaycastMeshInput {
  const mesh = shape.mesh({ tolerance: 0.05, angularTolerance: 0.1 });
  return {
    positions: mesh.vertices,
    indices: mesh.triangles,
    normals: mesh.normals,
  };
}

/** Builds a centered 2D Drawing for Rectangle, Round, or custom closed Sketch profiles. */
export function buildBridgeProfileDrawing(
  feature: BridgeFeature,
  customProfile: KernelProfile2D | undefined,
  scaleFactor = 1,
): Drawing {
  let drawing: Drawing;
  if (feature.profile.kind === 'rect') {
    const hw = feature.profile.widthMm * 0.5 * scaleFactor;
    const ht = feature.profile.thicknessMm * 0.5 * scaleFactor;
    drawing = draw([-hw, -ht]).lineTo([hw, -ht]).lineTo([hw, ht]).lineTo([-hw, ht]).close();
  } else if (feature.profile.kind === 'round') {
    drawing = drawSingleCircle(feature.profile.diameterMm * 0.5 * scaleFactor);
  } else {
    const loop = customProfile ? profileLoops(customProfile)[0] : undefined;
    if (!customProfile || !loop) {
      throw new KernelError(
        'invalid-input',
        'Bridge sketch profile has no closed loop.',
        feature.id,
      );
    }
    let base = drawingFromClosedContour(loop);
    for (const rawHole of loop.holesMm ?? []) {
      base = base.cut(drawingFromClosedContour(normalizeHole(rawHole)));
    }
    const cx = (customProfile.boundsMm.minX + customProfile.boundsMm.maxX) * 0.5;
    const cy = (customProfile.boundsMm.minY + customProfile.boundsMm.maxY) * 0.5;
    const centered = Math.hypot(cx, cy) > 1e-6 ? base.translate([-cx, -cy]) : base;
    drawing = Math.abs(scaleFactor - 1) > 1e-6 ? centered.scale(scaleFactor, [0, 0]) : centered;
  }
  return drawing;
}

/** Extrudes `drawing` on `plane` along `extrusionVec`, cleaning up all OCCT handles. */
export function extrudeBridgeDrawing(
  drawing: Drawing,
  plane: Plane,
  extrusionVec: Vector,
): Shape3D {
  const sketched = extractSketches(drawing.sketchOnPlane(plane));
  const solids: Shape3D[] = [];
  try {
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
    for (const item of sketched) item.delete();
  }
}

function resolveCandidateBodies(
  built: readonly KernelShapeSummary[],
  lineage: ReadonlyMap<NodeId, ReadonlySet<NodeId>>,
  preferredId: NodeId | undefined,
): readonly KernelShapeSummary[] {
  if (preferredId) {
    const idx = findBodyIndexWithLineage(built, preferredId, lineage);
    const hit = idx >= 0 ? built[idx] : undefined;
    if (hit) return [hit];
  }
  return built;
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

/** Summarizes a built Bridge solid and assigns deterministic planar face roles + edge anchors. */
export function finalizeSolidBridgeSummary(args: {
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

/** Returns feature/handle IDs of built solids whose surface or interior contains `pointMm`. */
export function findBuiltBodyIdsContainingPoint(
  session: SolidSession,
  built: readonly KernelShapeSummary[],
  pointMm: Vec3Mm,
  tolMm = BRIDGE_SURFACE_TOL_MM,
): NodeId[] {
  const ids: NodeId[] = [];
  for (const body of built) {
    if (!isPointInExpandedBox(pointMm, body.boundingBoxMm, tolMm)) continue;
    const shape = session.shapes.get(body.handleId);
    if (!shape) continue;
    if (!isPointOnOrInsideMesh(pointMm, shapeToRaycastMesh(shape), tolMm)) continue;
    const id = body.featureId ?? body.handleId;
    if (!ids.includes(id)) ids.push(id);
  }
  return ids;
}

/** Casts a Support ray against the owner body (or closest built body) inside the OCCT session. */
export function castOcctSupportRay(args: {
  readonly session: SolidSession;
  readonly feature: BridgeFeature;
  readonly ptA: KernelBridgePoint;
  readonly built: readonly KernelShapeSummary[];
  readonly lineage: ReadonlyMap<NodeId, ReadonlySet<NodeId>>;
}): {
  readonly hit: BridgeRayHitInfo | null;
  readonly selfIntersection: BridgeSelfIntersectionInfo | null;
} {
  const { session, feature, ptA, built, lineage } = args;
  const dirVec = supportDirectionVector(feature.direction ?? '-z');
  const preferredId = ptA.ownerBodyId ?? feature.targetBodyIds?.[0];
  const candidates = resolveCandidateBodies(built, lineage, preferredId);
  let bestHit: BridgeRayHitInfo | null = null;
  let bestSelf: BridgeSelfIntersectionInfo | null = null;
  for (const body of candidates) {
    const shape = requireShape(session, body.handleId, 'for Bridge support ray-cast');
    const mesh = shapeToRaycastMesh(shape);
    const res = castBridgeSupportRay(
      ptA.pointMm,
      dirVec,
      mesh,
      body.featureId ?? preferredId ?? null,
    );
    if (res.hit && (!bestHit || res.hit.distanceMm < bestHit.distanceMm)) {
      bestHit = res.hit;
    }
    if (res.selfIntersection && (!bestSelf || res.selfIntersection.lengthMm > bestSelf.lengthMm)) {
      bestSelf = res.selfIntersection;
    }
  }
  return { hit: bestHit, selfIntersection: bestSelf };
}

/** Checks whether a Two-nodes segment intersects existing body material in the OCCT session. */
export function detectOcctSegmentSelfIntersection(args: {
  readonly session: SolidSession;
  readonly ptA: KernelBridgePoint;
  readonly ptB: KernelBridgePoint;
  readonly built: readonly KernelShapeSummary[];
}): BridgeSelfIntersectionInfo | null {
  let best: BridgeSelfIntersectionInfo | null = null;
  for (const body of args.built) {
    const shape = requireShape(args.session, body.handleId, 'for Bridge self-intersection check');
    const hit = detectBridgeSegmentSelfIntersection(
      args.ptA.pointMm,
      args.ptB.pointMm,
      shapeToRaycastMesh(shape),
      body.featureId,
    );
    if (hit && (!best || hit.lengthMm > best.lengthMm)) best = hit;
  }
  return best;
}

function addVec3(a: Vec3Mm, b: Vec3, scale = 1): Vec3Mm {
  return { x: a.x + b.x * scale, y: a.y + b.y * scale, z: a.z + b.z * scale };
}

function buildTaperLoftSolid(args: {
  readonly feature: BridgeFeature;
  readonly customProfile: KernelProfile2D | undefined;
  readonly startMm: Vec3Mm;
  readonly endMm: Vec3Mm;
  readonly right: Vec3;
  readonly axis: Vec3;
}): Shape3D {
  const { feature, customProfile, startMm, endMm, right, axis } = args;
  const planeA = new Plane(
    [startMm.x, startMm.y, startMm.z],
    [right.x, right.y, right.z],
    [axis.x, axis.y, axis.z],
  );
  const planeB = new Plane(
    [endMm.x, endMm.y, endMm.z],
    [right.x, right.y, right.z],
    [axis.x, axis.y, axis.z],
  );
  const sketchesA: Sketch[] = [];
  const sketchesB: Sketch[] = [];
  let consumed = false;
  try {
    const drawA = buildBridgeProfileDrawing(feature, customProfile, 1);
    const drawB = buildBridgeProfileDrawing(feature, customProfile, 0.5);
    for (const s of extractSketches(drawA.sketchOnPlane(planeA)))
      sketchesA.push(s as unknown as Sketch);
    for (const s of extractSketches(drawB.sketchOnPlane(planeB)))
      sketchesB.push(s as unknown as Sketch);
    if (sketchesA.length === 0 || sketchesA.length !== sketchesB.length) {
      throw new KernelError('kernel-error', 'Could not loft tapered support profile.', feature.id);
    }
    const solids: Shape3D[] = [];
    consumed = true;
    for (let i = 0; i < sketchesA.length; i += 1) {
      const a = sketchesA[i];
      const b = sketchesB[i];
      if (!a || !b) continue;
      solids.push(a.loftWith([b], { ruled: true }));
    }
    return fuseAll(solids);
  } finally {
    if (!consumed) {
      for (const s of sketchesA) s.delete();
      for (const s of sketchesB) s.delete();
    }
    planeA.delete();
    planeB.delete();
  }
}

function profileFootSizeMm(
  feature: BridgeFeature,
  customProfile: KernelProfile2D | undefined,
): number {
  if (feature.profile.kind === 'rect') {
    return Math.max(feature.profile.widthMm, feature.profile.thicknessMm);
  }
  if (feature.profile.kind === 'round') return feature.profile.diameterMm;
  if (!customProfile) return 10;
  return Math.max(
    customProfile.boundsMm.maxX - customProfile.boundsMm.minX,
    customProfile.boundsMm.maxY - customProfile.boundsMm.minY,
  );
}

function buildFootPadSolid(args: {
  readonly feature: BridgeFeature;
  readonly customProfile: KernelProfile2D | undefined;
  readonly footStart: Vec3Mm;
  readonly right: Vec3;
  readonly axis: Vec3;
  readonly totalFootLen: number;
}): Shape3D {
  const { feature, customProfile, footStart, right, axis, totalFootLen } = args;
  const plane = new Plane(
    [footStart.x, footStart.y, footStart.z],
    [right.x, right.y, right.z],
    [axis.x, axis.y, axis.z],
  );
  const vec = new Vector([axis.x * totalFootLen, axis.y * totalFootLen, axis.z * totalFootLen]);
  try {
    return extrudeBridgeDrawing(buildBridgeProfileDrawing(feature, customProfile, 1.5), plane, vec);
  } finally {
    vec.delete();
    plane.delete();
  }
}

function buildSupportShaftSolid(args: {
  readonly feature: BridgeFeature;
  readonly customProfile: KernelProfile2D | undefined;
  readonly frame: NonNullable<ReturnType<typeof computeBridgeFrame>>;
}): Shape3D {
  const { feature, customProfile, frame } = args;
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

/** Builds a Support-mode solid (`None` prism, `Taper` 50% loft, or `Foot` 1.5x base pad) in OCCT. */
export function createSupportSolid(args: {
  readonly feature: BridgeFeature;
  readonly ptA: KernelBridgePoint;
  readonly hit: BridgeRayHitInfo;
  readonly customProfile: KernelProfile2D | undefined;
}): Shape3D {
  const { feature, ptA, hit, customProfile } = args;
  const dir = supportDirectionVector(feature.direction ?? '-z');
  const gap = Math.max(0, feature.breakawayGapMm ?? 0);
  const effectiveLen = hit.distanceMm - gap;
  if (!Number.isFinite(effectiveLen) || effectiveLen < MIN_BRIDGE_LENGTH_MM) {
    throw new KernelError(
      'invalid-input',
      'Support length is too short after contact gap.',
      feature.id,
    );
  }
  const startExt =
    feature.operation === 'join' ? Math.min(JOIN_END_EXTENSION_MM, effectiveLen * 0.25) : 0;
  const endExt =
    feature.operation === 'join' && gap === 0
      ? Math.min(JOIN_END_EXTENSION_MM, effectiveLen * 0.25)
      : 0;
  const startPt = addVec3(ptA.pointMm, dir, -startExt);
  const endPt = addVec3(ptA.pointMm, dir, effectiveLen + endExt);
  const frame = computeBridgeFrame(startPt, endPt, ptA.normal, feature.rotationDeg, 0);
  if (!frame) {
    throw new KernelError('invalid-input', 'Support direction frame is degenerate.', feature.id);
  }
  const contactEnd = feature.contactEnd ?? 'none';
  if (contactEnd === 'taper') {
    return buildTaperLoftSolid({
      feature,
      customProfile,
      startMm: frame.startMm,
      endMm: frame.endMm,
      right: frame.right,
      axis: frame.axis,
    });
  }
  const shaft = buildSupportShaftSolid({ feature, customProfile, frame });
  if (contactEnd !== 'foot') return shaft;
  const footH = Math.min(
    Math.max(2, profileFootSizeMm(feature, customProfile) * 0.4),
    effectiveLen * 0.3,
  );
  const footPad = buildFootPadSolid({
    feature,
    customProfile,
    footStart: addVec3(ptA.pointMm, dir, effectiveLen - footH),
    right: frame.right,
    axis: frame.axis,
    totalFootLen: footH + endExt,
  });
  try {
    return shaft.fuse(footPad);
  } finally {
    shaft.delete();
    footPad.delete();
  }
}
