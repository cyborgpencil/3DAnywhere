import { useCallback, useMemo, useRef, useState } from 'react';
import {
  setActiveSketchCommand,
  type Feature,
  type FeatureHostContext,
  type HoleFeature,
  type HostBodyMeshView,
  type NodeId,
  type ProjectDocument,
  type ToolPreviewTone,
  type Vec2Mm,
  type Vec3Mm,
  type WorldSolidMeshData,
} from '@3da/core';
import { computeSensibleHoleOffsetMm } from './holeReferenceMath';
import type * as HoleFeatureIndex from './index';
import type { HoleDraft, HoleFacePlane } from './types';
import {
  buildHoleMeta,
  buildHolePreviewFeatureList,
  holeToolPreviewTone,
  holeValidationError,
  type HoleHoverState,
} from './holeSessionHelpers';

export type HoleFeatureApi = Pick<
  typeof HoleFeatureIndex,
  'applyHoleDraft' | 'buildHoleGhostMeshes' | 'buildHoleUpdatePatch'
>;

export type HoleFeatureBridge = {
  readonly load: () => Promise<HoleFeatureApi>;
  readonly getLoaded: () => HoleFeatureApi | null;
};

export type HoleSessionAdapters = {
  readonly createInitialDraft: () => HoleDraft;
  readonly draftFromExisting: (feature: HoleFeature) => HoleDraft;
  readonly recomputeReferenceOffset: (
    draft: HoleDraft,
    nextOffset: number,
    nextOffsetY: number | undefined,
  ) => HoleDraft;
  readonly dragPointInDraft: (draft: HoleDraft, index: number, nextPt: Vec2Mm) => HoleDraft;
  readonly projectPointerOntoPlane: (
    plane: HoleFacePlane,
    pointPx: { readonly x: number; readonly y: number },
    bypassSnap: boolean,
  ) => Vec2Mm | null;
  readonly handleCanvasClick: (
    draftRef: { current: HoleDraft | null },
    pointPx: { readonly x: number; readonly y: number },
    selectedPointIndex: number | null,
    setSelectedPointIndex: (index: number | null) => void,
    commitDraftState: (next: HoleDraft | null) => void,
  ) => void;
  readonly handleCanvasHover: (
    draftRef: { current: HoleDraft | null },
    pointPx: { readonly x: number; readonly y: number },
    setHoverState: (next: HoleHoverState | null) => void,
  ) => void;
  readonly commitWithModule: (
    mod: HoleFeatureApi,
    current: HoleDraft,
    editId: NodeId | null,
    onSuccess: () => void,
    storedFeature?: Feature,
  ) => void;
  readonly findSolidBboxForBody: (
    bodyId: NodeId | null,
  ) => { readonly min: Vec3Mm; readonly max: Vec3Mm } | null;
  readonly findFeatureName: (doc: ProjectDocument, featureId: NodeId) => string | undefined;
  readonly scheduleRefSnapPreload: () => void;
  readonly clearUniversalSnap: () => void;
  readonly useReferenceActions: (
    draftRef: { current: HoleDraft | null },
    selectedPointRef: { current: number | null },
    setSelectedPointIndex: (index: number | null) => void,
    commitDraftState: (next: HoleDraft | null) => void,
  ) => {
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
  };
};

export type HoleFeatureSessionDeps = {
  readonly host: FeatureHostContext;
  readonly doc: ProjectDocument;
  readonly features: readonly Feature[];
  readonly meshes: readonly HostBodyMeshView[];
  readonly kernelStatus: 'idle' | 'loading' | 'ready' | 'error';
  readonly featureBridge: HoleFeatureBridge;
  readonly adapters: HoleSessionAdapters;
};

export type HoleSession = {
  readonly open: boolean;
  readonly draft: HoleDraft | null;
  readonly editingFeatureId: NodeId | null;
  readonly toolPreviewTone: ToolPreviewTone | null;
  readonly meshes?: readonly { readonly mesh: WorldSolidMeshData }[] | undefined;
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
  recomputeReferenceOffset: HoleSessionAdapters['recomputeReferenceOffset'],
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
          next = recomputeReferenceOffset(next, nextOffset, next.referenceOffsetYMm);
        }
      }
      commitDraftState(next);
    },
    [commitDraftState, draftRef, recomputeReferenceOffset],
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

