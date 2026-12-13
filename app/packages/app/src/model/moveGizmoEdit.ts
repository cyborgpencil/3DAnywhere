import { useEffect, useRef } from 'react';
import {
  IDENTITY_SCALE,
  getComponentNode,
  isIdentityScale,
  isUniformScale,
  isZeroVec3Deg,
  setActiveSketchCommand,
  type Feature,
  type MoveFeature,
  type NodeId,
  type ProjectDocument,
  type Vec3,
  type Vec3Mm,
} from '@3da/core';
import type {
  GizmoAxis,
  GizmoMode,
  GizmoSnapMode,
  ModelSelectionRef,
  WorldSolidMesh,
} from '@3da/render';
import type { MoveFieldKey } from '@3da/ui';
import {
  getLoadedMoveFeature,
  loadMoveFeature,
  type MoveFeatureModule,
} from '../move/moveFeatureLoader';
import type { AppRuntime } from '../runtime';
import { loadWorldView } from '../world/worldViewLoader';
import { computeSolidsAabbCenter } from './moveGizmoPivot';
import {
  MOVE_RX_KEY,
  MOVE_RY_KEY,
  MOVE_RZ_KEY,
  MOVE_SX_KEY,
  MOVE_SY_KEY,
  MOVE_SZ_KEY,
  MOVE_X_KEY,
  MOVE_Y_KEY,
  MOVE_Z_KEY,
} from './moveNumberPad';

export function fieldKeyForAxis(
  axis: GizmoAxis | null,
  kind: 'move' | 'rotate' | 'scale' = 'move',
): MoveFieldKey {
  if (kind === 'scale') {
    if (axis === 'y') return MOVE_SY_KEY;
    if (axis === 'z') return MOVE_SZ_KEY;
    return MOVE_SX_KEY;
  }
  if (kind === 'rotate') {
    if (axis === 'y') return MOVE_RY_KEY;
    if (axis === 'z') return MOVE_RZ_KEY;
    return MOVE_RX_KEY;
  }
  if (axis === 'y') return MOVE_Y_KEY;
  if (axis === 'z') return MOVE_Z_KEY;
  return MOVE_X_KEY;
}

export type GizmoLifecycleDeps = {
  readonly runtime: AppRuntime;
  readonly doc: ProjectDocument;
  readonly solids: readonly WorldSolidMesh[];
  readonly selectedSolids: readonly ModelSelectionRef[];
  readonly showToast: (text: string, tone?: 'success' | 'warn') => void;
  readonly setAppMode?: ((mode: 'model') => void) | undefined;
  readonly onBeforeOpen: () => void;
};

export type GizmoLifecycleState = {
  readonly open: boolean;
  readonly mode: GizmoMode;
  readonly targetHandleIds: readonly string[];
  readonly targetFeatureIdsRef: { current: readonly string[] };
  readonly deltaRef: { current: Vec3Mm };
  readonly rotationRef: { current: Vec3 };
  readonly scaleRef: { current: Vec3 };
  readonly applyingRef: { current: boolean };
  readonly editingFeatureRef: { current: MoveFeature | null };
  readonly pendingReselectRef: { current: readonly string[] | null };
  readonly setOpen: (v: boolean) => void;
  readonly setMode: (m: GizmoMode) => void;
  readonly setEditingFeature: (f: MoveFeature | null) => void;
  readonly setPriorMeshes: (m: readonly WorldSolidMesh[]) => void;
  readonly setPivotMm: (p: Vec3Mm | null) => void;
  readonly setTargetHandleIds: (h: readonly string[]) => void;
  readonly setDeltaSync: (d: Vec3Mm) => void;
  readonly setRotationSync: (r: Vec3) => void;
  readonly setScaleSync: (s: Vec3) => void;
  readonly setUniformScaleSync: (u: boolean) => void;
  readonly setSnapMode: (m: GizmoSnapMode) => void;
  readonly resetTransient: () => void;
  readonly closeSession: () => void;
};

