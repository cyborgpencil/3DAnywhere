import {
  IDENTITY_SCALE,
  getComponentNode,
  isIdentityScale,
  isUniformScale,
  isZeroVec3Deg,
  setActiveSketchCommand,
  type MoveFeature,
  type ProjectDocument,
  type Vec3,
  type Vec3Mm,
} from '@3da/core';
import type { RebuildResult } from '@3da/kernel';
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
import { getImportedBodies } from '../files/importRegistry';
import { canonicalSolidTargetId, stripSolidHandlePrefix } from './importedBodyTransforms';
import { computeSelectionCenterMm, computeSolidsAabbCenter } from './moveGizmoPivot';
import type { CustomOriginPoint } from './useMoveSessionState';
export {
  buildMovePreviewFeatureList,
  computeMoveEditBasePivot,
  moveValuesDiffer,
  useMoveEditPreview,
} from './moveGizmoEditPreview';
import { computeMoveEditBasePivot } from './moveGizmoEditPreview';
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
  readonly setSelectedSolids?:
    ((fn: (current: ModelSelectionRef[]) => ModelSelectionRef[]) => void) | undefined;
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
  readonly customOriginRef: { current: CustomOriginPoint | null };
  readonly defaultPivotRef: { current: Vec3Mm | null };
  readonly applyingRef: { current: boolean };
  readonly editingFeatureRef: { current: MoveFeature | null };
  readonly pendingReselectRef: { current: readonly string[] | null };
  readonly pendingReselectAfterResultRef: { current: RebuildResult | null };
  readonly setOpen: (v: boolean) => void;
  readonly setMode: (m: GizmoMode) => void;
  readonly setEditingFeature: (f: MoveFeature | null) => void;
  readonly setPriorMeshes: (m: readonly WorldSolidMesh[]) => void;
  readonly setPivotMm: (p: Vec3Mm | null) => void;
  readonly setDefaultPivotSync: (p: Vec3Mm | null) => void;
  readonly setCustomOriginSync: (o: CustomOriginPoint | null) => void;
  readonly setPickOriginActiveSync: (v: boolean) => void;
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
  const resolvedPivot =
    pivot ??
    computeSelectionCenterMm(deps.solids, deps.selectedSolids) ??
    computeSolidsAabbCenter(deps.solids, handles);
  if (deps.doc.activeSketchId !== null || resolvedPivot === null || handles.length === 0) {
    deps.showToast('Select a solid to move', 'warn');
    return;
  }
  if (overrideHandles && overrideHandles.length > 0) {
    deps.setSelectedSolids?.(() => handles.map((handleId) => ({ kind: 'body', handleId })));
  }
  deps.onBeforeOpen();
  void loadWorldView().catch(() => undefined);
  void loadMoveFeature().catch(() => undefined);
  st.resetTransient();
  st.editingFeatureRef.current = null;
  st.setEditingFeature(null);
  st.setPriorMeshes([]);
  st.setCustomOriginSync(null);
  st.setPickOriginActiveSync(false);
  st.setDefaultPivotSync(resolvedPivot);
  st.setPivotMm(resolvedPivot);
  st.setTargetHandleIds(handles);
  const imported = getImportedBodies();
  st.targetFeatureIdsRef.current = handles
    .map((id) => {
      const solid = deps.solids.find((s) => s.handleId === id);
      return solid ? canonicalSolidTargetId(solid, imported) : null;
    })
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
    deps.runtime.store.applyTransient(setActiveSketchCommand(null));
  }
  deps.setAppMode?.('model');
  deps.onBeforeOpen();
  void loadWorldView().catch(() => undefined);
  void loadMoveFeature().catch(() => undefined);
  const { handles, basePivotMm } = computeMoveEditBasePivot(deps.solids, feature, deps.doc);
  const prior = handles
    .map((id) => deps.solids.find((s) => s.handleId === id))
    .filter((s): s is WorldSolidMesh => s !== undefined);
  const featureScale = feature.scale ?? IDENTITY_SCALE;
  st.resetTransient();
  st.editingFeatureRef.current = feature;
  st.setEditingFeature(feature);
  st.setPriorMeshes(prior);
  st.setDefaultPivotSync(basePivotMm);
  if (feature.pivotMm) {
    const customPivot = { ...feature.pivotMm };
    st.setCustomOriginSync({ pointMm: customPivot, label: 'Custom origin' });
    st.setPivotMm(customPivot);
  } else {
    st.setCustomOriginSync(null);
    st.setPivotMm(basePivotMm);
  }
  st.setPickOriginActiveSync(false);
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

