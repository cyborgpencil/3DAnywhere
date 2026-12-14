import {
  isIdentityScale,
  isZeroVec3Deg,
  rotateVec3EulerDeg,
  transformPointTransform,
  type ComponentNode,
  type Feature,
  type MoveFeature,
  type NodeId,
  type ProjectDocument,
  type RollbackTarget,
} from '@3da/core';
import { computeFaceXAxis, planesMatch } from './planeMath';
import type {
  BuiltFaceResults,
  FaceMatchResult,
  FacePlane,
  FacePlaneSource,
  FeatureTaggedFaces,
  ResolvedFacePlane,
  TaggedFaceRecord,
} from './types';

function activeTimelineSlice(
  features: readonly Feature[],
  rollback: RollbackTarget,
): readonly Feature[] {
  if (rollback.mode === 'start') return [];
  if (rollback.mode === 'end') return features;
  const idx = features.findIndex((f) => f.id === rollback.featureId);
  return idx === -1 ? features : features.slice(0, idx + 1);
}

type FeatureLocation = {
  readonly component: ComponentNode;
  readonly feature: Feature;
  readonly activeIndex: number;
  readonly activeFeatures: readonly Feature[];
};

function findFeatureInDocument(doc: ProjectDocument, featureId: NodeId): FeatureLocation | null {
  for (const node of Object.values(doc.nodes)) {
    if (node.kind !== 'component') continue;
    const idx = node.features.findIndex((f) => f.id === featureId);
    if (idx === -1) continue;
    const feature = node.features[idx];
    if (!feature) continue;
    const activeFeatures = activeTimelineSlice(node.features, node.rollback);
    const activeIndex = activeFeatures.findIndex((f) => f.id === featureId);
    return { component: node, feature, activeIndex, activeFeatures };
  }
  return null;
}

function applySolidMoveTransformToPlane(plane: FacePlane, move: MoveFeature): FacePlane {
  const hasRot = !isZeroVec3Deg(move.rotationDeg);
  const hasScale = !isIdentityScale(move.scale);
  if ((hasRot || hasScale) && move.pivotMm) {
    const nextOrigin = transformPointTransform(
      plane.originMm,
      move.pivotMm,
      move.deltaMm,
      move.rotationDeg,
      move.scale,
    );
    const nextNormal =
      hasRot && move.rotationDeg
        ? rotateVec3EulerDeg(plane.normal, move.rotationDeg)
        : plane.normal;
    const nextXAxis =
      hasRot && move.rotationDeg ? rotateVec3EulerDeg(plane.xAxis, move.rotationDeg) : plane.xAxis;
    return {
      originMm: nextOrigin,
      normal: nextNormal,
      xAxis: nextXAxis,
    };
  }
  const rotatedNormal =
    hasRot && move.rotationDeg ? rotateVec3EulerDeg(plane.normal, move.rotationDeg) : plane.normal;
  const rotatedXAxis =
    hasRot && move.rotationDeg ? rotateVec3EulerDeg(plane.xAxis, move.rotationDeg) : plane.xAxis;
  return {
    originMm: {
      x: plane.originMm.x + move.deltaMm.x,
      y: plane.originMm.y + move.deltaMm.y,
      z: plane.originMm.z + move.deltaMm.z,
    },
    normal: rotatedNormal,
    xAxis: hasRot ? rotatedXAxis : computeFaceXAxis(rotatedNormal),
  };
}

function applySolidMovesForFeature(
  activeFeatures: readonly Feature[],
  featureId: NodeId,
  basePlane: FacePlane,
): FacePlane {
  const seen = activeFeatures.findIndex((f) => f.id === featureId);
  const start = seen >= 0 ? seen + 1 : 0;
  let current = basePlane;
  for (let i = start; i < activeFeatures.length; i += 1) {
    const f = activeFeatures[i];
    if (f && !f.suppressed && f.kind === 'move' && f.targetKind === 'solid') {
      if (f.targetIds.includes(featureId)) {
        current = applySolidMoveTransformToPlane(current, f);
      }
    }
  }
  return current;
}

