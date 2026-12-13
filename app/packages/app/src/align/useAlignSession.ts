import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { ModelSelectionRef, WorldSolidMesh } from '@3da/render';
import type { Point2D } from '@3da/core';
import type {
  AlignComputeResult,
  AlignEntityRef,
  AlignMode,
  AlignOptions,
} from '../../../features/alignment-tools/src/types';
import type { UniversalSnapKind } from '../../../features/ref-center-snap/src/types';
import type { ModelWorkspace } from '../model/useModelWorkspace';
import type { AppRuntime } from '../runtime';
import { scheduleRefSnapPreload } from '../snap/refSnapLoader';
import { clearUniversalSnap, probeUniversalSnap } from '../snap/universalSnapHelper';
import { getLoadedWorldView } from '../world/worldViewLoader';
import { loadAlignFeature, type AlignFeatureModule } from './alignFeatureLoader';
import {
  ALIGN_FALLBACK_RESULT,
  INITIAL_ALIGN_OPTIONS,
  commitAlignTransforms,
  distinctBodyCount,
  resolvePreselection,
  syncAlignExternalPreview,
} from './alignSessionHelpers';

export type AlignSession = {
  readonly open: boolean;
  readonly canOpen: boolean;
  readonly tooltip: string;
  readonly module: AlignFeatureModule | null;
  readonly pickingSlot: 'from' | 'to' | null;
  readonly hoveredRef: ModelSelectionRef | null;
  readonly fromRef: AlignEntityRef | null;
  readonly toRef: AlignEntityRef | null;
  readonly extraMovingCount: number;
  readonly mode: AlignMode | null;
  readonly options: AlignOptions;
  readonly result: AlignComputeResult;
  readonly sameBodyHint: string | null;
  readonly start: () => void;
  readonly cancel: () => boolean;
  readonly selectSlot: (slot: 'from' | 'to') => void;
  readonly updateOptions: (patch: Partial<AlignOptions>) => void;
  readonly onHoverHit: (hit: ModelSelectionRef | null, pointPx?: Point2D) => void;
  readonly onPickHit: (hit: ModelSelectionRef | null, pointPx?: Point2D) => void;
  readonly apply: () => void;
};

type AlignInternalState = {
  readonly open: boolean;
  readonly mod: AlignFeatureModule | null;
  readonly pickingSlot: 'from' | 'to' | null;
  readonly hoveredRef: ModelSelectionRef | null;
  readonly fromRef: AlignEntityRef | null;
  readonly toRef: AlignEntityRef | null;
  readonly extraMoving: readonly AlignEntityRef[];
  readonly options: AlignOptions;
  readonly sameBodyHint: string | null;
};

const INITIAL_STATE: AlignInternalState = {
  open: false,
  mod: null,
  pickingSlot: 'from',
  hoveredRef: null,
  fromRef: null,
  toRef: null,
  extraMoving: [],
  options: INITIAL_ALIGN_OPTIONS,
  sameBodyHint: null,
};

function useAlignComputedState(state: AlignInternalState) {
  const mode = useMemo<AlignMode | null>(
    () =>
      state.mod && state.fromRef && state.toRef
        ? state.mod.detectAlignMode(state.fromRef, state.toRef)
        : null,
    [state.mod, state.fromRef, state.toRef],
  );
  const result = useMemo<AlignComputeResult>(
    () =>
      state.mod
        ? state.mod.computeAlignmentTransform(state.fromRef, state.toRef, state.options)
        : ALIGN_FALLBACK_RESULT,
    [state.mod, state.fromRef, state.toRef, state.options],
  );
  return { mode, result };
}

function useAlignLifecycleEffects(args: {
  readonly state: AlignInternalState;
  readonly result: AlignComputeResult;
  readonly mode: AlignMode | null;
  readonly solids: readonly WorldSolidMesh[];
  readonly runtime: AppRuntime;
  readonly uiMode: 'sketch' | 'part';
  readonly cancel: () => boolean;
  readonly ownsPreviewRef: { current: boolean };
}): void {
  const { state, result, mode, solids, runtime, uiMode, cancel, ownsPreviewRef } = args;
  useEffect(() => {
    syncAlignExternalPreview({
      open: state.open,
      mod: state.mod,
      result,
      fromRef: state.fromRef,
      toRef: state.toRef,
      extraMoving: state.extraMoving,
      mode,
      options: state.options,
      solids,
      runtime,
      ownsPreviewRef,
    });
  }, [state, result, mode, solids, runtime, ownsPreviewRef]);

  useEffect(() => {
    if (uiMode !== 'part' && state.open) cancel();
  }, [uiMode, state.open, cancel]);

  useEffect(
    () => () => {
      if (ownsPreviewRef.current) {
        ownsPreviewRef.current = false;
        runtime.model.externalToolPreview.set(null);
      }
    },
    [runtime, ownsPreviewRef],
  );
}

