import { useCallback, useMemo, useRef, useState } from 'react';
import {
  setActiveSketchCommand,
  type CameraState,
  type Feature,
  type HoleFeature,
  type NodeId,
  type ProjectDocument,
} from '@3da/core';
import type { RebuildResult } from '@3da/kernel';
import type { ModelSelectionRef, ToolPreviewTone, WorldSolidMesh } from '@3da/render';
import { computeSensibleHoleOffsetMm, type HoleDraft } from '../../../features/hole/src/index';
import type { BodyMeshView, RebuildController } from '../model/rebuildController';
import type { AppRuntime } from '../runtime';
import { scheduleRefSnapPreload } from '../snap/refSnapLoader';
import { clearUniversalSnap } from '../snap/universalSnapHelper';
import { getLoadedWorldView } from '../world/worldViewLoader';
import type { HoleHoverState } from './HoleCanvasOverlay';
import {
  dragHolePointInDraft,
  recomputeHolePointForReferenceOffset,
} from './holeFaceReferencePick';
import { getLoadedHoleFeature, loadHoleFeature } from './holeFeatureLoader';
import {
  buildHoleMeta,
  buildHolePreviewFeatureList,
  commitHoleWithModule,
  createInitialHoleDraft,
  draftFromExistingHole,
  findSolidBboxForBody,
  handleHoleCanvasClick,
  handleHoleCanvasHover,
  holeToolPreviewTone,
  holeValidationError,
  projectPointerOntoHolePlane,
} from './holeSessionHelpers';
import { useHoleReferenceActions } from './useHoleReferenceActions';

export type HoleSessionDeps = {
  readonly runtime: AppRuntime;
  readonly doc: ProjectDocument;
  readonly camera: CameraState;
  readonly viewport: { readonly width: number; readonly height: number };
  readonly rebuild: RebuildController;
  readonly features: readonly Feature[];
  readonly componentId: NodeId;
  readonly solids: readonly WorldSolidMesh[];
  readonly meshes: readonly BodyMeshView[];
  readonly selectedSolids: readonly ModelSelectionRef[];
  readonly lastRebuild: RebuildResult | null;
  readonly kernelStatus: 'idle' | 'loading' | 'ready' | 'error';
  readonly showToast: (text: string, tone?: 'success' | 'warn') => void;
  readonly setAppMode: (mode: 'model') => void;
  readonly startKernel: () => void;
};

export type HoleSession = {
  readonly open: boolean;
  readonly draft: HoleDraft | null;
  readonly editingFeatureId: NodeId | null;
  readonly toolPreviewTone: ToolPreviewTone | null;
  readonly meshes?: readonly { readonly mesh: WorldSolidMesh['mesh'] }[] | undefined;
  readonly selectedPointIndex: number | null;
  readonly setSelectedPointIndex: (index: number | null) => void;
  readonly hoverState: HoleHoverState | null;
  readonly canApply: boolean;
  readonly disabledReason: string | undefined;
  readonly contextLabel: string;
  readonly featureLabel: string;
  readonly openHole: (feature?: HoleFeature) => void;
  readonly updateDraft: (patch: Partial<HoleDraft>) => void;
  readonly updatePointCoord: (index: number, axis: 'x' | 'y', mm: number) => void;
  readonly removePoint: (index: number) => void;
  readonly toggleReferencePicking: () => void;
  readonly exitReferencePicking: () => void;
  readonly clearReference: () => void;
  readonly flipReference: () => void;
  readonly toggleReference2Picking: () => void;
  readonly clearReference2: () => void;
  readonly flipReference2: () => void;
  readonly updateReferenceOffset: (offsetMm: number, offsetYMm?: number) => void;
  readonly updateReference2Offset: (offsetMm: number) => void;
  readonly updateHoleCount: (count: number) => void;
  readonly updateHoleSpacing: (spacingMm: number) => void;
  readonly pickOutlinerReference: (nodeId: NodeId) => boolean;
  readonly onCanvasClick: (pointPx: { readonly x: number; readonly y: number }) => void;
  readonly onCanvasHover: (pointPx: { readonly x: number; readonly y: number }) => void;
  readonly onCanvasHoverEnd: () => void;
  readonly onDragPoint: (
    index: number,
    pointPx: { readonly x: number; readonly y: number },
    bypassSnap: boolean,
  ) => void;
  readonly applyDraft: () => void;
  readonly cancelDraft: () => void;
};

