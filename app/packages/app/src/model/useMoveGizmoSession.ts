import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import type { CameraState, ProjectDocument, Vec3Mm } from '@3da/core';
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
  type WorldViewModule,
} from '../world/worldViewLoader';
import {
  getLoadedMoveFeature,
  loadMoveFeature,
  type MoveFeatureModule,
} from '../move/moveFeatureLoader';
import { axisForHandle, primaryAxisFromDelta } from './moveGizmoAxis';
import {
  NO_MODS,
  useDragKeyboardCapture,
  useMovePointerHandlers,
  useMoveSolidSync,
  ZERO_DELTA,
  type DragOrigin,
} from './moveGizmoHooks';
import { MOVE_X_KEY, MOVE_Y_KEY, MOVE_Z_KEY } from './moveNumberPad';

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
  readonly openMove: () => void;
  readonly toggleMove: () => void;
  readonly updateDeltaMm: (patch: Partial<Vec3Mm>) => void;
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

function fieldKeyForAxis(axis: GizmoAxis | null): MoveFieldKey {
  if (axis === 'y') return MOVE_Y_KEY;
  if (axis === 'z') return MOVE_Z_KEY;
  return MOVE_X_KEY;
}

function useMoveSessionState() {
  const [open, setOpen] = useState(false);
  const [pivotMm, setPivotMm] = useState<Vec3Mm | null>(null);
  const [targetHandleIds, setTargetHandleIds] = useState<readonly string[]>([]);
  const [deltaMm, setDeltaMm] = useState<Vec3Mm>(ZERO_DELTA);
  const [snapMode, setSnapMode] = useState<GizmoSnapMode>('1mm');
  const [hoveredHandle, setHoveredHandle] = useState<GizmoHandleId | null>(null);
  const [activeHandle, setActiveHandle] = useState<GizmoHandleId | null>(null);
  const [lastActiveHandle, setLastActiveHandle] = useState<GizmoHandleId | null>(null);
  const [modifiers, setModifiers] = useState<GizmoModifiers>(NO_MODS);
  const [typedBuffer, setTypedBuffer] = useState<string | null>(null);
  const [pointerPx, setPointerPx] = useState<{ readonly x: number; readonly y: number } | null>(
    null,
  );
  const deltaRef = useRef<Vec3Mm>(ZERO_DELTA);
  const typedBufferRef = useRef<string | null>(null);
  const dragRef = useRef<DragOrigin | null>(null);
  const applyingRef = useRef(false);
  const pendingReselectRef = useRef<readonly string[] | null>(null);
  const setDeltaSync = useCallback((next: Vec3Mm) => {
    deltaRef.current = next;
    setDeltaMm(next);
  }, []);
  const resetTransient = useCallback(() => {
    dragRef.current = null;
    applyingRef.current = false;
    typedBufferRef.current = null;
    deltaRef.current = ZERO_DELTA;
    setDeltaMm(ZERO_DELTA);
    setHoveredHandle(null);
    setActiveHandle(null);
    setLastActiveHandle(null);
    setModifiers(NO_MODS);
    setTypedBuffer(null);
    setPointerPx(null);
  }, []);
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
    snapMode,
    setSnapMode,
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
    deltaRef,
    typedBufferRef,
    dragRef,
    applyingRef,
    pendingReselectRef,
    resetTransient,
    closeSession,
  };
}

type MoveState = ReturnType<typeof useMoveSessionState>;

function executeOpenMove(deps: MoveGizmoSessionDeps, st: MoveState, pivot: Vec3Mm | null): void {
  if (deps.doc.activeSketchId !== null || pivot === null) {
    deps.showToast('Select a solid to move', 'warn');
    return;
  }
  const handles = Array.from(
    new Set(
      deps.selectedSolids
        .map((item) => item.handleId)
        .filter((id) => deps.solids.some((s) => s.handleId === id)),
    ),
  );
  if (handles.length === 0) {
    deps.showToast('Select a solid to move', 'warn');
    return;
  }
  deps.onBeforeOpen();
  void loadWorldView().catch(() => undefined);
  void loadMoveFeature().catch(() => undefined);
  st.resetTransient();
  st.setPivotMm(pivot);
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
  const loaded = getLoadedMoveFeature();
  if (loaded) {
    commitGizmoMove(loaded, deps, st, featureIds, selectedSolids, solids, delta);
    return;
  }
  if (st.applyingRef.current) return;
  st.applyingRef.current = true;
  void loadMoveFeature().then(
    (mod) => {
      st.applyingRef.current = false;
      commitGizmoMove(mod, deps, st, featureIds, selectedSolids, solids, delta);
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
      if (Math.hypot(drag.startDeltaMm.x, drag.startDeltaMm.y, drag.startDeltaMm.z) < 1e-6) {
        st.setLastActiveHandle(null);
      }
    }
  }, [st]);
  const switchToNumericPanel = useCallback(
    (axis: GizmoAxis | null) => {
      st.dragRef.current = null;
      st.typedBufferRef.current = null;
      st.setTypedBuffer(null);
      st.setActiveHandle(null);
      deps.onOpenNumericField?.(fieldKeyForAxis(axis));
    },
    [deps, st],
  );
  return { openMove, toggleMove, updateDeltaMm, applyMove, cancelDrag, switchToNumericPanel };
}

