import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import type { Point2D } from '@3da/core';
import type { ModelSelectionRef, WorldSolidMesh } from '@3da/render';
import type { ModelSelectMode } from '@3da/ui';
import type { UniversalSnapKind } from '../../../features/ref-center-snap/src/types';
import type { AppRuntime } from '../runtime';
import { scheduleRefSnapPreload } from '../snap/refSnapLoader';
import { clearUniversalSnap, probeUniversalSnap } from '../snap/universalSnapHelper';
import { getLoadedWorldView, type WorldViewModule } from '../world/worldViewLoader';
import {
  hasKernelElements,
  measureRailTooltip,
  toMeasureElementTarget,
  type MeasureElementTarget,
  type MeasuredElementState,
} from './measureElements';
import {
  pendingHint,
  resolveMeasurePoint,
  snapPickFilters,
  solidEdgeSegments,
} from './measureTwoPoint';
import type { TwoPointStore } from './measureTwoPointStore';

export type PartMeasureSnapshot = {
  readonly hovered: MeasureElementTarget | null;
  readonly measured: MeasuredElementState | null;
};

export type PartMeasureStore = {
  readonly subscribe: (listener: () => void) => () => void;
  readonly getSnapshot: () => PartMeasureSnapshot;
};

export type PartMeasureSession = {
  readonly armed: boolean;
  readonly hasOverlay: boolean;
  readonly tooltip: string;
  readonly hint: string | null;
  readonly store: PartMeasureStore;
  /** The 2-point store (mode, snap chips, pending pair, saved list). */
  readonly twoPoint: TwoPointStore;
  /** Armed in `2 points` mode: clicks pick world points instead of edges and faces. */
  readonly twoPointArmed: boolean;
  /** Part mode with a pending pair or visible saved lines to draw. */
  readonly drawTwoPoint: boolean;
  readonly start: () => void;
  readonly cancel: () => boolean;
  /** Esc: clears a pending 2-point pair first, then leaves Measure. */
  readonly escape: () => boolean;
  readonly clearOverlay: () => void;
  readonly onHoverHit: (hit: ModelSelectionRef | null, pointPx?: Point2D) => void;
  readonly onPickHit: (
    hit: ModelSelectionRef | null,
    pointPx: Point2D,
    onFallbackPointTap: (pointPx: Point2D) => void,
    mode?: ModelSelectMode,
  ) => void;
};

function useMeasureElementStore(solids: readonly WorldSolidMesh[]) {
  const [hasOverlay, setHasOverlay] = useState(false);
  const snapshotRef = useRef<PartMeasureSnapshot>({ hovered: null, measured: null });
  const listenersRef = useRef(new Set<() => void>());
  const reqSeqRef = useRef(0);

  const setSnapshot = useCallback((next: PartMeasureSnapshot) => {
    snapshotRef.current = next;
    setHasOverlay(next.hovered !== null || next.measured !== null);
    for (const listener of [...listenersRef.current]) listener();
  }, []);

  const store = useMemo<PartMeasureStore>(
    () => ({
      subscribe: (listener) => {
        listenersRef.current.add(listener);
        return () => {
          listenersRef.current.delete(listener);
        };
      },
      getSnapshot: () => snapshotRef.current,
    }),
    [],
  );

  const clearOverlay = useCallback(() => {
    reqSeqRef.current += 1;
    if (snapshotRef.current.hovered !== null || snapshotRef.current.measured !== null) {
      setSnapshot({ hovered: null, measured: null });
    }
  }, [setSnapshot]);

  useEffect(() => {
    const measured = snapshotRef.current.measured;
    if (measured && !solids.some((s) => s.handleId === measured.ref.handleId)) {
      clearOverlay();
    }
  }, [solids, clearOverlay]);

  return { hasOverlay, snapshotRef, reqSeqRef, store, setSnapshot, clearOverlay };
}

