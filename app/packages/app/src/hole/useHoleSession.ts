import { useCallback, useRef, useState } from 'react';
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
import {
  applyHoleSpacingPattern,
  computeSensibleHoleOffsetMm,
  type HoleDraft,
} from '../../../features/hole/src/index';
import type { BodyMeshView, RebuildController } from '../model/rebuildController';
import type { AppRuntime } from '../runtime';
import type { HoleHoverState } from './HoleCanvasOverlay';
import { getLoadedHoleFeature, loadHoleFeature } from './holeFeatureLoader';
import { recomputeHolePointForReferenceOffset } from './holeFaceReferencePick';
import { resolveOutlinerHoleReference } from './holeReferencePick';
import {
  buildHoleMeta,
  buildHolePreviewFeatureList,
  commitHoleWithModule,
  createInitialHoleDraft,
  draftFromExistingHole,
  handleHoleCanvasClick,
  handleHoleCanvasHover,
  holeToolPreviewTone,
  holeValidationError,
} from './holeSessionHelpers';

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
  readonly updateReferenceOffset: (offsetMm: number, offsetYMm?: number) => void;
  readonly updateHoleCount: (count: number) => void;
  readonly updateHoleSpacing: (spacingMm: number) => void;
  readonly pickOutlinerReference: (nodeId: NodeId) => boolean;
  readonly onCanvasClick: (pointPx: { readonly x: number; readonly y: number }) => void;
  readonly onCanvasHover: (pointPx: { readonly x: number; readonly y: number }) => void;
  readonly onCanvasHoverEnd: () => void;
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
  },
) {
  const { draftRef, editingIdRef } = refs;
  const { setDraft, setEditingFeatureId, setSelectedPointIndex, setHoverState } = setters;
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
      deps.startKernel();
      void loadHoleFeature().catch(() => undefined);
      deps.runtime.toolManager.deactivate({ force: 'discard' });
      if (deps.runtime.store.getDocument().activeSketchId !== null) {
        deps.runtime.store.dispatch(setActiveSketchCommand(null));
      }
      deps.setAppMode('model');
      setHoverState(null);
      setSelectedPointIndex(null);
      editingIdRef.current = feature?.id ?? null;
      setEditingFeatureId(feature?.id ?? null);
      commitDraftState(
        feature
          ? draftFromExistingHole(deps.doc, deps.lastRebuild, feature)
          : createInitialHoleDraft({
              ...deps,
              pickedSketchIds: deps.runtime.pickState.getSnapshot().pickedSketchIds,
            }),
      );
    },
    [
      commitDraftState,
      deps,
      editingIdRef,
      setEditingFeatureId,
      setHoverState,
      setSelectedPointIndex,
    ],
  );
  const cancelDraft = useCallback(() => {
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

function useHolePatternActions(
  draftRef: { current: HoleDraft | null },
  commitDraftState: (next: HoleDraft | null) => void,
) {
  const updateHoleCount = useCallback(
    (count: number) => {
      const current = draftRef.current;
      if (!current) return;
      const nextCount = Math.max(1, Math.min(20, Math.round(count)));
      const anchor = current.pointsMm[0] ?? (current.facePlane ? { x: 0, y: 0 } : null);
      const nextPoints =
        anchor !== null && (current.pointsMm.length > 0 || current.facePlane !== null)
          ? applyHoleSpacingPattern(
              anchor,
              nextCount,
              current.holeSpacingMm ?? 15,
              current.spacingDirection2d ?? { x: 1, y: 0 },
            )
          : current.pointsMm;
      commitDraftState({ ...current, holeCount: nextCount, pointsMm: nextPoints });
    },
    [commitDraftState, draftRef],
  );
  const updateHoleSpacing = useCallback(
    (spacingMm: number) => {
      const current = draftRef.current;
      if (!current) return;
      const anchor = current.pointsMm[0] ?? (current.facePlane ? { x: 0, y: 0 } : null);
      const count = current.holeCount ?? Math.max(1, current.pointsMm.length);
      const nextPoints =
        anchor !== null && count >= 2 && spacingMm > 0
          ? applyHoleSpacingPattern(
              anchor,
              count,
              spacingMm,
              current.spacingDirection2d ?? { x: 1, y: 0 },
            )
          : current.pointsMm;
      commitDraftState({ ...current, holeSpacingMm: spacingMm, pointsMm: nextPoints });
    },
    [commitDraftState, draftRef],
  );
  return { updateHoleCount, updateHoleSpacing };
}

function useHoleReferenceActions(
  deps: HoleSessionDeps,
  draftRef: { current: HoleDraft | null },
  selectedPointRef: { current: number | null },
  setSelectedPointIndex: (index: number | null) => void,
  commitDraftState: (next: HoleDraft | null) => void,
) {
  const patternActions = useHolePatternActions(draftRef, commitDraftState);
  const toggleReferencePicking = useCallback(() => {
    const current = draftRef.current;
    if (!current) return;
    commitDraftState({ ...current, referencePicking: !current.referencePicking });
  }, [commitDraftState, draftRef]);
  const exitReferencePicking = useCallback(() => {
    const current = draftRef.current;
    if (!current || !current.referencePicking) return;
    commitDraftState({ ...current, referencePicking: false });
  }, [commitDraftState, draftRef]);
  const clearReference = useCallback(() => {
    const current = draftRef.current;
    if (!current) return;
    commitDraftState({ ...current, reference: null, referencePicking: false });
  }, [commitDraftState, draftRef]);
  const updateReferenceOffset = useCallback(
    (offsetMm: number, offsetYMm?: number) => {
      const current = draftRef.current;
      if (!current) return;
      commitDraftState(
        recomputeHolePointForReferenceOffset(
          current,
          selectedPointRef.current,
          offsetMm,
          offsetYMm,
        ),
      );
    },
    [commitDraftState, draftRef, selectedPointRef],
  );
  const pickOutlinerReference = useCallback(
    (nodeId: NodeId): boolean => {
      const current = draftRef.current;
      if (!current || !current.referencePicking) return false;
      const resolved = resolveOutlinerHoleReference(
        deps.doc,
        deps.lastRebuild,
        deps.meshes,
        nodeId,
        current,
        selectedPointRef.current,
      );
      if (!resolved) return false;
      setSelectedPointIndex(resolved.nextSelectedPointIndex);
      commitDraftState(resolved.nextDraft);
      return true;
    },
    [
      commitDraftState,
      deps.doc,
      deps.lastRebuild,
      deps.meshes,
      draftRef,
      selectedPointRef,
      setSelectedPointIndex,
    ],
  );
  return {
    ...patternActions,
    toggleReferencePicking,
    exitReferencePicking,
    clearReference,
    updateReferenceOffset,
    pickOutlinerReference,
  };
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

/** Manages the Hole tool draft, face point clicking, hover X / Y, live OCCT preview, and single-undo apply. */
export function useHoleSession(deps: HoleSessionDeps): HoleSession {
  const [draft, setDraft] = useState<HoleDraft | null>(null);
  const draftRef = useRef<HoleDraft | null>(null);
  const [editingFeatureId, setEditingFeatureId] = useState<NodeId | null>(null);
  const editingIdRef = useRef<NodeId | null>(null);
  const [selectedPointIndex, setSelectedPointIndex] = useState<number | null>(null);
  const selectedPointRef = useRef<number | null>(null);
  selectedPointRef.current = selectedPointIndex;
  const [hoverState, setHoverState] = useState<HoleHoverState | null>(null);

  const { commitDraftState, openHole, cancelDraft } = useHoleLifecycle(
    deps,
    { draftRef, editingIdRef },
    { setDraft, setEditingFeatureId, setSelectedPointIndex, setHoverState },
  );
  const mutators = useHoleDraftMutators(draftRef, setSelectedPointIndex, commitDraftState);
  const refActions = useHoleReferenceActions(
    deps,
    draftRef,
    selectedPointRef,
    setSelectedPointIndex,
    commitDraftState,
  );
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
    [commitDraftState, deps],
  );
  const onCanvasHover = useCallback(
    (pointPx: { readonly x: number; readonly y: number }) => {
      handleHoleCanvasHover(deps, draftRef, pointPx, setHoverState);
    },
    [deps],
  );
  const onCanvasHoverEnd = useCallback(() => {
    setHoverState(null);
  }, []);
  const applyDraft = useHoleApplyCallback(deps, draftRef, editingIdRef, cancelDraft);

  const disabledReason = holeValidationError(draft);
  const { contextLabel, featureLabel } = buildHoleMeta(deps, draft, editingFeatureId);
  return {
    open: draft !== null,
    draft,
    editingFeatureId,
    toolPreviewTone: holeToolPreviewTone(draft),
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
    onCanvasClick,
    onCanvasHover,
    onCanvasHoverEnd,
    applyDraft,
    cancelDraft,
  };
}