function useHoleDraftMutators(
  draftRef: { current: HoleDraft | null },
  setSelectedPointIndex: (fn: (prev: number | null) => number | null) => void,
  commitDraftState: (next: HoleDraft | null) => void,
) {
  const updateDraft = useCallback(
    (patch: Partial<HoleDraft>) => {
      const current = draftRef.current;
      if (!current) return;
      let next: HoleDraft = { ...current, ...patch };
      if (patch.diameterMm !== undefined && !current.referenceOffsetEdited) {
        const nextOffset = computeSensibleHoleOffsetMm(patch.diameterMm, current.faceSpanMm);
        next = { ...next, referenceOffsetMm: nextOffset };
        if (next.reference) {
          next = recomputeHolePointForReferenceOffset(
            next,
            null,
            nextOffset,
            next.referenceOffsetYMm,
          );
        }
      }
      commitDraftState(next);
    },
    [commitDraftState, draftRef],
  );
  const updatePointCoord = useCallback(
    (index: number, axis: 'x' | 'y', mm: number) => {
      const current = draftRef.current;
      if (!current || !current.pointsMm[index]) return;
      commitDraftState({
        ...current,
        pointsMm: current.pointsMm.map((pt, i) => (i === index ? { ...pt, [axis]: mm } : pt)),
      });
    },
    [commitDraftState, draftRef],
  );
  const removePoint = useCallback(
    (index: number) => {
      const current = draftRef.current;
      if (!current) return;
      const nextPoints = current.pointsMm.filter((_, i) => i !== index);
      setSelectedPointIndex((prev) =>
        prev === null || prev === index ? null : prev > index ? prev - 1 : prev,
      );
      commitDraftState({
        ...current,
        pointsMm: nextPoints,
        holeCount: Math.max(1, nextPoints.length),
        ...(nextPoints.length === 0
          ? { face: null, targetBodyId: null, faceLabel: '', facePlane: null }
          : {}),
      });
    },
    [commitDraftState, draftRef, setSelectedPointIndex],
  );
  return { updateDraft, updatePointCoord, removePoint };
}

function prepareHoleOpen(
  deps: HoleSessionDeps,
  feature: HoleFeature | undefined,
  setHoleModReady: (ready: boolean) => void,
): HoleDraft {
  deps.startKernel();
  void loadHoleFeature().then(
    () => {
      setHoleModReady(true);
    },
    () => undefined,
  );
  deps.runtime.toolManager.deactivate({ force: 'discard' });
  if (deps.runtime.store.getDocument().activeSketchId !== null) {
    deps.runtime.store.applyTransient(setActiveSketchCommand(null));
  }
  deps.setAppMode('model');
  return feature
    ? draftFromExistingHole(deps.doc, deps.lastRebuild, feature)
    : createInitialHoleDraft({
        ...deps,
        pickedSketchIds: deps.runtime.pickState.getSnapshot().pickedSketchIds,
      });
}