function measurePartHint(
  armed: boolean,
  importedHoverHint: string | null,
  hasModelledSolids: boolean,
  hasImportedMeshes: boolean,
): string | null {
  if (!armed) return null;
  if (importedHoverHint !== null) return importedHoverHint;
  if (hasModelledSolids) return 'Measure: click an edge or face';
  if (hasImportedMeshes) {
    return 'Edge length and face area need a modelled solid · click two points';
  }
  return 'Measure: click two points';
}

function queryElementMeasurement(
  runtime: AppRuntime,
  target: MeasureElementTarget,
  seq: number,
  reqSeqRef: { readonly current: number },
  snapshotRef: { readonly current: PartMeasureSnapshot },
  setSnapshot: (next: PartMeasureSnapshot) => void,
): void {
  const request =
    target.kind === 'edge'
      ? { handleId: target.handleId, kind: 'edge' as const, edgeId: target.edgeId }
      : { handleId: target.handleId, kind: 'face' as const, faceId: target.faceId };
  void runtime.model.kernelHandle.kernel.measureElement(request, { lane: 'job' }).then(
    (result) => {
      if (reqSeqRef.current !== seq) return;
      setSnapshot({
        hovered: snapshotRef.current.hovered,
        measured: { ref: target, pending: false, result },
      });
    },
    () => {
      if (reqSeqRef.current !== seq) return;
      setSnapshot({ hovered: snapshotRef.current.hovered, measured: null });
    },
  );
}

function useMeasurePickAction(deps: {
  readonly runtime: AppRuntime;
  readonly armedRef: { readonly current: boolean };
  readonly solidsRef: { readonly current: readonly WorldSolidMesh[] };
  readonly snapshotRef: { readonly current: PartMeasureSnapshot };
  readonly reqSeqRef: { current: number };
  readonly setSnapshot: (next: PartMeasureSnapshot) => void;
  readonly setImportedHoverHint: (hint: string | null) => void;
  readonly clearAllOverlay: () => void;
  readonly onClearPointMeasure?: (() => void) | undefined;
}) {
  const {
    runtime,
    armedRef,
    solidsRef,
    snapshotRef,
    reqSeqRef,
    setSnapshot,
    setImportedHoverHint,
    clearAllOverlay,
    onClearPointMeasure,
  } = deps;
  return useCallback(
    (
      hit: ModelSelectionRef | null,
      pointPx: Point2D,
      onFallbackPointTap: (pointPx: Point2D) => void,
      mode?: ModelSelectMode,
    ) => {
      if (!armedRef.current) return;
      const currentSolids = solidsRef.current;
      const target = toMeasureElementTarget(hit, currentSolids);
      if (!target) {
        if (!currentSolids.some(hasKernelElements) || hit !== null) {
          clearAllOverlay();
          onFallbackPointTap(pointPx);
        }
        return;
      }
      onClearPointMeasure?.();
      setImportedHoverHint(null);
      const prevMeasured = snapshotRef.current.measured;
      if (
        mode === 'add' &&
        target.kind === 'edge' &&
        prevMeasured?.ref.kind === 'edge' &&
        (prevMeasured.ref.handleId !== target.handleId || prevMeasured.ref.edgeId !== target.edgeId)
      ) {
        reqSeqRef.current += 1;
        setSnapshot({
          hovered: null,
          measured: { ref: prevMeasured.ref, secondEdgeRef: target, pending: false, result: null },
        });
        return;
      }
      const seq = reqSeqRef.current + 1;
      reqSeqRef.current = seq;
      setSnapshot({
        hovered: snapshotRef.current.hovered,
        measured: { ref: target, pending: true, result: null },
      });
      queryElementMeasurement(runtime, target, seq, reqSeqRef, snapshotRef, setSnapshot);
    },
    [
      armedRef,
      clearAllOverlay,
      onClearPointMeasure,
      reqSeqRef,
      runtime,
      setImportedHoverHint,
      setSnapshot,
      snapshotRef,
      solidsRef,
    ],
  );
}

