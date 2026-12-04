import { useCallback, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import type { CameraState, ProjectDocument, Vec3Mm } from '@3da/core';
import {
  computeSelectionPivot,
  resolveSnapStepMm,
  type GizmoAxis,
  type GizmoHandleId,
  type GizmoModifiers,
  type GizmoSnapMode,
  type ModelSelectionRef,
  type MoveGizmoRenderState,
  type WorldSolidMesh,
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
import { applyMoveDelta } from './moveAdapter';
import {
  axisForHandle,
  buildGizmoAnchors,
  buildGizmoLabels,
  buildMoveReadout,
  primaryAxisFromDelta,
} from './moveGizmoFormat';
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
  const pendingReselectRef = useRef<readonly string[] | null>(null);
  const setDeltaSync = useCallback((next: Vec3Mm) => {
    deltaRef.current = next;
    setDeltaMm(next);
  }, []);
  const resetTransient = useCallback(() => {
    dragRef.current = null;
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
  st.resetTransient();
  st.setPivotMm(pivot);
  st.setTargetHandleIds(handles);
  st.setSnapMode('1mm');
  st.setOpen(true);
}

function executeApplyMove(deps: MoveGizmoSessionDeps, st: MoveState): void {
  if (!st.open) return;
  const featureIds = st.targetHandleIds
    .map((id) => deps.solids.find((s) => s.handleId === id)?.featureId ?? null)
    .filter((id): id is string => id !== null);
  const moved = applyMoveDelta(
    {
      solids: deps.selectedSolids,
      solidMeshes: deps.solids,
      store: deps.runtime.store,
      solver: deps.runtime.solver,
      nextId: deps.runtime.nextId,
    },
    st.deltaRef.current,
  );
  if (moved && featureIds.length > 0) st.pendingReselectRef.current = featureIds;
  st.closeSession();
  if (moved) deps.showToast('Move applied');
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
) {
  const worldView = useSyncExternalStore(subscribeWorldViewLoaded, getLoadedWorldView);
  const snapStepMm = resolveSnapStepMm(st.snapMode, deps.gridSizeMm, st.modifiers);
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
    () => (layout ? buildGizmoLabels(layout, st.hoveredHandle, st.activeHandle) : []),
    [layout, st.activeHandle, st.hoveredHandle],
  );
  const anchors = useMemo(() => (layout ? buildGizmoAnchors(layout) : null), [layout]);
  const activeAxis = primaryAxisFromDelta(st.activeHandle ?? st.lastActiveHandle, st.deltaMm);
  const readout = useMemo(
    () =>
      layout
        ? buildMoveReadout({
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
    [deps.doc.units, layout, snapStepMm, st],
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

/** Coordinates 3D move gizmo hover, axis/plane/view-plane drag, snapping, typing, and commit. */
export function useMoveGizmoSession(deps: MoveGizmoSessionDeps): MoveGizmoSession {
  const st = useMoveSessionState();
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
      deps.doc.activeSketchId === null
        ? computeSelectionPivot(deps.solids, deps.selectedSolids)
        : null,
    [deps.doc.activeSketchId, deps.selectedSolids, deps.solids],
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
  const derived = useMoveDerivedView(deps, st, currentPivotMm);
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