function useMoveDerivedView(
  deps: MoveGizmoSessionDeps,
  st: MoveState,
  currentPivotMm: Vec3Mm | null,
  worldView: WorldViewModule | null,
) {
  const snapStepMm = worldView
    ? worldView.resolveSnapStepMm(st.snapMode, deps.gridSizeMm, st.modifiers)
    : null;
  const layout = useMemo(
    () =>
      st.open && currentPivotMm && worldView
        ? worldView.computeGizmoScreenLayout(currentPivotMm, deps.camera, deps.viewport)
        : null,
    [currentPivotMm, deps.camera, deps.viewport, st.open, worldView],
  );
  const hasNonZeroDelta =
    Math.abs(st.deltaMm.x) > 1e-6 || Math.abs(st.deltaMm.y) > 1e-6 || Math.abs(st.deltaMm.z) > 1e-6;
  const renderState: MoveGizmoRenderState | null =
    st.open && st.pivotMm
      ? {
          pivotMm: st.pivotMm,
          deltaMm: st.deltaMm,
          movingHandleIds: st.targetHandleIds,
          hoveredHandle:
            st.hoveredHandle ??
            (st.activeHandle === null && hasNonZeroDelta ? st.lastActiveHandle : null),
          activeHandle: st.activeHandle,
          snapStepMm,
        }
      : null;
  const labels = useMemo(
    () =>
      layout && worldView
        ? worldView.buildGizmoLabels(layout, st.hoveredHandle, st.activeHandle)
        : [],
    [layout, st.activeHandle, st.hoveredHandle, worldView],
  );
  const anchors = useMemo(
    () => (layout && worldView ? worldView.buildGizmoAnchors(layout) : null),
    [layout, worldView],
  );
  const activeAxis = primaryAxisFromDelta(st.activeHandle ?? st.lastActiveHandle, st.deltaMm);
  const readout = useMemo(
    () =>
      layout && worldView
        ? worldView.buildMoveReadout({
            activeHandle: st.activeHandle,
            lastActiveHandle: st.lastActiveHandle,
            deltaMm: st.deltaMm,
            units: deps.doc.units,
            snapMode: st.snapMode,
            snapStepMm,
            modifiers: st.modifiers,
            typedAxis: axisForHandle(st.activeHandle),
            typedBuffer: st.typedBuffer,
            pointerPx: st.pointerPx,
            layout,
          })
        : null,
    [deps.doc.units, layout, snapStepMm, st, worldView],
  );
  const moveHint =
    st.typedBuffer !== null
      ? 'type a distance · Tab next · Enter OK · Esc cancel'
      : 'drag an arrow or type a value';
  return { renderState, labels, anchors, activeAxis, readout, moveHint };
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
    typedBufferRef: st.typedBufferRef,
    setHoveredHandle: st.setHoveredHandle,
    setActiveHandle: st.setActiveHandle,
    setLastActiveHandle: st.setLastActiveHandle,
    setModifiers: st.setModifiers,
    setTypedBuffer: st.setTypedBuffer,
    setPointerPx: st.setPointerPx,
    setDeltaSync: st.setDeltaSync,
    cancelDrag,
    closeSession: st.closeSession,
  };
}

function usePublishMoveGizmoPreview(
  runtime: AppRuntime,
  open: boolean,
  solids: readonly WorldSolidMesh[],
  targetHandleIds: readonly string[],
  deltaMm: Vec3Mm,
): void {
  const publishedRef = useRef(false);
  const hasDelta = Math.hypot(deltaMm.x, deltaMm.y, deltaMm.z) > 1e-6;
  const movingSolids = useMemo(
    () =>
      open && hasDelta
        ? targetHandleIds
            .map((id) => solids.find((s) => s.handleId === id))
            .filter((s): s is WorldSolidMesh => s !== undefined)
        : [],
    [hasDelta, open, solids, targetHandleIds],
  );
  useEffect(() => {
    const store = runtime.model.externalToolPreview;
    if (open && hasDelta && movingSolids.length > 0) {
      publishedRef.current = true;
      store.set({ editingFeatureId: null, tone: 'add', meshes: movingSolids, offsetMm: deltaMm });
    } else if (publishedRef.current) {
      publishedRef.current = false;
      store.set(null);
    }
  }, [deltaMm, hasDelta, movingSolids, open, runtime]);
  useEffect(
    () => () => {
      if (publishedRef.current) {
        publishedRef.current = false;
        runtime.model.externalToolPreview.set(null);
      }
    },
    [runtime],
  );
}

/** Coordinates 3D move gizmo hover, axis/plane/view-plane drag, snapping, typing, and commit. */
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
  const selectedPivot = useMemo(
    () =>
      deps.doc.activeSketchId === null && worldView !== null
        ? worldView.computeSelectionPivot(deps.solids, deps.selectedSolids)
        : null,
    [deps.doc.activeSketchId, deps.selectedSolids, deps.solids, worldView],
  );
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
  usePublishMoveGizmoPreview(deps.runtime, st.open, deps.solids, st.targetHandleIds, st.deltaMm);
  return {
    open: st.open,
    canMove: st.open || selectedPivot !== null,
    deltaMm: st.deltaMm,
    snapMode: st.snapMode,
    hoveredHandle: st.hoveredHandle,
    activeHandle: st.activeHandle,
    getDeltaMm: () => st.deltaRef.current,
    setSnapMode: st.setSnapMode,
    cancelMove: st.closeSession,
    ...actions,
    ...pointer,
    ...derived,
  };
}