function useHoleLifecycle(
  deps: HoleFeatureSessionDeps,
  refs: {
    readonly draftRef: { current: HoleDraft | null };
    readonly editingIdRef: { current: NodeId | null };
  },
  setters: {
    readonly setDraft: (next: HoleDraft | null) => void;
    readonly setEditingFeatureId: (id: NodeId | null) => void;
    readonly setSelectedPointIndex: (index: number | null) => void;
    readonly setHoverState: (next: HoleHoverState | null) => void;
  },
) {
  const { draftRef, editingIdRef } = refs;
  const { setDraft, setEditingFeatureId, setSelectedPointIndex, setHoverState } = setters;
  const commitDraftState = useCallback(
    (next: HoleDraft | null) => {
      draftRef.current = next;
      setDraft(next);
      if (!next || holeValidationError(next) !== undefined) {
        deps.host.kernel.clearPreview();
        return;
      }
      const list = buildHolePreviewFeatureList(deps.features, editingIdRef.current, next);
      void deps.host.kernel.preview(list, 'preview').catch(() => undefined);
      void deps.host.kernel.toolPreview(list, 'preview').catch(() => undefined);
    },
    [deps.features, deps.host.kernel, draftRef, editingIdRef, setDraft],
  );
  const cancelDraft = useCallback(() => {
    deps.adapters.clearUniversalSnap();
    if (draftRef.current === null) return;
    deps.host.kernel.clearPreview();
    draftRef.current = null;
    editingIdRef.current = null;
    setDraft(null);
    setEditingFeatureId(null);
    setSelectedPointIndex(null);
    setHoverState(null);
  }, [
    deps.adapters,
    deps.host.kernel,
    draftRef,
    editingIdRef,
    setDraft,
    setEditingFeatureId,
    setHoverState,
    setSelectedPointIndex,
  ]);
  return { commitDraftState, cancelDraft };
}

function useHoleOpenAction(
  deps: HoleFeatureSessionDeps,
  refs: { readonly editingIdRef: { current: NodeId | null } },
  setters: {
    readonly setEditingFeatureId: (id: NodeId | null) => void;
    readonly setSelectedPointIndex: (index: number | null) => void;
    readonly setHoverState: (next: HoleHoverState | null) => void;
    readonly setHoleModReady: (ready: boolean) => void;
  },
  commitDraftState: (next: HoleDraft | null) => void,
) {
  return useCallback(
    (feature?: HoleFeature) => {
      deps.adapters.scheduleRefSnapPreload();
      deps.adapters.clearUniversalSnap();
      setters.setHoverState(null);
      setters.setSelectedPointIndex(null);
      refs.editingIdRef.current = feature?.id ?? null;
      setters.setEditingFeatureId(feature?.id ?? null);
      deps.host.kernel.startKernel();
      void deps.featureBridge.load().then(
        () => {
          setters.setHoleModReady(true);
        },
        () => undefined,
      );
      deps.host.document.toolManager.deactivate({ force: 'discard' });
      if (deps.host.document.getDocument().activeSketchId !== null) {
        deps.host.document.store.applyTransient(setActiveSketchCommand(null));
      }
      deps.host.viewport.setAppMode('model');
      commitDraftState(
        feature ? deps.adapters.draftFromExisting(feature) : deps.adapters.createInitialDraft(),
      );
    },
    [commitDraftState, deps.adapters, deps.featureBridge, deps.host, refs, setters],
  );
}

function useHoleApplyCallback(
  deps: HoleFeatureSessionDeps,
  draftRef: { current: HoleDraft | null },
  editingIdRef: { current: NodeId | null },
  cancelDraft: () => void,
) {
  return useCallback(() => {
    const current = draftRef.current;
    const err = holeValidationError(current);
    if (!current || err !== undefined) {
      deps.host.toast.show(err ?? 'Hole could not be applied', 'warn');
      return;
    }
    const storedHole = () => deps.features.find((f) => f.id === editingIdRef.current);
    const loaded = deps.featureBridge.getLoaded();
    if (loaded) {
      deps.adapters.commitWithModule(
        loaded,
        current,
        editingIdRef.current,
        cancelDraft,
        storedHole(),
      );
      return;
    }
    void deps.featureBridge.load().then(
      (mod) => {
        deps.adapters.commitWithModule(
          mod,
          current,
          editingIdRef.current,
          cancelDraft,
          storedHole(),
        );
      },
      () => {
        deps.host.toast.show('Hole module failed to load', 'warn');
      },
    );
  }, [cancelDraft, deps, draftRef, editingIdRef]);
}

