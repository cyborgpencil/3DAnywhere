import { useCallback, useEffect, useMemo, useSyncExternalStore } from 'react';
import {
  IDENTITY_SCALE,
  clampScaleFactor,
  isFeatureEnabled,
  isIdentityScale,
  isUniformScale,
  isZeroVec3Deg,
  type CameraState,
  type MoveFeature,
  type NodeId,
  type ProjectDocument,
  type Vec3,
  type Vec3Mm,
} from '@3da/core';
import type {
  GizmoAxis,
  GizmoHandleId,
  GizmoMode,
  GizmoModifiers,
  GizmoSnapMode,
  ModelSelectionRef,
  MoveGizmoRenderState,
  WorldSolidMesh,
} from '@3da/render';
import type {
  ImperativeMoveGizmoSync,
  MoveAxisLabelOverlay,
  MoveFieldKey,
  MoveGizmoHandleAnchors,
  MoveReadoutOverlay,
} from '@3da/ui';
import type { AppRuntime } from '../runtime';
import {
  getLoadedWorldView,
  loadWorldView,
  subscribeWorldViewLoaded,
} from '../world/worldViewLoader';
import { computeSelectionCenterMm, computeSolidsAabbCenter } from './moveGizmoPivot';
import {
  executeApplyMove,
  executeOpenEditMove,
  executeOpenMove,
  fieldKeyForAxis,
  moveFeatureTargetLabel,
  resolveTransformTargetLabel,
  useMoveEditPreview,
} from './moveGizmoEdit';
import { useMoveDerivedView, usePublishMoveGizmoPreview } from './moveGizmoDerived';
import {
  buildGizmoDragKeyboardArgs,
  buildGizmoPointerHandlerArgs,
  NO_MODS,
  useDragKeyboardCapture,
  useMovePointerHandlers,
  ZERO_DELTA,
  ZERO_ROT,
} from './moveGizmoHooks';
import { useMoveSessionState, type CustomOriginPoint, type MoveState } from './useMoveSessionState';
import { usePersistentTargetSync } from './usePersistentTargetSync';

export type MoveGizmoSessionDeps = {
  readonly runtime: AppRuntime;
  readonly doc: ProjectDocument;
  readonly camera: CameraState;
  readonly getCamera?: (() => CameraState) | undefined;
  readonly viewport: { readonly width: number; readonly height: number };
  readonly solids: readonly WorldSolidMesh[];
  readonly selectedSolids: readonly ModelSelectionRef[];
  readonly setSelectedSolids: (fn: (current: ModelSelectionRef[]) => ModelSelectionRef[]) => void;
  readonly gridSizeMm: number;
  readonly showToast: (text: string, tone?: 'success' | 'warn') => void;
  readonly setAppMode?: ((mode: 'model') => void) | undefined;
  readonly onBeforeOpen: () => void;
  readonly onOpenNumericField?: ((key: MoveFieldKey) => void) | undefined;
};

export type MoveGizmoSession = {
  readonly open: boolean;
  readonly mode: GizmoMode;
  readonly editingFeatureId: NodeId | null;
  readonly editingFeatureName: string | null;
  readonly editingTargetName: string | null;
  readonly targetName: string;
  readonly noSelection: boolean;
  readonly canMove: boolean;
  readonly deltaMm: Vec3Mm;
  readonly rotationDeg: Vec3;
  readonly scale: Vec3;
  readonly uniformScale: boolean;
  readonly nonUniformCommitBlocked: boolean;
  readonly pivotMm: Vec3Mm | null;
  readonly customOrigin: CustomOriginPoint | null;
  readonly isCustomOrigin: boolean;
  readonly pickOriginActive: boolean;
  readonly snapMode: GizmoSnapMode;
  readonly activeAxis: GizmoAxis | null;
  readonly moveHint: string;
  readonly renderState: MoveGizmoRenderState | null;
  readonly hoveredHandle: GizmoHandleId | null;
  readonly activeHandle: GizmoHandleId | null;
  readonly labels: readonly MoveAxisLabelOverlay[];
  readonly anchors: MoveGizmoHandleAnchors | null;
  readonly readout: MoveReadoutOverlay | null;
  readonly imperativeSync?: ImperativeMoveGizmoSync | undefined;
  readonly getMode: () => GizmoMode;
  readonly getDeltaMm: () => Vec3Mm;
  readonly getRotationDeg: () => Vec3;
  readonly getScale: () => Vec3;
  readonly setMode: (mode: GizmoMode) => void;
  readonly toggleUniformScale: () => void;
  readonly togglePickOrigin: () => void;
  readonly cancelPickOrigin: () => void;
  readonly setCustomOrigin: (pointMm: Vec3Mm, label: string) => void;
  readonly resetOrigin: () => void;
  readonly openMove: (initialMode?: GizmoMode) => void;
  readonly openEditMove: (feature: MoveFeature) => void;
  readonly openMoveWithHandles: (handles: readonly string[], initialMode?: GizmoMode) => void;
  readonly toggleMove: () => void;
  readonly updateDeltaMm: (patch: Partial<Vec3Mm>) => void;
  readonly updateRotationDeg: (patch: Partial<Vec3>) => void;
  readonly updateScale: (patch: Partial<Vec3>) => void;
  readonly setSnapMode: (mode: GizmoSnapMode) => void;
  readonly applyMove: () => void;
  readonly cancelMove: () => void;
  readonly onHoverPointer: (point: { x: number; y: number }) => void;
  readonly onHoverEnd: () => void;
  readonly onDragStart: (point: { x: number; y: number }, modifiers: GizmoModifiers) => boolean;
  readonly onDragMove: (point: { x: number; y: number }, modifiers: GizmoModifiers) => void;
  readonly onDragEnd: () => void;
  readonly onRightClickCancel: () => void;
};