function useHoleLifecycle(
  deps: HoleSessionDeps,
  refs: {
    readonly draftRef: { current: HoleDraft | null };
    readonly editingIdRef: { current: NodeId | null };
  },
  setters: {
    readonly setDraft: (next: HoleDraft | null) => void;
    readonly setEditingFeatureId: (id: NodeId | null) => void;
    readonly setSelectedPointIndex: (index: number | null) => void;
    readonly setHoverState: (next: HoleHoverState | null) => void;
    readonly setHoleModReady: (ready: boolean) => void;
  },
) {
  const { draftRef, editingIdRef } = refs;
  const { setDraft, setEditingFeatureId, setSelectedPointIndex, setHoverState, setHoleModReady } =
    setters;
  const commitDraftState = useCallback(
    (next: HoleDraft | null) => {
      draftRef.current = next;
      setDraft(next);
      if (!next || holeValidationError(next) !== undefined) {
        deps.rebuild.clearPreview();
        return;
      }
      const list = buildHolePreviewFeatureList(deps.features, editingIdRef.current, next);
      void deps.rebuild.preview(list, 'preview').catch(() => undefined);
      void deps.rebuild.toolPreview(list, 'preview').catch(() => undefined);
    },
    [deps.features, deps.rebuild, draftRef, editingIdRef, setDraft],
  );
  const openHole = useCallback(
    (feature?: HoleFeature) => {
      scheduleRefSnapPreload();
      clearUniversalSnap();
      setHoverState(null);
      setSelectedPointIndex(null);
      editingIdRef.current = feature?.id ?? null;
      setEditingFeatureId(feature?.id ?? null);
      commitDraftState(prepareHoleOpen(deps, feature, setHoleModReady));
    },
    [
      commitDraftState,
      deps,
      editingIdRef,
      setEditingFeatureId,
      setHoleModReady,
      setHoverState,
      setSelectedPointIndex,
    ],
  );
  const cancelDraft = useCallback(() => {
    clearUniversalSnap();
    if (draftRef.current === null) return;
    deps.rebuild.clearPreview();
    draftRef.current = null;
    editingIdRef.current = null;
    setDraft(null);
    setEditingFeatureId(null);
    setSelectedPointIndex(null);
    setHoverState(null);
  }, [
    deps.rebuild,
    draftRef,
    editingIdRef,
    setDraft,
    setEditingFeatureId,
    setHoverState,
    setSelectedPointIndex,
  ]);
  return { commitDraftState, openHole, cancelDraft };
}

function useHoleApplyCallback(
  deps: HoleSessionDeps,
  draftRef: { current: HoleDraft | null },
  editingIdRef: { current: NodeId | null },
  cancelDraft: () => void,
) {
  return useCallback(() => {
    const current = draftRef.current;
    const err = holeValidationError(current);
    if (!current || err !== undefined) {
      deps.showToast(err ?? 'Hole could not be applied', 'warn');
      return;
    }
    const storedHole = () => deps.features.find((f) => f.id === editingIdRef.current);
    const loaded = getLoadedHoleFeature();
    if (loaded) {
      commitHoleWithModule(deps, loaded, current, editingIdRef.current, cancelDraft, storedHole());
      return;
    }
    void loadHoleFeature().then(
      (mod) => {
        commitHoleWithModule(deps, mod, current, editingIdRef.current, cancelDraft, storedHole());
      },
      () => {
        deps.showToast('Hole module failed to load', 'warn');
      },
    );
  }, [cancelDraft, deps, draftRef, editingIdRef]);
}

function useHoleCanvasCallbacks(args: {
  readonly deps: HoleSessionDeps;
  readonly draftRef: { current: HoleDraft | null };
  readonly selectedPointRef: { current: number | null };
  readonly setSelectedPointIndex: (index: number | null) => void;
  readonly setHoverState: (next: HoleHoverState | null) => void;
  readonly commitDraftState: (next: HoleDraft | null) => void;
}) {
  const {
    deps,
    draftRef,
    selectedPointRef,
    setSelectedPointIndex,
    setHoverState,
    commitDraftState,
  } = args;
  const onCanvasClick = useCallback(
    (pointPx: { readonly x: number; readonly y: number }) => {
      handleHoleCanvasClick(
        deps,
        draftRef,
        pointPx,
        selectedPointRef.current,
        setSelectedPointIndex,
        commitDraftState,
      );
    },
    [commitDraftState, deps, draftRef, selectedPointRef, setSelectedPointIndex],
  );
  const onCanvasHover = useCallback(
    (pointPx: { readonly x: number; readonly y: number }) => {
      handleHoleCanvasHover(deps, draftRef, pointPx, setHoverState);
    },
    [deps, draftRef, setHoverState],
  );
  const onCanvasHoverEnd = useCallback(() => {
    clearUniversalSnap();
    setHoverState(null);
  }, [setHoverState]);
  const onDragPoint = useCallback(
    (index: number, pointPx: { readonly x: number; readonly y: number }, bypassSnap: boolean) => {
      const current = draftRef.current;
      const worldView = getLoadedWorldView();
      if (!current?.facePlane || !worldView) return;
      const nextPt = projectPointerOntoHolePlane(
        worldView,
        deps.camera,
        deps.viewport,
        current.facePlane,
        pointPx,
        bypassSnap,
      );
      if (!nextPt) return;
      setSelectedPointIndex(index);
      commitDraftState(dragHolePointInDraft(current, index, nextPt));
    },
    [commitDraftState, deps.camera, deps.viewport, draftRef, setSelectedPointIndex],
  );
  return { onCanvasClick, onCanvasHover, onCanvasHoverEnd, onDragPoint };
}