function collectLineageFeatureIds(
  activeFeatures: readonly Feature[],
  targetFeatureId: NodeId,
): Set<NodeId> {
  const byId = new Map<NodeId, Feature>();
  for (const f of activeFeatures) {
    if (!f.suppressed && f.kind !== 'move') {
      byId.set(f.id, f);
    }
  }
  const lineage = new Set<NodeId>();
  const stack: NodeId[] = [targetFeatureId];
  while (stack.length > 0) {
    const id = stack.pop();
    if (id === undefined || lineage.has(id)) continue;
    lineage.add(id);
    const dot = id.lastIndexOf('.');
    if (dot > 0) stack.push(id.slice(0, dot));
    const f = byId.get(id);
    if (!f) continue;
    if (
      f.kind === 'cut' ||
      f.kind === 'extrude' ||
      f.kind === 'revolve' ||
      f.kind === 'sweep' ||
      f.kind === 'loft' ||
      f.kind === 'bridge'
    ) {
      for (const tid of f.targetBodyIds ?? []) stack.push(tid);
    } else if (f.kind === 'fillet') {
      for (const edge of f.edges) stack.push(edge.featureId);
    } else if (f.kind === 'boolean') {
      stack.push(f.targetBodyId);
      for (const tid of f.toolBodyIds) stack.push(tid);
    } else if (
      f.kind === 'split' ||
      f.kind === 'linear-pattern' ||
      f.kind === 'circular-pattern' ||
      f.kind === 'mirror-body' ||
      f.kind === 'shell' ||
      f.kind === 'draft'
    ) {
      stack.push(f.bodyId);
    } else if (f.kind === 'direct-edit') {
      stack.push(f.bodyId, f.face.featureId);
    } else if (f.kind === 'hole') {
      stack.push(f.face.featureId);
      if (f.targetBodyId) stack.push(f.targetBodyId);
    }
  }
  return lineage;
}

function findReportTaggedFace(
  report: FeatureTaggedFaces | undefined,
  source: FacePlaneSource,
): NonNullable<FeatureTaggedFaces['taggedFaces']>[number] | undefined {
  if (!report || report.skipped || !report.taggedFaces) return undefined;
  return (
    report.taggedFaces.find(
      (f) => f.role === source.role && f.sourceFeatureId === source.featureId,
    ) ?? report.taggedFaces.find((f) => f.role === source.role && f.sourceFeatureId === undefined)
  );
}

function findStrictLiveFace(built: BuiltFaceResults, source: FacePlaneSource): FacePlane | null {
  for (const shape of built.shapes ?? []) {
    const exact = shape.faces?.find(
      (f) =>
        f.planar &&
        f.plane !== undefined &&
        f.role === source.role &&
        f.sourceFeatureId === source.featureId,
    );
    if (exact?.plane) return exact.plane;
  }
  for (const shape of built.shapes ?? []) {
    if (shape.featureId !== source.featureId) continue;
    const legacy = shape.faces?.find(
      (f) =>
        f.planar &&
        f.plane !== undefined &&
        f.role === source.role &&
        f.sourceFeatureId === undefined,
    );
    if (legacy?.plane) return legacy.plane;
  }
  return null;
}

function needsLiveFaceResolution(
  activeFeatures: readonly Feature[],
  source: FacePlaneSource,
): boolean {
  const seen = activeFeatures.findIndex((f) => f.id === source.featureId);
  const start = seen >= 0 ? seen + 1 : 0;
  for (let i = start; i < activeFeatures.length; i += 1) {
    const f = activeFeatures[i];
    if (!f || f.suppressed) continue;
    if (
      f.kind === 'direct-edit' &&
      f.face.featureId === source.featureId &&
      f.face.role === source.role
    ) {
      return true;
    }
    if (f.kind === 'move' && f.targetKind === 'solid') {
      const hasUnpivotedTransform =
        (!isZeroVec3Deg(f.rotationDeg) || !isIdentityScale(f.scale)) && !f.pivotMm;
      if (f.targetIds.includes(source.featureId) && hasUnpivotedTransform) return true;
      for (const tid of f.targetIds) {
        if (
          tid !== source.featureId &&
          collectLineageFeatureIds(activeFeatures, tid).has(source.featureId)
        ) {
          return true;
        }
      }
    }
  }
  return false;
}

function appendReportTaggedFaces(args: {
  readonly active: readonly Feature[];
  readonly limit: number;
  readonly lineage: ReadonlySet<NodeId> | null;
  readonly reportByFeature: ReadonlyMap<NodeId, FeatureTaggedFaces>;
  readonly skipLiveFaces: boolean;
  readonly seenKeys: Set<string>;
  readonly out: TaggedFaceRecord[];
}): void {
  const { active, limit, lineage, reportByFeature, skipLiveFaces, seenKeys, out } = args;
  for (let i = 0; i <= limit; i += 1) {
    const f = active[i];
    if (!f || f.suppressed || f.kind === 'move' || f.kind === 'fillet') continue;
    if (lineage && !lineage.has(f.id)) continue;
    const report = reportByFeature.get(f.id);
    if (!report || report.skipped || !report.taggedFaces) continue;
    for (const face of report.taggedFaces) {
      if (face.sourceFeatureId !== undefined && face.sourceFeatureId !== f.id) continue;
      if (
        skipLiveFaces &&
        needsLiveFaceResolution(active, { kind: 'face', featureId: f.id, role: face.role })
      ) {
        continue;
      }
      const key = `${f.id}|${face.role}`;
      if (seenKeys.has(key)) continue;
      seenKeys.add(key);
      out.push({
        featureId: f.id,
        role: face.role,
        plane: applySolidMovesForFeature(active, f.id, face.plane),
      });
    }
  }
}