function executeCancelGizmoDrag(st: MoveState): void {
  const drag = st.dragRef.current;
  st.dragRef.current = null;
  st.typedBufferRef.current = null;
  st.setTypedBuffer(null);
  st.setActiveHandle(null);
  st.setModifiers(NO_MODS);
  if (!drag) return;
  st.setDeltaSync(drag.startDeltaMm);
  st.setRotationSync(drag.startRotationDeg);
  st.setScaleSync(drag.startScale);
  const atOrigin =
    Math.hypot(drag.startDeltaMm.x, drag.startDeltaMm.y, drag.startDeltaMm.z) < 1e-6 &&
    isZeroVec3Deg(drag.startRotationDeg) &&
    isIdentityScale(drag.startScale);
  if (atOrigin) st.setLastActiveHandle(null);
}

function useMoveOriginCallbacks(st: MoveState) {
  const togglePickOrigin = useCallback(() => {
    st.setPickOriginActiveSync(!st.pickOriginActiveRef.current);
  }, [st]);
  const cancelPickOrigin = useCallback(() => {
    st.setPickOriginActiveSync(false);
  }, [st]);
  const setCustomOrigin = useCallback(
    (pointMm: Vec3Mm, label: string) => {
      const clean = { x: pointMm.x, y: pointMm.y, z: pointMm.z };
      st.setCustomOriginSync({ pointMm: clean, label });
      st.setPickOriginActiveSync(false);
      st.setPivotMm(clean);
    },
    [st],
  );
  return { togglePickOrigin, cancelPickOrigin, setCustomOrigin };
}

function useMoveTransformCallbacks(st: MoveState, deps: MoveGizmoSessionDeps) {
  const origin = useMoveOriginCallbacks(st);
  const updateDeltaMm = useCallback(
    (patch: Partial<Vec3Mm>) => {
      st.setDeltaSync({
        x: patch.x ?? st.deltaRef.current.x,
        y: patch.y ?? st.deltaRef.current.y,
        z: patch.z ?? st.deltaRef.current.z,
      });
    },
    [st],
  );
  const updateRotationDeg = useCallback(
    (patch: Partial<Vec3>) => {
      st.setRotationSync({
        x: patch.x ?? st.rotationRef.current.x,
        y: patch.y ?? st.rotationRef.current.y,
        z: patch.z ?? st.rotationRef.current.z,
      });
    },
    [st],
  );
  const updateScale = useCallback(
    (patch: Partial<Vec3>) => {
      if (st.uniformScaleRef.current) {
        const val = clampScaleFactor(patch.x ?? patch.y ?? patch.z ?? st.scaleRef.current.x);
        st.setScaleSync({ x: val, y: val, z: val });
        return;
      }
      st.setScaleSync({
        x: clampScaleFactor(patch.x ?? st.scaleRef.current.x),
        y: clampScaleFactor(patch.y ?? st.scaleRef.current.y),
        z: clampScaleFactor(patch.z ?? st.scaleRef.current.z),
      });
    },
    [st],
  );
  const toggleUniformScale = useCallback(() => {
    const next = !st.uniformScaleRef.current;
    st.setUniformScaleSync(next);
    if (next) {
      const s = clampScaleFactor(st.scaleRef.current.x);
      st.setScaleSync({ x: s, y: s, z: s });
    }
  }, [st]);
  const cancelDrag = useCallback(() => {
    executeCancelGizmoDrag(st);
  }, [st]);
  const switchToNumericPanel = useCallback(
    (axis: GizmoAxis | null, kind: 'move' | 'rotate' | 'scale' = 'move') => {
      st.dragRef.current = null;
      st.typedBufferRef.current = null;
      st.setTypedBuffer(null);
      st.setActiveHandle(null);
      deps.onOpenNumericField?.(fieldKeyForAxis(axis, kind));
    },
    [deps, st],
  );
  return {
    updateDeltaMm,
    updateRotationDeg,
    updateScale,
    toggleUniformScale,
    ...origin,
    cancelDrag,
    switchToNumericPanel,
  };
}