const ALL_MEASURE_SNAP_KINDS = new Set<UniversalSnapKind>([
  'circle-center',
  'circle-quadrant',
  'edge-midpoint',
  'face-center',
  'part-center',
]);

const NO_MIDPOINT_SNAP_KINDS = new Set<UniversalSnapKind>([
  'circle-center',
  'circle-quadrant',
  'face-center',
  'part-center',
]);

function probeMeasureUniversalSnap(
  runtime: AppRuntime,
  solids: readonly WorldSolidMesh[],
  worldView: WorldViewModule,
  pointPx: Point2D,
) {
  const globalSnapEnabled = runtime.snapSettings.getSettings().enabled;
  const twoState = runtime.measureTwoPoint.getState();
  const enabled = globalSnapEnabled && (twoState.mode !== 'two-point' || twoState.snap.enabled);
  if (!enabled) {
    clearUniversalSnap();
    return null;
  }
  const units = runtime.store.getDocument().units;
  return probeUniversalSnap({
    worldView,
    camera: runtime.store.getCamera(),
    viewport: runtime.getCanvasSize(),
    pointerPx: pointPx,
    solids,
    enabled: true,
    coarse: runtime.getLastInputDevice() === 'touch',
    includeKinds:
      twoState.mode === 'two-point' && !twoState.snap.midpoint
        ? NO_MIDPOINT_SNAP_KINDS
        : ALL_MEASURE_SNAP_KINDS,
    displayUnit: units.displayUnit,
    precision: units.precision,
  });
}

/** Picks the world point under a 2-point Measure click (snapped per the card's chips) and adds it. */
function pickTwoPointAt(
  runtime: AppRuntime,
  solids: readonly WorldSolidMesh[],
  store: TwoPointStore,
  pointPx: Point2D,
): void {
  const mod = getLoadedWorldView();
  if (!mod) return;
  const { snap } = store.getState();
  const universalMatch =
    snap.enabled && runtime.snapSettings.getSettings().enabled
      ? probeMeasureUniversalSnap(runtime, solids, mod, pointPx)
      : null;
  if (universalMatch) {
    store.clickPoint(universalMatch.target.worldMm);
    return;
  }
  const hit = mod.pickSolidElement({
    camera: runtime.store.getCamera(),
    viewport: runtime.getCanvasSize(),
    pointerPx: pointPx,
    solids,
    filters: snapPickFilters(snap),
  });
  const solid = hit ? solids.find((s) => s.handleId === hit.handleId) : undefined;
  const edge =
    hit?.kind === 'edge' && hit.edgeId !== undefined && solid
      ? solidEdgeSegments(solid, hit.edgeId)
      : undefined;
  const point = resolveMeasurePoint({
    hit,
    snap,
    gridSizeMm: runtime.snapSettings.getSettings().gridSizeMm,
    edge,
  });
  if (point) store.clickPoint(point.pointMm);
}

type TwoPointSessionDeps = {
  readonly runtime: AppRuntime;
  readonly armed: boolean;
  readonly uiMode: 'sketch' | 'part';
  readonly armedRef: { readonly current: boolean };
  readonly solidsRef: { readonly current: readonly WorldSolidMesh[] };
  readonly clearAllOverlay: () => void;
  readonly onClearPointMeasure?: (() => void) | undefined;
  readonly cancel: () => boolean;
  readonly onAutoPickHit: PartMeasureSession['onPickHit'];
};