const ALIGN_SNAP_KINDS = new Set<UniversalSnapKind>([
  'circle-center',
  'circle-quadrant',
  'edge-midpoint',
  'face-center',
  'part-center',
]);

function resolveAlignSnapEntity(
  mod: AlignFeatureModule,
  solids: readonly WorldSolidMesh[],
  runtime: AppRuntime,
  modelUi: ModelWorkspace,
  hit: ModelSelectionRef | null,
  pointPx?: Point2D,
): AlignEntityRef | null {
  if (!pointPx || !runtime.snapSettings.getSettings().enabled) return null;
  const worldView = getLoadedWorldView();
  if (!worldView) return null;
  const units = runtime.store.getDocument().units;
  const match = probeUniversalSnap({
    worldView,
    camera: runtime.store.getCamera(),
    viewport: runtime.getCanvasSize(),
    pointerPx: pointPx,
    solids,
    enabled: true,
    coarse: runtime.getLastInputDevice() === 'touch',
    includeKinds: ALIGN_SNAP_KINDS,
    displayUnit: units.displayUnit,
    precision: units.precision,
  });
  if (!match || match.target.kind === 'rect-midpoint') return null;
  if (match.target.kind === 'part-center' && (hit?.kind === 'face' || hit?.kind === 'edge')) {
    return null;
  }
  const solid = solids.find((s) => s.handleId === match.target.handleId);
  if (!solid) return null;
  const selectionRef: ModelSelectionRef =
    match.target.kind === 'edge-midpoint' && match.target.edgeId !== undefined
      ? {
          kind: 'edge',
          handleId: match.target.handleId,
          edgeId: match.target.edgeId,
          pointMm: match.target.worldMm,
        }
      : match.target.kind === 'face-center' && match.target.faceId !== undefined
        ? {
            kind: 'face',
            handleId: match.target.handleId,
            faceId: match.target.faceId,
            pointMm: match.target.worldMm,
          }
        : {
            kind: 'vertex',
            handleId: match.target.handleId,
            pointMm: match.target.worldMm,
          };
  const extracted = mod.extractAlignEntityFromSolid(
    selectionRef,
    solid,
    runtime.store.getDocument(),
    modelUi.lastRebuild ?? null,
  );
  if (!extracted) return null;
  if (selectionRef.kind === 'edge' || selectionRef.kind === 'face') return extracted;
  return { ...extracted, elementLabel: `${extracted.bodyLabel} · ${match.target.label}` };
}

function useAlignPickHandler(
  state: AlignInternalState,
  modelUi: ModelWorkspace,
  runtime: AppRuntime,
  setState: (updater: (prev: AlignInternalState) => AlignInternalState) => void,
) {
  return useCallback(
    (hit: ModelSelectionRef | null, pointPx?: Point2D): void => {
      if (!state.open || !state.mod) return;
      const snappedPicked = resolveAlignSnapEntity(
        state.mod,
        modelUi.solids,
        runtime,
        modelUi,
        hit,
        pointPx,
      );
      let picked = snappedPicked;
      if (!picked) {
        if (!hit || hit.kind === 'sketch') return;
        const solid = modelUi.solids.find((s) => s.handleId === hit.handleId);
        if (!solid) return;
        picked = state.mod.extractAlignEntityFromSolid(
          hit,
          solid,
          runtime.store.getDocument(),
          modelUi.lastRebuild ?? null,
        );
      }
      if (!picked) return;
      const slot = state.pickingSlot ?? 'to';
      const opposite = slot === 'from' ? state.toRef : state.fromRef;
      if (opposite && state.mod.isSameBodyEntity(picked, opposite)) {
        setState((prev) => ({ ...prev, sameBodyHint: 'Pick a second body to align to.' }));
        return;
      }
      setState((prev) => ({
        ...prev,
        sameBodyHint: null,
        extraMoving: [],
        fromRef: slot === 'from' ? picked : prev.fromRef,
        toRef: slot === 'to' ? picked : prev.toRef,
        pickingSlot: slot === 'from' ? (prev.toRef ? null : 'to') : prev.fromRef ? null : 'from',
      }));
    },
    [
      state.open,
      state.mod,
      state.pickingSlot,
      state.fromRef,
      state.toRef,
      modelUi,
      runtime,
      setState,
    ],
  );
}

function useAlignHoverHandler(
  open: boolean,
  solids: readonly WorldSolidMesh[],
  runtime: AppRuntime,
  setState: (updater: (prev: AlignInternalState) => AlignInternalState) => void,
) {
  return useCallback(
    (hoveredRef: ModelSelectionRef | null, pointPx?: Point2D): void => {
      if (open && pointPx) {
        const worldView = getLoadedWorldView();
        if (worldView) {
          const units = runtime.store.getDocument().units;
          probeUniversalSnap({
            worldView,
            camera: runtime.store.getCamera(),
            viewport: runtime.getCanvasSize(),
            pointerPx: pointPx,
            solids,
            enabled: runtime.snapSettings.getSettings().enabled,
            coarse: runtime.getLastInputDevice() === 'touch',
            includeKinds: ALIGN_SNAP_KINDS,
            displayUnit: units.displayUnit,
            precision: units.precision,
          });
        }
      } else {
        clearUniversalSnap();
      }
      setState((prev) => ({ ...prev, hoveredRef }));
    },
    [open, solids, runtime, setState],
  );
}