export function executeOpenMove(
  deps: GizmoLifecycleDeps,
  st: GizmoLifecycleState,
  pivot: Vec3Mm | null,
  overrideHandles?: readonly string[],
  initialMode: GizmoMode = 'move',
): void {
  const handles = overrideHandles
    ? overrideHandles.filter((id) => deps.solids.some((s) => s.handleId === id))
    : Array.from(
        new Set(
          deps.selectedSolids
            .map((item) => item.handleId)
            .filter((id) => deps.solids.some((s) => s.handleId === id)),
        ),
      );
  const resolvedPivot = pivot ?? computeSolidsAabbCenter(deps.solids, handles);
  if (deps.doc.activeSketchId !== null || resolvedPivot === null || handles.length === 0) {
    deps.showToast('Select a solid to move', 'warn');
    return;
  }
  deps.onBeforeOpen();
  void loadWorldView().catch(() => undefined);
  void loadMoveFeature().catch(() => undefined);
  st.resetTransient();
  st.editingFeatureRef.current = null;
  st.setEditingFeature(null);
  st.setPriorMeshes([]);
  st.setPivotMm(resolvedPivot);
  st.setTargetHandleIds(handles);
  st.targetFeatureIdsRef.current = handles
    .map((id) => deps.solids.find((s) => s.handleId === id)?.featureId ?? null)
    .filter((id): id is string => id !== null);
  st.setUniformScaleSync(true);
  st.setMode(initialMode);
  st.setSnapMode('1mm');
  st.setOpen(true);
}

function initialModeForFeature(feature: MoveFeature): GizmoMode {
  const hasDelta = Math.hypot(feature.deltaMm.x, feature.deltaMm.y, feature.deltaMm.z) > 1e-6;
  const hasRot = !isZeroVec3Deg(feature.rotationDeg);
  const hasScale = !isIdentityScale(feature.scale);
  if (!hasDelta && hasScale && !hasRot) return 'scale';
  if (!hasDelta && hasRot && !hasScale) return 'rotate';
  return 'move';
}

export function executeOpenEditMove(
  deps: GizmoLifecycleDeps,
  st: GizmoLifecycleState,
  feature: MoveFeature,
): void {
  if (deps.runtime.store.getDocument().activeSketchId !== null) {
    deps.runtime.store.dispatch(setActiveSketchCommand(null));
  }
  deps.setAppMode?.('model');
  deps.onBeforeOpen();
  void loadWorldView().catch(() => undefined);
  void loadMoveFeature().catch(() => undefined);
  const { handles, basePivotMm } = computeMoveEditBasePivot(deps.solids, feature);
  const prior = handles
    .map((id) => deps.solids.find((s) => s.handleId === id))
    .filter((s): s is WorldSolidMesh => s !== undefined);
  const featureScale = feature.scale ?? IDENTITY_SCALE;
  st.resetTransient();
  st.editingFeatureRef.current = feature;
  st.setEditingFeature(feature);
  st.setPriorMeshes(prior);
  st.setPivotMm(basePivotMm);
  st.setTargetHandleIds(handles);
  st.targetFeatureIdsRef.current = [...feature.targetIds];
  st.setDeltaSync({ ...feature.deltaMm });
  st.setRotationSync({
    x: feature.rotationDeg?.x ?? 0,
    y: feature.rotationDeg?.y ?? 0,
    z: feature.rotationDeg?.z ?? 0,
  });
  st.setScaleSync({ ...featureScale });
  st.setUniformScaleSync(isUniformScale(featureScale));
  st.setMode(initialModeForFeature(feature));
  st.setSnapMode('1mm');
  st.setOpen(true);
}

function commitGizmoMove(
  mod: MoveFeatureModule,
  deps: GizmoLifecycleDeps,
  st: GizmoLifecycleState,
  featureIds: readonly string[],
  selectedSolids: readonly ModelSelectionRef[],
  solids: readonly WorldSolidMesh[],
  delta: Vec3Mm,
  rotation: Vec3,
  scale: Vec3,
): void {
  const editing = st.editingFeatureRef.current;
  if (editing !== null) {
    const opts = {
      ...(isZeroVec3Deg(rotation) ? {} : { rotationDeg: rotation }),
      ...(isIdentityScale(scale) ? {} : { scale }),
    };
    const res = mod.applyMoveEdit(
      editing.id,
      delta,
      { store: deps.runtime.store, solver: deps.runtime.solver, nextId: deps.runtime.nextId },
      Object.keys(opts).length > 0 ? opts : undefined,
    );
    if (!res.ok) {
      deps.showToast(res.message, 'warn');
      return;
    }
    if (editing.targetIds.length > 0) st.pendingReselectRef.current = editing.targetIds;
    st.closeSession();
    deps.showToast('Transform applied');
    return;
  }
  const moved = mod.applyGizmoMoveDelta(
    {
      solids: selectedSolids,
      solidMeshes: solids,
      store: deps.runtime.store,
      solver: deps.runtime.solver,
      nextId: deps.runtime.nextId,
    },
    delta,
    rotation,
    scale,
  );
  if (moved && featureIds.length > 0) st.pendingReselectRef.current = featureIds;
  st.closeSession();
  if (moved) deps.showToast('Transform applied');
}