/** Part-mode 2-point state: armed flag, drawing flag, hint, Esc step and the click handler. */
function useTwoPointSession(deps: TwoPointSessionDeps) {
  const { runtime, armed, uiMode, armedRef, solidsRef, clearAllOverlay, onClearPointMeasure } =
    deps;
  const { cancel, onAutoPickHit } = deps;
  const twoPoint = runtime.measureTwoPoint;
  const state = useSyncExternalStore(twoPoint.subscribe, twoPoint.getState);
  // Switching to `2 points` drops the Auto highlight and readout.
  useEffect(() => {
    if (state.mode === 'two-point') clearAllOverlay();
  }, [state.mode, clearAllOverlay]);
  const escape = useCallback((): boolean => {
    if (armedRef.current && twoPoint.getState().mode === 'two-point' && twoPoint.clearPending()) {
      return true;
    }
    return cancel();
  }, [armedRef, cancel, twoPoint]);
  const onPickHit = useCallback<PartMeasureSession['onPickHit']>(
    (hit, pointPx, onFallbackPointTap, mode) => {
      if (!armedRef.current) return;
      if (twoPoint.getState().mode === 'two-point') {
        onClearPointMeasure?.();
        pickTwoPointAt(runtime, solidsRef.current, twoPoint, pointPx);
        return;
      }
      onAutoPickHit(hit, pointPx, onFallbackPointTap, mode);
    },
    [armedRef, onAutoPickHit, onClearPointMeasure, runtime, solidsRef, twoPoint],
  );
  return {
    twoPoint,
    armed: armed && state.mode === 'two-point',
    hint: pendingHint(state.pending),
    draw:
      uiMode === 'part' &&
      (state.pending.a !== null || state.saved.items.some((item) => item.visible)),
    escape,
    onPickHit,
  };
}

/** Armed flag plus `start` / `cancel` (cancel also drops a pending 2-point pair and any readout). */
function useMeasureArming(deps: {
  readonly runtime: AppRuntime;
  readonly uiMode: 'sketch' | 'part';
  readonly snapshotRef: { readonly current: PartMeasureSnapshot };
  readonly reqSeqRef: { current: number };
  readonly setSnapshot: (next: PartMeasureSnapshot) => void;
  readonly setImportedHoverHint: (hint: string | null) => void;
  readonly onClearPointMeasure?: (() => void) | undefined;
}) {
  const { uiMode, snapshotRef, reqSeqRef, setSnapshot, setImportedHoverHint } = deps;
  const { onClearPointMeasure } = deps;
  const twoPointStore = deps.runtime.measureTwoPoint;
  const [armed, setArmed] = useState(false);
  const armedRef = useRef(armed);
  armedRef.current = armed;
  const cancel = useCallback((): boolean => {
    const hadState =
      armedRef.current ||
      snapshotRef.current.hovered !== null ||
      snapshotRef.current.measured !== null;
    reqSeqRef.current += 1;
    setArmed(false);
    setImportedHoverHint(null);
    if (hadState) clearUniversalSnap();
    twoPointStore.clearPending();
    setSnapshot({ hovered: null, measured: null });
    return hadState;
  }, [reqSeqRef, setImportedHoverHint, setSnapshot, snapshotRef, twoPointStore]);
  const start = useCallback(() => {
    scheduleRefSnapPreload();
    onClearPointMeasure?.();
    reqSeqRef.current += 1;
    setImportedHoverHint(null);
    clearUniversalSnap();
    twoPointStore.clearPending();
    setSnapshot({ hovered: null, measured: null });
    setArmed(true);
  }, [onClearPointMeasure, reqSeqRef, setImportedHoverHint, setSnapshot, twoPointStore]);
  useEffect(() => {
    if (uiMode !== 'part') cancel();
  }, [uiMode, cancel]);
  return { armed, armedRef, cancel, start };
}

function syncMeasureHoverUniversalSnap(
  runtime: AppRuntime,
  solids: readonly WorldSolidMesh[],
  hit: ModelSelectionRef | null,
  pointPx?: Point2D,
): void {
  if (pointPx) {
    const mod = getLoadedWorldView();
    if (mod) probeMeasureUniversalSnap(runtime, solids, mod, pointPx);
    else scheduleRefSnapPreload();
  } else if (hit === null) {
    clearUniversalSnap();
  }
}

