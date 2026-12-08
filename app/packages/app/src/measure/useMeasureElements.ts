import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Point2D } from '@3da/core';
import type { ModelSelectionRef, WorldSolidMesh } from '@3da/render';
import type { ModelSelectMode } from '@3da/ui';
import type { AppRuntime } from '../runtime';
import {
  hasKernelElements,
  measureRailTooltip,
  toMeasureElementTarget,
  type MeasureElementTarget,
  type MeasuredElementState,
} from './measureElements';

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
  readonly start: () => void;
  readonly cancel: () => boolean;
  readonly clearOverlay: () => void;
  readonly onHoverHit: (hit: ModelSelectionRef | null) => void;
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

/** Part-mode edge/face Measure session (hover highlight without kernel wait, job-lane click readout). */
export function useMeasureElements(
  runtime: AppRuntime,
  solids: readonly WorldSolidMesh[],
  uiMode: 'sketch' | 'part',
  onClearPointMeasure?: () => void,
): PartMeasureSession {
  const [armed, setArmed] = useState(false);
  const [importedHoverHint, setImportedHoverHint] = useState<string | null>(null);
  const { hasOverlay, snapshotRef, reqSeqRef, store, setSnapshot, clearOverlay } =
    useMeasureElementStore(solids);
  const solidsRef = useRef(solids);
  solidsRef.current = solids;
  const armedRef = useRef(armed);
  armedRef.current = armed;

  const clearAllOverlay = useCallback(() => {
    setImportedHoverHint(null);
    clearOverlay();
  }, [clearOverlay]);

  const cancel = useCallback((): boolean => {
    const hadState =
      armedRef.current ||
      snapshotRef.current.hovered !== null ||
      snapshotRef.current.measured !== null;
    reqSeqRef.current += 1;
    setArmed(false);
    setImportedHoverHint(null);
    setSnapshot({ hovered: null, measured: null });
    return hadState;
  }, [reqSeqRef, setSnapshot, snapshotRef]);

  const start = useCallback(() => {
    onClearPointMeasure?.();
    reqSeqRef.current += 1;
    setImportedHoverHint(null);
    setSnapshot({ hovered: null, measured: null });
    setArmed(true);
  }, [onClearPointMeasure, reqSeqRef, setSnapshot]);

  useEffect(() => {
    if (uiMode !== 'part') cancel();
  }, [uiMode, cancel]);

  const onHoverHit = useCallback(
    (hit: ModelSelectionRef | null) => {
      if (!armedRef.current) return;
      const target = toMeasureElementTarget(hit, solidsRef.current);
      setImportedHoverHint(
        !target && hit !== null ? 'Edge length and face area need a modelled solid' : null,
      );
      if (snapshotRef.current.hovered !== target) {
        setSnapshot({ hovered: target, measured: snapshotRef.current.measured });
      }
    },
    [setSnapshot, snapshotRef],
  );

  const onPickHit = useMeasurePickAction({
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

  const hasModelledSolids = solids.some(hasKernelElements);
  const hasImportedMeshes = solids.some((s) => !hasKernelElements(s));
  return {
    armed,
    hasOverlay,
    tooltip: measureRailTooltip(hasModelledSolids, hasImportedMeshes, uiMode === 'sketch'),
    hint: measurePartHint(armed, importedHoverHint, hasModelledSolids, hasImportedMeshes),
    store,
    start,
    cancel,
    clearOverlay: clearAllOverlay,
    onHoverHit,
    onPickHit,
  };
}
