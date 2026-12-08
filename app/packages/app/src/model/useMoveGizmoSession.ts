import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import {
  isZeroVec3Deg,
  type CameraState,
  type ProjectDocument,
  type Vec3,
  type Vec3Mm,
} from '@3da/core';
import type {
  GizmoAxis,
  GizmoHandleId,
  GizmoModifiers,
  GizmoSnapMode,
  ModelSelectionRef,
  MoveGizmoRenderState,
  WorldSolidMesh,
} from '@3da/render';
import type {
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
import {
  getLoadedMoveFeature,
  loadMoveFeature,
  type MoveFeatureModule,
} from '../move/moveFeatureLoader';
import { computeSolidsAabbCenter } from './moveGizmoPivot';
import { useMoveDerivedView, usePublishMoveGizmoPreview } from './moveGizmoDerived';
import {
  NO_MODS,
  useDragKeyboardCapture,
  useMovePointerHandlers,
  useMoveSolidSync,
  ZERO_DELTA,
  ZERO_ROT,
  type DragOrigin,
} from './moveGizmoHooks';
import {
  MOVE_RX_KEY,
  MOVE_RY_KEY,
  MOVE_RZ_KEY,
  MOVE_X_KEY,
  MOVE_Y_KEY,
  MOVE_Z_KEY,
} from './moveNumberPad';

export type MoveGizmoSessionDeps = {
  readonly runtime: AppRuntime;
  readonly doc: ProjectDocument;
  readonly camera: CameraState;
  readonly viewport: { readonly width: number; readonly height: number };
  readonly solids: readonly WorldSolidMesh[];
  readonly selectedSolids: readonly ModelSelectionRef[];
  readonly setSelectedSolids: (fn: (current: ModelSelectionRef[]) => ModelSelectionRef[]) => void;
  readonly gridSizeMm: number;
  readonly showToast: (text: string, tone?: 'success' | 'warn') => void;
  readonly onBeforeOpen: () => void;
  readonly onOpenNumericField?: ((key: MoveFieldKey) => void) | undefined;
};

export type MoveGizmoSession = {
  readonly open: boolean;
  readonly canMove: boolean;
  readonly deltaMm: Vec3Mm;
  readonly rotationDeg: Vec3;
  readonly snapMode: GizmoSnapMode;
  readonly activeAxis: GizmoAxis | null;
  readonly moveHint: string;
  readonly renderState: MoveGizmoRenderState | null;
  readonly hoveredHandle: GizmoHandleId | null;
  readonly activeHandle: GizmoHandleId | null;
  readonly labels: readonly MoveAxisLabelOverlay[];
  readonly anchors: MoveGizmoHandleAnchors | null;
  readonly readout: MoveReadoutOverlay | null;
  readonly getDeltaMm: () => Vec3Mm;
  readonly getRotationDeg: () => Vec3;
  readonly openMove: () => void;
  readonly openMoveWithHandles: (handles: readonly string[]) => void;
  readonly toggleMove: () => void;
  readonly updateDeltaMm: (patch: Partial<Vec3Mm>) => void;
  readonly updateRotationDeg: (patch: Partial<Vec3>) => void;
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

function fieldKeyForAxis(axis: GizmoAxis | null, isRot = false): MoveFieldKey {
  if (isRot) {
    if (axis === 'y') return MOVE_RY_KEY;
    if (axis === 'z') return MOVE_RZ_KEY;
    return MOVE_RX_KEY;
  }
  if (axis === 'y') return MOVE_Y_KEY;
  if (axis === 'z') return MOVE_Z_KEY;
  return MOVE_X_KEY;
}

function useMoveTransientRefs() {
  const deltaRef = useRef<Vec3Mm>(ZERO_DELTA);
  const rotationRef = useRef<Vec3>(ZERO_ROT);
  const typedBufferRef = useRef<string | null>(null);
  const dragRef = useRef<DragOrigin | null>(null);
  const applyingRef = useRef(false);
  const pendingReselectRef = useRef<readonly string[] | null>(null);
  return {
    deltaRef,
    rotationRef,
    typedBufferRef,
    dragRef,
    applyingRef,
    pendingReselectRef,
  };
}

function useMoveHandleUiState() {
  const [hoveredHandle, setHoveredHandle] = useState<GizmoHandleId | null>(null);
  const [activeHandle, setActiveHandle] = useState<GizmoHandleId | null>(null);
  const [lastActiveHandle, setLastActiveHandle] = useState<GizmoHandleId | null>(null);
  const [modifiers, setModifiers] = useState<GizmoModifiers>(NO_MODS);
  const [typedBuffer, setTypedBuffer] = useState<string | null>(null);
  const [pointerPx, setPointerPx] = useState<{ readonly x: number; readonly y: number } | null>(
    null,
  );
  const resetUi = useCallback(() => {
    setHoveredHandle(null);
    setActiveHandle(null);
    setLastActiveHandle(null);
    setModifiers(NO_MODS);
    setTypedBuffer(null);
    setPointerPx(null);
  }, []);
  return {
    hoveredHandle,
    setHoveredHandle,
    activeHandle,
    setActiveHandle,
    lastActiveHandle,
    setLastActiveHandle,
    modifiers,
    setModifiers,
    typedBuffer,
    setTypedBuffer,
    pointerPx,
    setPointerPx,
    resetUi,
  };
}

function useMoveSessionState() {
  const [open, setOpen] = useState(false);
  const [pivotMm, setPivotMm] = useState<Vec3Mm | null>(null);
  const [targetHandleIds, setTargetHandleIds] = useState<readonly string[]>([]);
  const [deltaMm, setDeltaMm] = useState<Vec3Mm>(ZERO_DELTA);
  const [rotationDeg, setRotationDeg] = useState<Vec3>(ZERO_ROT);
  const [snapMode, setSnapMode] = useState<GizmoSnapMode>('1mm');
  const { resetUi, ...handleUi } = useMoveHandleUiState();
  const { deltaRef, rotationRef, typedBufferRef, dragRef, applyingRef, pendingReselectRef } =
    useMoveTransientRefs();
  const setDeltaSync = useCallback(
    (next: Vec3Mm) => {
      deltaRef.current = next;
      setDeltaMm(next);
    },
    [deltaRef],
  );
  const setRotationSync = useCallback(
    (next: Vec3) => {
      rotationRef.current = next;
      setRotationDeg(next);
    },
    [rotationRef],
  );
  const resetTransient = useCallback(() => {
    dragRef.current = null;
    applyingRef.current = false;
    typedBufferRef.current = null;
    deltaRef.current = ZERO_DELTA;
    rotationRef.current = ZERO_ROT;
    setDeltaMm(ZERO_DELTA);
    setRotationDeg(ZERO_ROT);
    resetUi();
  }, [applyingRef, deltaRef, dragRef, resetUi, rotationRef, typedBufferRef]);
  const closeSession = useCallback(() => {
    resetTransient();
    setOpen(false);
    setPivotMm(null);
    setTargetHandleIds([]);
  }, [resetTransient]);
  return {
    open,
    setOpen,
    pivotMm,
    setPivotMm,
    targetHandleIds,
    setTargetHandleIds,
    deltaMm,
    setDeltaSync,
    rotationDeg,
    setRotationSync,
    snapMode,
    setSnapMode,
    ...handleUi,
    deltaRef,
    rotationRef,
    typedBufferRef,
    dragRef,
    applyingRef,
    pendingReselectRef,
    resetTransient,
    closeSession,
  };
}

type MoveState = ReturnType<typeof useMoveSessionState>;

function executeOpenMove(
  deps: MoveGizmoSessionDeps,
  st: MoveState,
  pivot: Vec3Mm | null,
  overrideHandles?: readonly string[],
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
  st.setPivotMm(resolvedPivot);
  st.setTargetHandleIds(handles);
  st.setSnapMode('1mm');
  st.setOpen(true);
}

function commitGizmoMove(
  mod: MoveFeatureModule,
  deps: MoveGizmoSessionDeps,
  st: MoveState,
  featureIds: readonly string[],
  selectedSolids: readonly ModelSelectionRef[],
  solids: readonly WorldSolidMesh[],
  delta: Vec3Mm,
  rotation: Vec3,
): void {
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
  );
  if (moved && featureIds.length > 0) st.pendingReselectRef.current = featureIds;
  st.closeSession();
  if (moved) deps.showToast('Move applied');
}

function executeApplyMove(deps: MoveGizmoSessionDeps, st: MoveState): void {
  if (!st.open) return;
  const featureIds = st.targetHandleIds
    .map((id) => deps.solids.find((s) => s.handleId === id)?.featureId ?? null)
    .filter((id): id is string => id !== null);
  const selectedSolids = deps.selectedSolids;
  const solids = deps.solids;
  const delta = st.deltaRef.current;
  const rotation = st.rotationRef.current;
  const loaded = getLoadedMoveFeature();
  if (loaded) {
    commitGizmoMove(loaded, deps, st, featureIds, selectedSolids, solids, delta, rotation);
    return;
  }
  if (st.applyingRef.current) return;
  st.applyingRef.current = true;
  void loadMoveFeature().then(
    (mod) => {
      st.applyingRef.current = false;
      commitGizmoMove(mod, deps, st, featureIds, selectedSolids, solids, delta, rotation);
    },
    () => {
      st.applyingRef.current = false;
      deps.showToast('Move tool could not be loaded', 'warn');
    },
  );
}

function useMoveActions(deps: MoveGizmoSessionDeps, st: MoveState, selectedPivot: Vec3Mm | null) {
  const openMove = useCallback(() => {
    executeOpenMove(deps, st, selectedPivot);
  }, [deps, selectedPivot, st]);
  const openMoveWithHandles = useCallback(
    (handles: readonly string[]) => {
      executeOpenMove(deps, st, computeSolidsAabbCenter(deps.solids, handles), handles);
    },
    [deps, st],
  );
  const toggleMove = useCallback(() => {
    if (st.open) st.closeSession();
    else executeOpenMove(deps, st, selectedPivot);
  }, [deps, selectedPivot, st]);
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
  const applyMove = useCallback(() => {
    executeApplyMove(deps, st);
  }, [deps, st]);
  const cancelDrag = useCallback(() => {
    const drag = st.dragRef.current;
    st.dragRef.current = null;
    st.typedBufferRef.current = null;
    st.setTypedBuffer(null);
    st.setActiveHandle(null);
    st.setModifiers(NO_MODS);
    if (drag) {
      st.setDeltaSync(drag.startDeltaMm);
      st.setRotationSync(drag.startRotationDeg);
      if (
        Math.hypot(drag.startDeltaMm.x, drag.startDeltaMm.y, drag.startDeltaMm.z) < 1e-6 &&
        isZeroVec3Deg(drag.startRotationDeg)
      ) {
        st.setLastActiveHandle(null);
      }
    }
  }, [st]);
  const switchToNumericPanel = useCallback(
    (axis: GizmoAxis | null, isRot = false) => {
      st.dragRef.current = null;
      st.typedBufferRef.current = null;
      st.setTypedBuffer(null);
      st.setActiveHandle(null);
      deps.onOpenNumericField?.(fieldKeyForAxis(axis, isRot));
    },
    [deps, st],
  );
  return {
    openMove,
    openMoveWithHandles,
    toggleMove,
    updateDeltaMm,
    updateRotationDeg,
    applyMove,
    cancelDrag,
    switchToNumericPanel,
  };
}

function buildDragKeyboardArgs(
  deps: MoveGizmoSessionDeps,
  st: MoveState,
  actions: ReturnType<typeof useMoveActions>,
) {
  return {
    activeHandle: st.activeHandle,
    dragRef: st.dragRef,
    snapMode: st.snapMode,
    gridSizeMm: deps.gridSizeMm,
    camera: deps.camera,
    viewport: deps.viewport,
    units: deps.doc.units,
    typedBufferRef: st.typedBufferRef,
    setTypedBuffer: st.setTypedBuffer,
    setModifiers: st.setModifiers,
    setDeltaSync: st.setDeltaSync,
    setRotationSync: st.setRotationSync,
    cancelDrag: actions.cancelDrag,
    applyMove: actions.applyMove,
    switchToNumericPanel: actions.switchToNumericPanel,
  };
}

function buildPointerHandlerArgs(
  deps: MoveGizmoSessionDeps,
  st: MoveState,
  currentPivotMm: Vec3Mm | null,
  cancelDrag: () => void,
) {
  return {
    open: st.open,
    currentPivotMm,
    camera: deps.camera,
    viewport: deps.viewport,
    snapMode: st.snapMode,
    gridSizeMm: deps.gridSizeMm,
    dragRef: st.dragRef,
    deltaRef: st.deltaRef,
    rotationRef: st.rotationRef,
    typedBufferRef: st.typedBufferRef,
    setHoveredHandle: st.setHoveredHandle,
    setActiveHandle: st.setActiveHandle,
    setLastActiveHandle: st.setLastActiveHandle,
    setModifiers: st.setModifiers,
    setTypedBuffer: st.setTypedBuffer,
    setPointerPx: st.setPointerPx,
    setDeltaSync: st.setDeltaSync,
    setRotationSync: st.setRotationSync,
    cancelDrag,
    closeSession: st.closeSession,
  };
}

/** Coordinates 3D move gizmo hover, axis/plane/view-plane drag, rotation rings, snapping, typing, and commit. */
export function useMoveGizmoSession(deps: MoveGizmoSessionDeps): MoveGizmoSession {
  const st = useMoveSessionState();
  const worldView = useSyncExternalStore(subscribeWorldViewLoaded, getLoadedWorldView);
  useEffect(() => {
    if (deps.doc.activeSketchId === null && deps.selectedSolids.length > 0 && worldView === null) {
      void loadWorldView().catch(() => undefined);
    }
  }, [deps.doc.activeSketchId, deps.selectedSolids.length, worldView]);
  useMoveSolidSync(
    st.open,
    deps.doc,
    deps.solids,
    st.targetHandleIds,
    st.pendingReselectRef,
    deps.setSelectedSolids,
    st.closeSession,
  );
  const selectedPivot = useMemo(() => {
    if (deps.doc.activeSketchId !== null || deps.selectedSolids.length === 0) return null;
    if (worldView !== null)
      return worldView.computeSelectionPivot(deps.solids, deps.selectedSolids);
    const handles = Array.from(new Set(deps.selectedSolids.map((item) => item.handleId)));
    return computeSolidsAabbCenter(deps.solids, handles);
  }, [deps.doc.activeSketchId, deps.selectedSolids, deps.solids, worldView]);
  const actions = useMoveActions(deps, st, selectedPivot);
  useDragKeyboardCapture(buildDragKeyboardArgs(deps, st, actions));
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
    buildPointerHandlerArgs(deps, st, currentPivotMm, actions.cancelDrag),
  );
  const derived = useMoveDerivedView(deps, st, currentPivotMm, worldView);
  usePublishMoveGizmoPreview(
    deps.runtime,
    st.open,
    deps.solids,
    st.targetHandleIds,
    st.deltaMm,
    st.rotationDeg,
    st.pivotMm,
  );
  return {
    open: st.open,
    canMove: st.open || selectedPivot !== null,
    deltaMm: st.deltaMm,
    rotationDeg: st.rotationDeg,
    snapMode: st.snapMode,
    hoveredHandle: st.hoveredHandle,
    activeHandle: st.activeHandle,
    getDeltaMm: () => st.deltaRef.current,
    getRotationDeg: () => st.rotationRef.current,
    setSnapMode: st.setSnapMode,
    cancelMove: st.closeSession,
    ...actions,
    ...pointer,
    ...derived,
  };
}