function useMeasureElementHover(args: {
  readonly runtime: AppRuntime;
  readonly armedRef: { readonly current: boolean };
  readonly solidsRef: { readonly current: readonly WorldSolidMesh[] };
  readonly snapshotRef: { readonly current: PartMeasureSnapshot };
  readonly setSnapshot: (next: PartMeasureSnapshot) => void;
  readonly setImportedHoverHint: (hint: string | null) => void;
}) {
  const { runtime, armedRef, solidsRef, snapshotRef, setSnapshot, setImportedHoverHint } = args;
  return useCallback(
    (hit: ModelSelectionRef | null, pointPx?: Point2D) => {
      if (!armedRef.current) return;
      syncMeasureHoverUniversalSnap(runtime, solidsRef.current, hit, pointPx);
      if (runtime.measureTwoPoint.getState().mode === 'two-point') return;
      const target = toMeasureElementTarget(hit, solidsRef.current);
      setImportedHoverHint(
        !target && hit !== null ? 'Edge length and face area need a modelled solid' : null,
      );
      if (snapshotRef.current.hovered !== target) {
        setSnapshot({ hovered: target, measured: snapshotRef.current.measured });
      }
    },
    [armedRef, runtime, setImportedHoverHint, setSnapshot, snapshotRef, solidsRef],
  );
}

/** Part-mode edge/face Measure session (hover highlight without kernel wait, job-lane click readout). */
export function useMeasureElements(
  runtime: AppRuntime,
  solids: readonly WorldSolidMesh[],
  uiMode: 'sketch' | 'part',
  onClearPointMeasure?: () => void,
): PartMeasureSession {
  const [importedHoverHint, setImportedHoverHint] = useState<string | null>(null);
  const { hasOverlay, snapshotRef, reqSeqRef, store, setSnapshot, clearOverlay } =
    useMeasureElementStore(solids);
  const solidsRef = useRef(solids);
  solidsRef.current = solids;
  const { armed, armedRef, cancel, start } = useMeasureArming({
    runtime,
    uiMode,
    snapshotRef,
    reqSeqRef,
    setSnapshot,
    setImportedHoverHint,
    onClearPointMeasure,
  });
  const clearAllOverlay = useCallback(() => {
    setImportedHoverHint(null);
    clearOverlay();
  }, [clearOverlay]);
  const onHoverHit = useMeasureElementHover({
    runtime,
    armedRef,
    solidsRef,
    snapshotRef,
    setSnapshot,
    setImportedHoverHint,
  });
  const onAutoPickHit = useMeasurePickAction({
    runtime,
    armedRef,
    solidsRef,
    snapshotRef,
    reqSeqRef,
    setSnapshot,
    setImportedHoverHint,
    clearAllOverlay,
    onClearPointMeasure,
  });
  const two = useTwoPointSession({
    runtime,
    armed,
    uiMode,
    armedRef,
    solidsRef,
    clearAllOverlay,
    onClearPointMeasure,
    cancel,
    onAutoPickHit,
  });
  const hasModelledSolids = solids.some(hasKernelElements);
  const hasImportedMeshes = solids.some((s) => !hasKernelElements(s));
  return {
    armed,
    hasOverlay,
    tooltip: measureRailTooltip(hasModelledSolids, hasImportedMeshes, uiMode === 'sketch'),
    hint: two.armed
      ? two.hint
      : measurePartHint(armed, importedHoverHint, hasModelledSolids, hasImportedMeshes),
    store,
    twoPoint: two.twoPoint,
    twoPointArmed: two.armed,
    drawTwoPoint: two.draw,
    start,
    cancel,
    escape: two.escape,
    clearOverlay: clearAllOverlay,
    onHoverHit,
    onPickHit: two.onPickHit,
  };
}