/**
 * Collects role-tagged faces from active earlier features in a body's history, ordered earliest
 * to latest, with any active solid Move deltas applied.
 */
export function collectHistoryTaggedFaces(
  doc: ProjectDocument,
  built: BuiltFaceResults | null,
  targetFeatureId?: NodeId | null,
): TaggedFaceRecord[] {
  if (!built) return [];
  const reportByFeature = new Map(built.featureReports.map((r) => [r.featureId, r]));
  const ownerComp =
    targetFeatureId != null ? findFeatureInDocument(doc, targetFeatureId)?.component : undefined;
  const comp = ownerComp ?? doc.nodes[doc.activeComponentId];
  if (comp?.kind !== 'component') return [];
  const active = activeTimelineSlice(comp.features, comp.rollback);
  const targetIdx =
    targetFeatureId != null ? active.findIndex((f) => f.id === targetFeatureId) : active.length - 1;
  const limit = targetIdx >= 0 ? targetIdx : active.length - 1;
  const lineage =
    targetFeatureId != null && targetIdx >= 0
      ? collectLineageFeatureIds(active.slice(0, limit + 1), targetFeatureId)
      : null;

  const out: TaggedFaceRecord[] = [];
  const seenKeys = new Set<string>();
  appendReportTaggedFaces({
    active,
    limit,
    lineage,
    reportByFeature,
    skipLiveFaces: true,
    seenKeys,
    out,
  });
  const liveShape =
    targetFeatureId != null
      ? built.shapes?.find((s) => s.featureId === targetFeatureId)
      : undefined;
  for (const face of liveShape?.faces ?? []) {
    if (!face.planar || !face.plane || !face.role) continue;
    const fid = face.sourceFeatureId ?? targetFeatureId;
    if (!fid) continue;
    const key = `${fid}|${face.role}`;
    if (seenKeys.has(key)) continue;
    seenKeys.add(key);
    out.push({ featureId: fid, role: face.role, plane: face.plane });
  }
  appendReportTaggedFaces({
    active,
    limit,
    lineage,
    reportByFeature,
    skipLiveFaces: false,
    seenKeys,
    out,
  });
  return out;
}

/**
 * Matches a picked planar face plane against role-tagged faces of earlier features in history.
 * Returns the earliest feature id + role whose plane matches within 1e-6 rad and 1e-4 mm, or null.
 */
export function matchPickedFace(
  pickedPlane: FacePlane,
  candidates: readonly TaggedFaceRecord[],
): FaceMatchResult | null {
  for (const cand of candidates) {
    if (planesMatch(pickedPlane, cand.plane)) {
      return {
        featureId: cand.featureId,
        role: cand.role,
        plane: cand.plane,
      };
    }
  }
  return null;
}

/** Resolves a `PlaneSource { kind: 'face' }` from its source feature's own built output, with status. */
export function resolveFacePlaneStatus(
  doc: ProjectDocument,
  built: BuiltFaceResults | null,
  source: FacePlaneSource,
): ResolvedFacePlane {
  const loc = findFeatureInDocument(doc, source.featureId);
  if (!loc) {
    return {
      ok: false,
      reason: 'missing-feature',
      message: 'Sketch plane missing · source feature was deleted',
    };
  }
  if (loc.activeIndex === -1) {
    return {
      ok: false,
      reason: 'rolled-back-feature',
      message: `Sketch plane missing · ${loc.feature.name} is rolled back`,
    };
  }
  if (loc.feature.suppressed) {
    return {
      ok: false,
      reason: 'suppressed-feature',
      message: `Sketch plane missing · ${loc.feature.name} is suppressed`,
    };
  }
  if (!built) {
    return {
      ok: false,
      reason: 'not-built',
      message: `Sketch plane pending · ${loc.feature.name} has not rebuilt yet`,
    };
  }
  if (needsLiveFaceResolution(loc.activeFeatures, source)) {
    const livePlane = findStrictLiveFace(built, source);
    if (livePlane) {
      return { ok: true, plane: livePlane };
    }
  }
  const report = built.featureReports.find((r) => r.featureId === source.featureId);
  const match = findReportTaggedFace(report, source);
  if (match) {
    return {
      ok: true,
      plane: applySolidMovesForFeature(loc.activeFeatures, source.featureId, match.plane),
    };
  }
  const fallbackLive = findStrictLiveFace(built, source);
  if (fallbackLive) {
    return { ok: true, plane: fallbackLive };
  }
  return {
    ok: false,
    reason: 'missing-role',
    message:
      !report || report.skipped || !report.taggedFaces
        ? `Sketch plane missing · ${loc.feature.name} face is unavailable`
        : `Sketch plane missing · face role no longer exists on ${loc.feature.name}`,
  };
}