function useMoveActions(deps: MoveGizmoSessionDeps, st: MoveState, selectedPivot: Vec3Mm | null) {
  const openMove = useCallback(
    (initialMode: GizmoMode = 'move') => {
      executeOpenMove(deps, st, selectedPivot, undefined, initialMode);
    },
    [deps, selectedPivot, st],
  );
  const openEditMove = useCallback(
    (feature: MoveFeature) => {
      executeOpenEditMove(deps, st, feature);
    },
    [deps, st],
  );
  const openMoveWithHandles = useCallback(
    (handles: readonly string[], initialMode: GizmoMode = 'move') => {
      executeOpenMove(
        deps,
        st,
        computeSolidsAabbCenter(deps.solids, handles),
        handles,
        initialMode,
      );
    },
    [deps, st],
  );
  const toggleMove = useCallback(() => {
    if (st.open) st.closeSession();
    else executeOpenMove(deps, st, selectedPivot, undefined, 'move');
  }, [deps, selectedPivot, st]);
  const applyMove = useCallback(() => {
    executeApplyMove(deps, st);
  }, [deps, st]);
  const resetOrigin = useCallback(() => {
    const fallback =
      st.defaultPivotRef.current ??
      selectedPivot ??
      computeSelectionCenterMm(deps.solids, deps.selectedSolids);
    st.setCustomOriginSync(null);
    st.setPickOriginActiveSync(false);
    if (fallback !== null) {
      st.setDefaultPivotSync(fallback);
      st.setPivotMm(fallback);
    }
  }, [deps.selectedSolids, deps.solids, selectedPivot, st]);
  const transform = useMoveTransformCallbacks(st, deps);
  return {
    openMove,
    openEditMove,
    openMoveWithHandles,
    toggleMove,
    applyMove,
    resetOrigin,
    ...transform,
  };
}

function useSyncGizmoSetup(
  deps: MoveGizmoSessionDeps,
  st: MoveState,
  worldView: ReturnType<typeof getLoadedWorldView>,
  selectedPivot: Vec3Mm | null,
) {
  useEffect(() => {
    if (deps.doc.activeSketchId === null && deps.selectedSolids.length > 0 && worldView === null) {
      void loadWorldView().catch(() => undefined);
    }
  }, [deps.doc.activeSketchId, deps.selectedSolids.length, worldView]);
  usePersistentTargetSync({
    open: st.open,
    runtime: deps.runtime,
    doc: deps.doc,
    solids: deps.solids,
    selectedSolids: deps.selectedSolids,
    targetHandleIds: st.targetHandleIds,
    targetFeatureIdsRef: st.targetFeatureIdsRef,
    deltaRef: st.deltaRef,
    rotationRef: st.rotationRef,
    scaleRef: st.scaleRef,
    customOriginRef: st.customOriginRef,
    defaultPivotRef: st.defaultPivotRef,
    pendingReselectRef: st.pendingReselectRef,
    pendingReselectAfterResultRef: st.pendingReselectAfterResultRef,
    editingFeatureId: st.editingFeature?.id ?? null,
    selectedPivot,
    setSelectedSolids: deps.setSelectedSolids,
    setTargetHandleIds: st.setTargetHandleIds,
    setPivotMm: st.setPivotMm,
    setDefaultPivotSync: st.setDefaultPivotSync,
    setCustomOriginSync: st.setCustomOriginSync,
    resetTransient: st.resetTransient,
    closeSession: st.closeSession,
    showToast: deps.showToast,
  });
}

