import { isIdentityScale, isZeroVec3Deg, type NodeId, type ProjectDocument } from '@3da/core';
import type { ModelSelectionRef, MoveGizmoRenderState, WorldSolidMesh } from '@3da/render';
import { getImportedBodies } from '../files/importRegistry';
import { isSelectionRefShown, resolveBodyNodeForFeature } from './partSketchInput';
import type { BodyMeshView } from './rebuildController';

/** Structural equality for two arrays of viewport selection references. */
export function sameSelectionRefs(
  a: readonly ModelSelectionRef[],
  b: readonly ModelSelectionRef[],
): boolean {
  if (a === b) return true;
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i += 1) {
    const x = a[i];
    const y = b[i];
    if (
      !x ||
      !y ||
      x.kind !== y.kind ||
      x.handleId !== y.handleId ||
      x.sketchId !== y.sketchId ||
      x.faceId !== y.faceId ||
      x.edgeId !== y.edgeId ||
      x.vertexId !== y.vertexId
    ) {
      return false;
    }
  }
  return true;
}

function findOwningParametricInstance(doc: ProjectDocument, featureId: NodeId) {
  return (doc.parametricObjects ?? []).find((inst) => inst.ownedFeatureIds.includes(featureId));
}

function resolveParametricSuccessorView(
  prevDoc: ProjectDocument,
  nextDoc: ProjectDocument,
  prevMeshes: readonly BodyMeshView[],
  nextMeshes: readonly BodyMeshView[],
  prevFeatureId: NodeId,
): BodyMeshView | undefined {
  const prevInst = findOwningParametricInstance(prevDoc, prevFeatureId);
  if (!prevInst) return undefined;
  const nextInst = (nextDoc.parametricObjects ?? []).find((inst) => inst.id === prevInst.id);
  if (!nextInst) return undefined;
  const prevSlots = prevMeshes.filter(
    (m) => m.featureId !== null && prevInst.ownedFeatureIds.includes(m.featureId),
  );
  const slotIdx = prevSlots.findIndex((m) => m.featureId === prevFeatureId);
  const nextSlots = nextMeshes.filter(
    (m) => m.featureId !== null && nextInst.ownedFeatureIds.includes(m.featureId),
  );
  if (nextSlots.length === 0) return undefined;
  return slotIdx >= 0 ? (nextSlots[slotIdx] ?? nextSlots[0]) : nextSlots[0];
}

function findSuccessorMeshView(
  prevDoc: ProjectDocument,
  nextDoc: ProjectDocument,
  prevMeshes: readonly BodyMeshView[],
  nextMeshes: readonly BodyMeshView[],
  handleId: string,
): { readonly prevView: BodyMeshView | undefined; readonly nextView: BodyMeshView | undefined } {
  const prevView = prevMeshes.find((m) => m.handleId === handleId);
  const exact = nextMeshes.find((m) => m.handleId === handleId);
  if (!prevView) {
    return { prevView: undefined, nextView: exact };
  }
  if (exact && (prevView.featureId === null || exact.featureId === prevView.featureId)) {
    return { prevView, nextView: exact };
  }
  if (prevView.featureId) {
    const byFeature = nextMeshes.find((m) => m.featureId === prevView.featureId);
    if (byFeature) return { prevView, nextView: byFeature };
    const prevBodyId = resolveBodyNodeForFeature(prevDoc, prevView.featureId);
    if (prevBodyId) {
      const byBody = nextMeshes.find(
        (m) =>
          m.featureId !== null && resolveBodyNodeForFeature(nextDoc, m.featureId) === prevBodyId,
      );
      if (byBody) return { prevView, nextView: byBody };
    }
    const byParam = resolveParametricSuccessorView(
      prevDoc,
      nextDoc,
      prevMeshes,
      nextMeshes,
      prevView.featureId,
    );
    if (byParam) return { prevView, nextView: byParam };
  }
  return { prevView, nextView: exact };
}

function remapSubElementRef(
  ref: ModelSelectionRef,
  prevView: BodyMeshView | undefined,
  nextView: BodyMeshView,
): ModelSelectionRef | null {
  if (ref.kind === 'body') {
    return nextView.handleId === ref.handleId ? ref : { ...ref, handleId: nextView.handleId };
  }
  const sameTessellation =
    prevView !== undefined &&
    prevView.mesh.meshVersion !== undefined &&
    nextView.mesh.meshVersion === prevView.mesh.meshVersion;
  if (ref.kind === 'face') {
    if (
      sameTessellation &&
      ref.faceId !== undefined &&
      nextView.mesh.faceGroups?.some((g) => g.faceId === ref.faceId)
    ) {
      return nextView.handleId === ref.handleId ? ref : { ...ref, handleId: nextView.handleId };
    }
    const prevRole =
      ref.faceId !== undefined
        ? prevView?.mesh.faceGroups?.find((g) => g.faceId === ref.faceId)?.role
        : undefined;
    if (prevRole) {
      const roleMatches = (nextView.mesh.faceGroups ?? []).filter((g) => g.role === prevRole);
      if (roleMatches.length === 1 && roleMatches[0]) {
        return { ...ref, handleId: nextView.handleId, faceId: roleMatches[0].faceId };
      }
    }
    return null;
  }
  if (ref.kind === 'edge') {
    if (
      sameTessellation &&
      ref.edgeId !== undefined &&
      nextView.mesh.edgeGroups?.some((g) => g.edgeId === ref.edgeId)
    ) {
      return nextView.handleId === ref.handleId ? ref : { ...ref, handleId: nextView.handleId };
    }
    return null;
  }
  if (
    ref.kind === 'vertex' &&
    sameTessellation &&
    ref.vertexId !== undefined &&
    ref.vertexId >= 0 &&
    ref.vertexId * 3 + 2 < nextView.mesh.positionsMm.length
  ) {
    return nextView.handleId === ref.handleId ? ref : { ...ref, handleId: nextView.handleId };
  }
  return null;
}