/** Pure resolver returning the `FacePlane` from the source feature's own built output, or `null`. */
export function resolveFacePlane(
  doc: ProjectDocument,
  built: BuiltFaceResults | null,
  source: FacePlaneSource,
): FacePlane | null {
  const res = resolveFacePlaneStatus(doc, built, source);
  return res.ok ? res.plane : null;
}

function featureDependsOnDirty(
  feature: Feature,
  dirtySketches: ReadonlySet<NodeId>,
  dirtyFeatures: ReadonlySet<NodeId>,
): boolean {
  switch (feature.kind) {
    case 'extrude':
      return dirtySketches.has(feature.sketchId);
    case 'cut':
      return (
        dirtySketches.has(feature.sketchId) ||
        feature.targetBodyIds.some((id) => dirtyFeatures.has(id))
      );
    case 'revolve':
      return (
        dirtySketches.has(feature.sketchId) ||
        (feature.axis.kind === 'line' &&
          feature.axis.sketchId !== undefined &&
          dirtySketches.has(feature.axis.sketchId)) ||
        (feature.targetBodyIds?.some((id) => dirtyFeatures.has(id)) ?? false)
      );
    case 'boolean':
      return (
        dirtyFeatures.has(feature.targetBodyId) ||
        feature.toolBodyIds.some((id) => dirtyFeatures.has(id))
      );
    case 'split':
    case 'linear-pattern':
    case 'shell':
    case 'draft':
    case 'circular-pattern':
    case 'mirror-body':
      return dirtyFeatures.has(feature.bodyId);
    case 'sweep':
      return (
        dirtySketches.has(feature.profileSketchId) ||
        dirtySketches.has(feature.pathSketchId) ||
        (feature.targetBodyIds?.some((id) => dirtyFeatures.has(id)) ?? false)
      );
    case 'loft':
      return (
        feature.profileSketchIds.some((id) => dirtySketches.has(id)) ||
        (feature.targetBodyIds?.some((id) => dirtyFeatures.has(id)) ?? false)
      );
    case 'direct-edit':
      return dirtyFeatures.has(feature.bodyId) || dirtyFeatures.has(feature.face.featureId);
    case 'fillet':
      return feature.edges.some((e) => dirtyFeatures.has(e.featureId));
    case 'hole':
      return (
        dirtyFeatures.has(feature.face.featureId) ||
        (feature.targetBodyId !== undefined && dirtyFeatures.has(feature.targetBodyId))
      );
    case 'move':
      return (
        feature.targetKind === 'solid' && feature.targetIds.some((id) => dirtyFeatures.has(id))
      );
    case 'bridge':
      return (
        dirtySketches.has(feature.nodeA.sketchId) ||
        (feature.nodeB !== undefined && dirtySketches.has(feature.nodeB.sketchId)) ||
        (feature.profile.kind === 'sketch' && dirtySketches.has(feature.profile.sketchId)) ||
        (feature.targetBodyIds?.some((id) => dirtyFeatures.has(id)) ?? false)
      );
  }
}

/**
 * Checks whether hosting `sketchId` on a face of `targetFeatureId` would create a direct or
 * transitive sketch ↔ feature dependency cycle.
 */
export function wouldSketchPlaneChangeCreateCycle(
  doc: ProjectDocument,
  sketchId: NodeId,
  targetFeatureId: NodeId,
): { readonly cycle: true; readonly featureName: string } | { readonly cycle: false } {
  const dirtySketches = new Set<NodeId>([sketchId]);
  const dirtyFeatures = new Set<NodeId>();
  const dirtyFeatureNames = new Map<NodeId, string>();
  const comp = doc.nodes[doc.activeComponentId];
  if (comp?.kind !== 'component') return { cycle: false };
  const active = activeTimelineSlice(comp.features, comp.rollback);

  let changed = true;
  while (changed) {
    changed = false;
    for (const f of active) {
      if (f.suppressed || dirtyFeatures.has(f.id)) continue;
      if (featureDependsOnDirty(f, dirtySketches, dirtyFeatures)) {
        dirtyFeatures.add(f.id);
        dirtyFeatureNames.set(f.id, f.name);
        changed = true;
      }
    }
    for (const node of Object.values(doc.nodes)) {
      if (node.kind !== 'sketch' || dirtySketches.has(node.id)) continue;
      const plane = doc.nodes[node.planeId];
      if (plane?.kind === 'plane' && plane.source.kind === 'face') {
        if (dirtyFeatures.has(plane.source.featureId)) {
          dirtySketches.add(node.id);
          changed = true;
        }
      }
    }
  }

  const featureName = dirtyFeatureNames.get(targetFeatureId);
  return featureName !== undefined ? { cycle: true, featureName } : { cycle: false };
}