function useGizmoEditMeta(deps: MoveGizmoSessionDeps, st: MoveState) {
  const editingFeatureId = st.editingFeature?.id ?? null;
  useMoveEditPreview({
    runtime: deps.runtime,
    doc: deps.doc,
    open: st.open,
    editingFeatureId,
    origDeltaMm: st.editingFeature?.deltaMm ?? ZERO_DELTA,
    origRotationDeg: st.editingFeature?.rotationDeg ?? ZERO_ROT,
    origScale: st.editingFeature?.scale ?? IDENTITY_SCALE,
    origPivotMm: st.editingFeature?.pivotMm ?? null,
    deltaMm: st.deltaMm,
    rotationDeg: st.rotationDeg,
    scale: st.scale,
    pivotMm: st.customOrigin?.pointMm ?? null,
    priorMeshes: st.priorMeshes,
  });
  const editingTargetName = st.editingFeature
    ? moveFeatureTargetLabel(deps.doc, st.editingFeature)
    : null;
  const targetName =
    editingTargetName ?? resolveTransformTargetLabel(deps.doc, deps.solids, st.targetHandleIds);
  const nonUniformCommitBlocked =
    !isIdentityScale(st.scale) &&
    !isUniformScale(st.scale) &&
    !isFeatureEnabled('nonUniformBrepScale');
  return { editingFeatureId, editingTargetName, targetName, nonUniformCommitBlocked };
}

function useSelectedGizmoPivot(
  deps: MoveGizmoSessionDeps,
  worldView: ReturnType<typeof getLoadedWorldView>,
): Vec3Mm | null {
  return useMemo(() => {
    if (deps.doc.activeSketchId !== null || deps.selectedSolids.length === 0) return null;
    if (worldView !== null)
      return worldView.computeSelectionPivot(deps.solids, deps.selectedSolids);
    const fallback = computeSelectionCenterMm(deps.solids, deps.selectedSolids);
    if (fallback !== null) return fallback;
    const handles = Array.from(new Set(deps.selectedSolids.map((item) => item.handleId)));
    return computeSolidsAabbCenter(deps.solids, handles);
  }, [deps.doc.activeSketchId, deps.selectedSolids, deps.solids, worldView]);
}

/** Coordinates separated 3D Move/Rotate/Scale gizmos and persistent Transform panel across body switches. */
export function useMoveGizmoSession(deps: MoveGizmoSessionDeps): MoveGizmoSession {
  const st = useMoveSessionState();
  const worldView = useSyncExternalStore(subscribeWorldViewLoaded, getLoadedWorldView);
  const selectedPivot = useSelectedGizmoPivot(deps, worldView);
  useSyncGizmoSetup(deps, st, worldView, selectedPivot);
  const actions = useMoveActions(deps, st, selectedPivot);
  useDragKeyboardCapture(buildGizmoDragKeyboardArgs(deps, st, actions));
  const currentPivotMm = useMemo(
    () =>
      st.pivotMm
        ? {
            x: st.pivotMm.x + st.deltaMm.x,
            y: st.pivotMm.y + st.deltaMm.y,
            z: st.pivotMm.z + st.deltaMm.z,
          }
        : null,
    [st.deltaMm, st.pivotMm],
  );
  const pointer = useMovePointerHandlers(
    buildGizmoPointerHandlerArgs(
      deps,
      st,
      currentPivotMm,
      actions.cancelDrag,
      actions.cancelPickOrigin,
    ),
  );
  const meta = useGizmoEditMeta(deps, st);
  const derived = useMoveDerivedView(
    deps,
    { ...st, customOrigin: st.customOrigin !== null, editingFeatureId: meta.editingFeatureId },
    currentPivotMm,
    worldView,
  );
  usePublishMoveGizmoPreview(
    deps.runtime,
    st.open,
    deps.solids,
    st.targetHandleIds,
    st.deltaMm,
    st.rotationDeg,
    st.scale,
    st.pivotMm,
    meta.editingFeatureId,
  );
  return {
    open: st.open,
    mode: st.mode,
    editingFeatureId: meta.editingFeatureId,
    editingFeatureName: st.editingFeature?.name ?? null,
    editingTargetName: meta.editingTargetName,
    targetName: meta.targetName,
    noSelection: st.open && st.targetHandleIds.length === 0,
    canMove: st.open || selectedPivot !== null,
    deltaMm: st.deltaMm,
    rotationDeg: st.rotationDeg,
    scale: st.scale,
    uniformScale: st.uniformScale,
    nonUniformCommitBlocked: meta.nonUniformCommitBlocked,
    pivotMm: currentPivotMm,
    customOrigin: st.customOrigin,
    isCustomOrigin: st.customOrigin !== null,
    pickOriginActive: st.pickOriginActive,
    snapMode: st.snapMode,
    hoveredHandle: st.hoveredHandle,
    activeHandle: st.activeHandle,
    getMode: () => st.modeRef.current,
    getDeltaMm: () => st.deltaRef.current,
    getRotationDeg: () => st.rotationRef.current,
    getScale: () => st.scaleRef.current,
    setMode: st.setMode,
    setSnapMode: st.setSnapMode,
    cancelMove: st.closeSession,
    ...actions,
    ...pointer,
    ...derived,
  };
}