export function executeApplyMove(deps: GizmoLifecycleDeps, st: GizmoLifecycleState): void {
  if (!st.open) return;
  const handles = st.targetHandleIds;
  const featureIds = handles
    .map((id) => deps.solids.find((s) => s.handleId === id)?.featureId ?? null)
    .filter((id): id is string => id !== null);
  const targetRefs: ModelSelectionRef[] = handles.map((handleId) => ({
    kind: 'body' as const,
    handleId,
  }));
  const solids = deps.solids;
  const delta = st.deltaRef.current;
  const rotation = st.rotationRef.current;
  const scale = st.scaleRef.current;
  const loaded = getLoadedMoveFeature();
  if (loaded) {
    commitGizmoMove(loaded, deps, st, featureIds, targetRefs, solids, delta, rotation, scale);
    return;
  }
  if (st.applyingRef.current) return;
  st.applyingRef.current = true;
  void loadMoveFeature().then(
    (mod) => {
      st.applyingRef.current = false;
      commitGizmoMove(mod, deps, st, featureIds, targetRefs, solids, delta, rotation, scale);
    },
    () => {
      st.applyingRef.current = false;
      deps.showToast('Transform tool could not be loaded', 'warn');
    },
  );
}

/** Replaces the edited MoveFeature's delta/rotation/scale in the feature list for live preview rebuild. */
export function buildMovePreviewFeatureList(
  features: readonly Feature[],
  editId: NodeId,
  deltaMm: Vec3Mm,
  rotationDeg: Vec3,
  scale: Vec3 = IDENTITY_SCALE,
): Feature[] {
  const hasRot = !isZeroVec3Deg(rotationDeg);
  const hasScale = !isIdentityScale(scale);
  return features.map((f) => {
    if (f.id !== editId || f.kind !== 'move') return f;
    const { id, kind, name, suppressed, targetKind, targetIds, sketchId } = f;
    return {
      id,
      kind,
      name,
      suppressed,
      targetKind,
      targetIds,
      ...(sketchId ? { sketchId } : {}),
      deltaMm: { ...deltaMm },
      ...(hasRot ? { rotationDeg: { ...rotationDeg } } : {}),
      ...(hasScale ? { scale: { ...scale } } : {}),
    };
  });
}

/** Computes the target solid handles and pre-move pivot for reopening an existing solid MoveFeature. */
export function computeMoveEditBasePivot(
  solids: readonly WorldSolidMesh[],
  feature: MoveFeature,
): { readonly handles: string[]; readonly basePivotMm: Vec3Mm } {
  const handles = solids
    .filter((s) => s.featureId !== null && feature.targetIds.includes(s.featureId))
    .map((s) => s.handleId);
  const afterPivot = computeSolidsAabbCenter(solids, handles) ?? { x: 0, y: 0, z: 0 };
  return {
    handles,
    basePivotMm: {
      x: afterPivot.x - feature.deltaMm.x,
      y: afterPivot.y - feature.deltaMm.y,
      z: afterPivot.z - feature.deltaMm.z,
    },
  };
}

/** True when the edited delta, rotation, or scale differs from the stored MoveFeature values. */
export function moveValuesDiffer(
  deltaMm: Vec3Mm,
  rotationDeg: Vec3,
  origDelta: Vec3Mm,
  origRot: Vec3,
  scale: Vec3 = IDENTITY_SCALE,
  origScale: Vec3 = IDENTITY_SCALE,
): boolean {
  return (
    Math.abs(deltaMm.x - origDelta.x) > 1e-6 ||
    Math.abs(deltaMm.y - origDelta.y) > 1e-6 ||
    Math.abs(deltaMm.z - origDelta.z) > 1e-6 ||
    Math.abs(rotationDeg.x - origRot.x) > 1e-6 ||
    Math.abs(rotationDeg.y - origRot.y) > 1e-6 ||
    Math.abs(rotationDeg.z - origRot.z) > 1e-6 ||
    Math.abs(scale.x - origScale.x) > 1e-6 ||
    Math.abs(scale.y - origScale.y) > 1e-6 ||
    Math.abs(scale.z - origScale.z) > 1e-6
  );
}