function useAlignSessionLifecycle(args: {
  readonly open: boolean;
  readonly canOpen: boolean;
  readonly tooltip: string;
  readonly runtime: AppRuntime;
  readonly modelUi: ModelWorkspace;
  readonly ownsPreviewRef: { current: boolean };
  readonly onBeforeOpen: () => void;
  readonly showToast: (text: string, tone?: 'success' | 'warn') => void;
  readonly setState: (updater: (prev: AlignInternalState) => AlignInternalState) => void;
}) {
  const {
    open,
    canOpen,
    tooltip,
    runtime,
    modelUi,
    ownsPreviewRef,
    onBeforeOpen,
    showToast,
    setState,
  } = args;
  const cancel = useCallback((): boolean => {
    if (!open) return false;
    clearUniversalSnap();
    setState((prev) => ({ ...prev, open: false, hoveredRef: null, sameBodyHint: null }));
    if (ownsPreviewRef.current) {
      ownsPreviewRef.current = false;
      runtime.model.externalToolPreview.set(null);
    }
    return true;
  }, [open, runtime, ownsPreviewRef, setState]);

  const start = useCallback((): void => {
    if (open) {
      cancel();
      return;
    }
    if (!canOpen) {
      showToast(tooltip, 'warn');
      return;
    }
    scheduleRefSnapPreload();
    onBeforeOpen();
    void loadAlignFeature().then((loaded) => {
      const pre = resolvePreselection(loaded, modelUi, runtime);
      setState((prev) => ({
        ...prev,
        mod: loaded,
        fromRef: pre.from,
        toRef: pre.to,
        extraMoving: pre.extraMoving,
        pickingSlot: pre.pickingSlot,
        options: loaded.DEFAULT_ALIGN_OPTIONS,
        sameBodyHint: null,
        hoveredRef: null,
        open: true,
      }));
    });
  }, [open, canOpen, tooltip, cancel, onBeforeOpen, modelUi, runtime, showToast, setState]);

  return { cancel, start };
}

export function useAlignSession(
  runtime: AppRuntime,
  modelUi: ModelWorkspace,
  uiMode: 'sketch' | 'part',
  onBeforeOpen: () => void,
  showToast: (text: string, tone?: 'success' | 'warn') => void,
): AlignSession {
  const [state, setState] = useState<AlignInternalState>(INITIAL_STATE);
  const ownsPreviewRef = useRef(false);
  const canOpen = uiMode === 'part' && distinctBodyCount(modelUi.solids) >= 2;
  const tooltip = canOpen
    ? 'Align bodies, faces, edges, or vertices'
    : 'Align: create at least 2 bodies first';
  const { mode, result } = useAlignComputedState(state);
  const { cancel, start } = useAlignSessionLifecycle({
    open: state.open,
    canOpen,
    tooltip,
    runtime,
    modelUi,
    ownsPreviewRef,
    onBeforeOpen,
    showToast,
    setState,
  });

  useAlignLifecycleEffects({
    state,
    result,
    mode,
    solids: modelUi.solids,
    runtime,
    uiMode,
    cancel,
    ownsPreviewRef,
  });

  const onPickHit = useAlignPickHandler(state, modelUi, runtime, setState);
  const onHoverHit = useAlignHoverHandler(state.open, modelUi.solids, runtime, setState);

  return {
    open: state.open,
    canOpen,
    tooltip,
    module: state.mod,
    pickingSlot: state.pickingSlot,
    hoveredRef: state.hoveredRef,
    fromRef: state.fromRef,
    toRef: state.toRef,
    extraMovingCount: state.extraMoving.length,
    mode,
    options: state.options,
    result,
    sameBodyHint: state.sameBodyHint,
    start,
    cancel,
    selectSlot: (slot) => {
      setState((prev) => ({ ...prev, sameBodyHint: null, pickingSlot: slot }));
    },
    updateOptions: (patch) => {
      setState((prev) => ({ ...prev, options: { ...prev.options, ...patch } }));
    },
    onHoverHit,
    onPickHit,
    apply: () => {
      if (!state.open || !state.mod || !result.ok || !state.fromRef || !state.toRef) return;
      commitAlignTransforms({
        mod: state.mod,
        mode,
        fromRef: state.fromRef,
        toRef: state.toRef,
        extraMoving: state.extraMoving,
        options: state.options,
        result,
        runtime,
        onDone: cancel,
        showToast,
      });
    },
  };
}