function useHoleCanvasCallbacks(args: {
  readonly deps: HoleFeatureSessionDeps;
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
      deps.adapters.handleCanvasClick(
        draftRef,
        pointPx,
        selectedPointRef.current,
        setSelectedPointIndex,
        commitDraftState,
      );
    },
    [commitDraftState, deps.adapters, draftRef, selectedPointRef, setSelectedPointIndex],
  );
  const onCanvasHover = useCallback(
    (pointPx: { readonly x: number; readonly y: number }) => {
      deps.adapters.handleCanvasHover(draftRef, pointPx, setHoverState);
    },
    [deps.adapters, draftRef, setHoverState],
  );
  const onCanvasHoverEnd = useCallback(() => {
    deps.adapters.clearUniversalSnap();
    setHoverState(null);
  }, [deps.adapters, setHoverState]);
  const onDragPoint = useCallback(
    (index: number, pointPx: { readonly x: number; readonly y: number }, bypassSnap: boolean) => {
      const current = draftRef.current;
      if (!current?.facePlane) return;
      const nextPt = deps.adapters.projectPointerOntoPlane(current.facePlane, pointPx, bypassSnap);
      if (!nextPt) return;
      setSelectedPointIndex(index);
      commitDraftState(deps.adapters.dragPointInDraft(current, index, nextPt));
    },
    [commitDraftState, deps.adapters, draftRef, setSelectedPointIndex],
  );
  return { onCanvasClick, onCanvasHover, onCanvasHoverEnd, onDragPoint };
}

function useHoleGhostMeshes(
  deps: HoleFeatureSessionDeps,
  draft: HoleDraft | null,
  editingFeatureId: NodeId | null,
  holeModReady: boolean,
  hoverState: HoleHoverState | null,
) {
  return useMemo(() => {
    if (!draft || editingFeatureId !== null || !holeModReady) return undefined;
    const mod = deps.featureBridge.getLoaded();
    if (!mod) return undefined;
    const raw = mod.buildHoleGhostMeshes(
      draft,
      deps.adapters.findSolidBboxForBody(draft.targetBodyId),
      hoverState,
    );
    return raw.length > 0 ? raw.map((mesh) => ({ mesh })) : undefined;
  }, [deps.adapters, deps.featureBridge, draft, editingFeatureId, holeModReady, hoverState]);
}

/** Feature-owned Hole session consuming `FeatureHostContext`. */
export function useHoleFeatureSession(deps: HoleFeatureSessionDeps): HoleSession {
  const [draft, setDraft] = useState<HoleDraft | null>(null);
  const draftRef = useRef<HoleDraft | null>(null);
  const [editingFeatureId, setEditingFeatureId] = useState<NodeId | null>(null);
  const editingIdRef = useRef<NodeId | null>(null);
  const [selectedPointIndex, setSelectedPointIndex] = useState<number | null>(null);
  const selectedPointRef = useRef<number | null>(null);
  selectedPointRef.current = selectedPointIndex;
  const [hoverState, setHoverState] = useState<HoleHoverState | null>(null);
  const [holeModReady, setHoleModReady] = useState(() => deps.featureBridge.getLoaded() !== null);

  const { commitDraftState, cancelDraft } = useHoleLifecycle(
    deps,
    { draftRef, editingIdRef },
    { setDraft, setEditingFeatureId, setSelectedPointIndex, setHoverState },
  );
  const openHole = useHoleOpenAction(
    deps,
    { editingIdRef },
    { setEditingFeatureId, setSelectedPointIndex, setHoverState, setHoleModReady },
    commitDraftState,
  );
  const mutators = useHoleDraftMutators(
    draftRef,
    setSelectedPointIndex,
    commitDraftState,
    deps.adapters.recomputeReferenceOffset,
  );
  const refActions = deps.adapters.useReferenceActions(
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
  const ghostMeshes = useHoleGhostMeshes(deps, draft, editingFeatureId, holeModReady, hoverState);

  const disabledReason = holeValidationError(draft);
  const { contextLabel, featureLabel } = buildHoleMeta(
    deps.doc,
    deps.features,
    draft,
    editingFeatureId,
    deps.adapters.findFeatureName,
  );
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