/** Resolves a human-readable target label (e.g. "Body 1") for a MoveFeature or selected handles. */
export function resolveTransformTargetLabel(
  doc: ProjectDocument,
  solids: readonly WorldSolidMesh[],
  targetHandleIds: readonly string[],
): string {
  const names: string[] = [];
  const seenFeatures = new Set<string>();
  for (const hId of targetHandleIds) {
    const fId = solids.find((s) => s.handleId === hId)?.featureId;
    if (!fId || seenFeatures.has(fId)) continue;
    seenFeatures.add(fId);
    const body = Object.values(doc.nodes).find(
      (n) => n.kind === 'body' && n.sourceFeatureId === fId,
    );
    if (body) {
      names.push(body.name);
      continue;
    }
    const comp = getComponentNode(doc, doc.activeComponentId);
    const feat = comp?.features.find((f) => f.id === fId);
    if (feat) names.push(feat.name);
  }
  const [first] = names;
  if (names.length === 1 && first) return first;
  if (names.length > 1) return `${String(names.length)} bodies`;
  return '';
}

/** Resolves a human-readable target label (e.g. "Body 1") for a MoveFeature edit header. */
export function moveFeatureTargetLabel(doc: ProjectDocument, feature: MoveFeature): string {
  const comp = getComponentNode(doc, doc.activeComponentId);
  const features = comp?.features ?? [];
  const names: string[] = [];
  for (const id of feature.targetIds) {
    const body = Object.values(doc.nodes).find(
      (n) => n.kind === 'body' && n.sourceFeatureId === id,
    );
    if (body) {
      names.push(body.name);
      continue;
    }
    const feat = features.find((f) => f.id === id);
    if (feat) names.push(feat.name);
  }
  const [first] = names;
  if (names.length === 1 && first) return first;
  if (names.length > 1) return `${String(names.length)} solids`;
  return '';
}

function clearEditPreview(
  runtime: AppRuntime,
  activeRef: { current: boolean },
  clearStore: boolean,
): void {
  if (activeRef.current) {
    activeRef.current = false;
    runtime.model.rebuild.clearPreview();
  }
  if (clearStore) runtime.model.externalToolPreview.set(null);
}

/** Drives live kernel rebuild preview + prior-pose ghost while editing a committed solid MoveFeature. */
export function useMoveEditPreview(args: {
  readonly runtime: AppRuntime;
  readonly doc: ProjectDocument;
  readonly open: boolean;
  readonly editingFeatureId: NodeId | null;
  readonly origDeltaMm: Vec3Mm;
  readonly origRotationDeg: Vec3;
  readonly origScale?: Vec3 | undefined;
  readonly deltaMm: Vec3Mm;
  readonly rotationDeg: Vec3;
  readonly scale?: Vec3 | undefined;
  readonly priorMeshes: readonly WorldSolidMesh[];
}): void {
  const {
    runtime,
    doc,
    open,
    editingFeatureId,
    origDeltaMm,
    origRotationDeg,
    origScale,
    deltaMm,
    rotationDeg,
    scale,
    priorMeshes,
  } = args;
  const activeRef = useRef(false);
  const changed =
    open &&
    editingFeatureId !== null &&
    moveValuesDiffer(
      deltaMm,
      rotationDeg,
      origDeltaMm,
      origRotationDeg,
      scale ?? IDENTITY_SCALE,
      origScale ?? IDENTITY_SCALE,
    );

  useEffect(() => {
    const store = runtime.model.externalToolPreview;
    if (!open || editingFeatureId === null || !changed) {
      clearEditPreview(runtime, activeRef, true);
      return;
    }
    const comp = getComponentNode(doc, doc.activeComponentId);
    const features = comp?.features ?? [];
    activeRef.current = true;
    store.set({
      editingFeatureId,
      tone: 'add',
      meshes: priorMeshes,
    });
    void runtime.model.rebuild
      .preview(
        buildMovePreviewFeatureList(features, editingFeatureId, deltaMm, rotationDeg, scale),
        'preview',
      )
      .catch(() => undefined);
  }, [changed, deltaMm, doc, editingFeatureId, open, priorMeshes, rotationDeg, runtime, scale]);

  useEffect(
    () => () => {
      clearEditPreview(runtime, activeRef, true);
    },
    [runtime],
  );
}