/**
 * Reconciles selected/hovered refs after a document or kernel rebuild:
 * remaps body handles and stable face roles across rebuilds, and drops stale edge/vertex
 * highlights when a body's tessellation changes.
 */
export function reconcileSelectionRefsOnRebuild(args: {
  readonly prevDoc: ProjectDocument;
  readonly nextDoc: ProjectDocument;
  readonly prevMeshes: readonly BodyMeshView[];
  readonly nextMeshes: readonly BodyMeshView[];
  readonly refs: readonly ModelSelectionRef[];
}): ModelSelectionRef[] {
  const { prevDoc, nextDoc, prevMeshes, nextMeshes, refs } = args;
  const out: ModelSelectionRef[] = [];
  const seenKeys = new Set<string>();
  for (const ref of refs) {
    const importedMatch = getImportedBodies().find(
      (record) => record.kernelHandleId === ref.handleId || record.bodyId === ref.handleId,
    );
    if (
      ref.kind === 'sketch' ||
      ref.handleId.startsWith('mesh:') ||
      ref.handleId.startsWith('import:') ||
      importedMatch !== undefined
    ) {
      const checkRef = importedMatch ? { ...ref, handleId: `import:${importedMatch.bodyId}` } : ref;
      if (isSelectionRefShown(nextDoc, checkRef, nextMeshes)) out.push(ref);
      continue;
    }
    const { prevView, nextView } = findSuccessorMeshView(
      prevDoc,
      nextDoc,
      prevMeshes,
      nextMeshes,
      ref.handleId,
    );
    if (!nextView) {
      if (nextMeshes.length === 0 && isSelectionRefShown(nextDoc, ref, nextMeshes)) out.push(ref);
      continue;
    }
    if (!isSelectionRefShown(nextDoc, { ...ref, handleId: nextView.handleId }, nextMeshes)) {
      continue;
    }
    const mapped = remapSubElementRef(ref, prevView, nextView);
    if (!mapped) continue;
    const dedupeKey = `${mapped.kind}:${mapped.handleId}:${String(mapped.faceId ?? '')}:${String(mapped.edgeId ?? '')}:${String(mapped.vertexId ?? '')}`;
    if (seenKeys.has(dedupeKey)) continue;
    seenKeys.add(dedupeKey);
    out.push(mapped);
  }
  return out;
}

function isMoveGizmoDisplaced(gizmo: MoveGizmoRenderState | null | undefined): boolean {
  if (!gizmo) return false;
  return (
    Math.hypot(gizmo.deltaMm.x, gizmo.deltaMm.y, gizmo.deltaMm.z) > 1e-6 ||
    !isZeroVec3Deg(gizmo.rotationDeg) ||
    !isIdentityScale(gizmo.scale)
  );
}

/**
 * Collects body handles whose committed geometry is visually superseded by an active live ghost
 * (parametric object editing preview or non-zero Move/Rotate/Scale transform) so stale orange
 * selection highlights do not remain behind the live preview.
 */
export function collectSuppressedEditingHandles(args: {
  readonly doc: ProjectDocument | undefined;
  readonly solids: readonly WorldSolidMesh[] | undefined;
  readonly editingParamInstanceId?: NodeId | null | undefined;
  readonly moveGizmo?: MoveGizmoRenderState | null | undefined;
}): ReadonlySet<string> {
  const out = new Set<string>();
  const { doc, solids, editingParamInstanceId, moveGizmo } = args;
  if (editingParamInstanceId && doc && solids) {
    const inst = (doc.parametricObjects ?? []).find((item) => item.id === editingParamInstanceId);
    if (inst) {
      const owned = new Set(inst.ownedFeatureIds);
      for (const s of solids) {
        if (s.featureId && owned.has(s.featureId)) out.add(s.handleId);
      }
    }
  }
  if (isMoveGizmoDisplaced(moveGizmo)) {
    for (const h of moveGizmo?.movingHandleIds ?? []) out.add(h);
  }
  return out;
}

/** Filters viewport selection/hover refs to exclude handles temporarily superseded by a live preview. */
export function filterRenderedSelectionRefs(
  refs: readonly ModelSelectionRef[] | undefined,
  suppressedHandles: ReadonlySet<string>,
): readonly ModelSelectionRef[] | undefined {
  if (!refs || suppressedHandles.size === 0) return refs;
  const filtered = refs.filter((ref) => !suppressedHandles.has(ref.handleId));
  return filtered.length === refs.length ? refs : filtered;
}