/** Manages the Hole tool draft, face point clicking, hover X / Y, live cyan 3D ghost, and single-undo apply. */
export function useHoleSession(deps: HoleSessionDeps): HoleSession {
  const [draft, setDraft] = useState<HoleDraft | null>(null);
  const draftRef = useRef<HoleDraft | null>(null);
  const [editingFeatureId, setEditingFeatureId] = useState<NodeId | null>(null);
  const editingIdRef = useRef<NodeId | null>(null);
  const [selectedPointIndex, setSelectedPointIndex] = useState<number | null>(null);
  const selectedPointRef = useRef<number | null>(null);
  selectedPointRef.current = selectedPointIndex;
  const [hoverState, setHoverState] = useState<HoleHoverState | null>(null);
  const [holeModReady, setHoleModReady] = useState(() => getLoadedHoleFeature() !== null);

  const { commitDraftState, openHole, cancelDraft } = useHoleLifecycle(
    deps,
    { draftRef, editingIdRef },
    { setDraft, setEditingFeatureId, setSelectedPointIndex, setHoverState, setHoleModReady },
  );
  const mutators = useHoleDraftMutators(draftRef, setSelectedPointIndex, commitDraftState);
  const refActions = useHoleReferenceActions(
    deps,
    draftRef,
    selectedPointRef,
    setSelectedPointIndex,
    commitDraftState,
  );
  const canvasCallbacks = useHoleCanvasCallbacks({
    deps,
    draftRef,
    selectedPointRef,
    setSelectedPointIndex,
    setHoverState,
    commitDraftState,
  });
  const applyDraft = useHoleApplyCallback(deps, draftRef, editingIdRef, cancelDraft);
  const ghostMeshes = useMemo(() => {
    if (!draft || editingFeatureId !== null || !holeModReady) return undefined;
    const mod = getLoadedHoleFeature();
    if (!mod) return undefined;
    const raw = mod.buildHoleGhostMeshes(
      draft,
      findSolidBboxForBody(deps.meshes, draft.targetBodyId),
      hoverState,
    );
    return raw.length > 0 ? raw.map((mesh) => ({ mesh })) : undefined;
  }, [deps.meshes, draft, editingFeatureId, holeModReady, hoverState]);

  const disabledReason = holeValidationError(draft);
  const { contextLabel, featureLabel } = buildHoleMeta(deps, draft, editingFeatureId);
  const toolPreviewTone =
    ghostMeshes && ghostMeshes.length > 0 ? ('add' as const) : holeToolPreviewTone(draft);
  return {
    open: draft !== null,
    draft,
    editingFeatureId,
    toolPreviewTone,
    ...(ghostMeshes ? { meshes: ghostMeshes } : {}),
    selectedPointIndex,
    setSelectedPointIndex,
    hoverState,
    canApply: disabledReason === undefined && deps.kernelStatus === 'ready',
    disabledReason,
    contextLabel,
    featureLabel,
    openHole,
    ...mutators,
    ...refActions,
    ...canvasCallbacks,
    applyDraft,
    cancelDraft,
  };
}