function hasKernelTargetFeature(doc: ProjectDocument, targetIds: readonly string[]): boolean {
  const comp = getComponentNode(doc, doc.activeComponentId);
  const features = comp?.features ?? [];
  return targetIds.some((id) => {
    if (features.some((f) => f.kind !== 'move' && f.id === id)) return true;
    const dot = id.lastIndexOf('.');
    if (dot <= 0) return false;
    const base = features.find((f) => f.id === id.slice(0, dot));
    return (
      base !== undefined &&
      (base.kind === 'split' || base.kind === 'linear-pattern' || base.kind === 'circular-pattern')
    );
  });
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
  commitPivotMm: Vec3Mm | null,
): void {
  const editing = st.editingFeatureRef.current;
  if (editing !== null) {
    const customPivot = st.customOriginRef.current?.pointMm ?? null;
    const opts = {
      ...(isZeroVec3Deg(rotation) ? {} : { rotationDeg: rotation }),
      ...(isIdentityScale(scale) ? {} : { scale }),
      pivotMm: customPivot,
    };
    const res = mod.applyMoveEdit(
      editing.id,
      delta,
      { store: deps.runtime.store, solver: deps.runtime.solver, nextId: deps.runtime.nextId },
      opts,
    );
    if (!res.ok) {
      deps.showToast(res.message, 'warn');
      return;
    }
    if (editing.targetIds.length > 0) {
      st.pendingReselectAfterResultRef.current = hasKernelTargetFeature(
        deps.runtime.store.getDocument(),
        editing.targetIds,
      )
        ? deps.runtime.model.rebuild.getLastResult()
        : null;
      st.pendingReselectRef.current = editing.targetIds;
    }
    st.closeSession();
    deps.showToast('Transform applied');
    return;
  }
  const res = mod.applyMoveDeltaResult(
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
    commitPivotMm,
  );
  if (!res.ok) {
    deps.showToast(res.message, 'warn');
    return;
  }
  if (featureIds.length > 0) {
    st.pendingReselectAfterResultRef.current = hasKernelTargetFeature(
      deps.runtime.store.getDocument(),
      featureIds,
    )
      ? deps.runtime.model.rebuild.getLastResult()
      : null;
    st.pendingReselectRef.current = featureIds;
  }
  st.closeSession();
  deps.showToast('Transform applied');
}

export function resolveCommitPivotMm(args: {
  readonly customPivotMm: Vec3Mm | null;
  readonly defaultPivotMm: Vec3Mm | null;
  readonly selectedSolids: readonly ModelSelectionRef[];
  readonly targetHandleIds: readonly string[];
}): Vec3Mm | null {
  if (args.customPivotMm) return args.customPivotMm;
  const multiOrSubElement =
    args.targetHandleIds.length > 1 || args.selectedSolids.some((s) => s.kind !== 'body');
  return multiOrSubElement ? args.defaultPivotMm : null;
}

export function executeApplyMove(deps: GizmoLifecycleDeps, st: GizmoLifecycleState): void {
  if (!st.open) return;
  const handles = st.targetHandleIds;
  const imported = getImportedBodies();
  const featureIds = handles
    .map((id) => {
      const solid = deps.solids.find((s) => s.handleId === id);
      return solid ? canonicalSolidTargetId(solid, imported) : null;
    })
    .filter((id): id is string => id !== null);
  const targetRefs: ModelSelectionRef[] = handles.map((handleId) => ({
    kind: 'body' as const,
    handleId,
  }));
  const solids = deps.solids;
  const delta = st.deltaRef.current;
  const rotation = st.rotationRef.current;
  const scale = st.scaleRef.current;
  const commitPivotMm = resolveCommitPivotMm({
    customPivotMm: st.customOriginRef.current?.pointMm ?? null,
    defaultPivotMm: st.defaultPivotRef.current,
    selectedSolids: deps.selectedSolids,
    targetHandleIds: handles,
  });
  const loaded = getLoadedMoveFeature();
  if (loaded) {
    commitGizmoMove(
      loaded,
      deps,
      st,
      featureIds,
      targetRefs,
      solids,
      delta,
      rotation,
      scale,
      commitPivotMm,
    );
    return;
  }
  if (st.applyingRef.current) return;
  st.applyingRef.current = true;
  void loadMoveFeature().then(
    (mod) => {
      st.applyingRef.current = false;
      commitGizmoMove(
        mod,
        deps,
        st,
        featureIds,
        targetRefs,
        solids,
        delta,
        rotation,
        scale,
        commitPivotMm,
      );
    },
    () => {
      st.applyingRef.current = false;
      deps.showToast('Transform tool could not be loaded', 'warn');
    },
  );
}

function findFeatureLabelForSolidId(doc: ProjectDocument, fId: string): string | null {
  const stripped = stripSolidHandlePrefix(fId);
  const body = Object.values(doc.nodes).find(
    (n) => n.kind === 'body' && (n.sourceFeatureId === fId || n.id === fId || n.id === stripped),
  );
  if (body) return body.name;
  const comp = getComponentNode(doc, doc.activeComponentId);
  const features = comp?.features ?? [];
  const exact = features.find((f) => f.id === fId);
  if (exact) return exact.name;
  const dot = fId.lastIndexOf('.');
  if (dot > 0) {
    const base = features.find((f) => f.id === fId.slice(0, dot));
    if (base) return `${base.name} (${fId.slice(dot + 1)})`;
  }
  return null;
}

/** Resolves a human-readable target label (e.g. "Body 1") for a MoveFeature or selected handles. */
export function resolveTransformTargetLabel(
  doc: ProjectDocument,
  solids: readonly WorldSolidMesh[],
  targetHandleIds: readonly string[],
): string {
  const names: string[] = [];
  const seenFeatures = new Set<string>();
  const imported = getImportedBodies();
  for (const hId of targetHandleIds) {
    const solid = solids.find((s) => s.handleId === hId);
    if (!solid) continue;
    const fId = canonicalSolidTargetId(solid, imported);
    if (seenFeatures.has(fId)) continue;
    seenFeatures.add(fId);
    const label = findFeatureLabelForSolidId(doc, fId);
    if (label) names.push(label);
  }
  const [first] = names;
  if (names.length === 1 && first) return first;
  if (names.length > 1) return `${String(names.length)} bodies`;
  return '';
}

/** Resolves a human-readable target label (e.g. "Body 1") for a MoveFeature edit header. */
export function moveFeatureTargetLabel(doc: ProjectDocument, feature: MoveFeature): string {
  const names: string[] = [];
  for (const id of feature.targetIds) {
    const label = findFeatureLabelForSolidId(doc, id);
    if (label) names.push(label);
  }
  const [first] = names;
  if (names.length === 1 && first) return first;
  if (names.length > 1) return `${String(names.length)} solids`;
  return '';
}
