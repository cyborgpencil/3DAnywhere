import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactElement,
} from 'react';
import type {
  CameraState,
  MoveFeature,
  NodeId,
  ProjectDocument,
  ToolEvent,
  Vec2Mm,
} from '@3da/core';
import type { MoveGizmoRenderState, WorldSolidMesh } from '@3da/render';
import { computeSketchMovePivot, resolveMoveSolidRefs } from '../model/moveGizmoPivot';
import { getActivePlaneFrame } from '../sketchProjection';
import type { PlaneFrame } from '../../../features/view-cube/src/index';
import {
  describeMoveSelection,
  isEmptyMoveSelection,
  type MovePreview,
  type MoveSelection,
} from '../../../features/move/src/index';
import type { AppRuntime } from '../runtime';
import type { CustomNumberPadBridge, useNumberPadControls } from '../useSketchNumberPad';
import {
  draftFromMoveFeature,
  evaluateMoveSessionPreview,
  executeMoveCardApply,
  moveCardHint,
  selectionFromMoveFeature,
  usePublishMoveCardSolidPreview,
  type MoveSessionLifecycleState,
} from './moveEditHelpers';
import { getLoadedMoveFeature, loadMoveFeature, type MoveFeatureModule } from './moveFeatureLoader';
import {
  readMoveSelection,
  seedSketchMoveEntityIds,
  type MoveSelectionSources,
} from './moveSelection';
import { renderMovePanel } from './renderMovePanel';
import { ZERO_DRAFT, useMoveDraft, type MoveDraft } from './useMoveDraft';
import { useMoveEntityPicks } from './useMoveEntityPicks';

export type SketchMoveGizmoState = {
  readonly open: boolean;
  readonly planePivotMm: Vec2Mm;
  readonly planeFrame: PlaneFrame;
  readonly camera: CameraState;
  readonly renderState: MoveGizmoRenderState;
};

export type MoveSession = {
  readonly open: boolean;
  readonly editingFeatureId: NodeId | null;
  readonly canApply: boolean;
  readonly draft: MoveDraft | null;
  readonly preview: MovePreview | null;
  readonly previewBlockerIds: readonly NodeId[];
  readonly sketchGizmo: SketchMoveGizmoState | null;
  readonly partSolidHandles: readonly string[];
  readonly start: () => void;
  readonly openEdit: (feature: MoveFeature) => void;
  readonly updateDraft: (patch: Partial<MoveDraft>) => void;
  /** Closes the card; true when it was open (so Esc knows it was handled). */
  readonly cancel: () => boolean;
  readonly apply: () => void;
  readonly hint: string | null;
  /** What the current selection would move ("Extrude 1", "Sketch 2"); '' when nothing. */
  readonly selectionName: string;
  /** Entity ids picked inside the sketch while the card is open (for the canvas highlight). */
  readonly pickedIds: readonly NodeId[];
  readonly bridge: CustomNumberPadBridge;
  /** Sketch picks while the card is open: tap an entity, Shift+tap adds or removes. */
  readonly onTap: (event: ToolEvent) => boolean;
  readonly renderPanel: (
    pad: ReturnType<typeof useNumberPadControls>,
    showKeypadButton: boolean | undefined,
  ) => ReactElement | null;
};

export type UseMoveSessionDeps = {
  readonly runtime: AppRuntime;
  readonly solids: readonly WorldSolidMesh[];
  readonly selectedSolids: MoveSelectionSources['selectedSolids'];
  readonly outlinerNodeId: NodeId | null;
  readonly timelineFeatureId: NodeId | null;
  readonly showToast: (text: string, tone?: 'success' | 'warn') => void;
};

function useMoveOpenEdit(deps: UseMoveSessionDeps, state: MoveSessionLifecycleState) {
  const { runtime, showToast } = deps;
  const {
    editingFeatureRef,
    openRef,
    setBlocked,
    setDraft,
    setEditingFeature,
    setEntityIds,
    setOpen,
    setPlaneUnlocked,
  } = state;
  return useCallback(
    (feature: MoveFeature) => {
      if (runtime.toolManager.deactivate().status === 'needs-apply-or-discard') {
        showToast('Finish or cancel the tool first', 'warn');
        return;
      }
      void loadMoveFeature().catch(() => undefined);
      editingFeatureRef.current = feature;
      setEditingFeature(feature);
      setEntityIds(feature.targetKind === 'entity' ? [...feature.targetIds] : []);
      setDraft(draftFromMoveFeature(feature));
      setPlaneUnlocked(feature.targetKind === 'sketch');
      setBlocked(null);
      openRef.current = true;
      setOpen(true);
    },
    [
      editingFeatureRef,
      openRef,
      runtime,
      setBlocked,
      setDraft,
      setEditingFeature,
      setEntityIds,
      setOpen,
      setPlaneUnlocked,
      showToast,
    ],
  );
}

function useMoveClose(state: MoveSessionLifecycleState) {
  return useCallback(() => {
    state.openRef.current = false;
    state.applyingRef.current = false;
    state.editingFeatureRef.current = null;
    state.setEditingFeature(null);
    state.setOpen(false);
    state.setBlocked(null);
    state.setEntityIds([]);
    state.setDraft(ZERO_DRAFT);
    state.setPlaneUnlocked(false);
  }, [state]);
}

/** Start, edit, apply and cancel for the Move card (all read latest selection and draft by ref). */
function useMoveLifecycle(deps: UseMoveSessionDeps, state: MoveSessionLifecycleState) {
  const { runtime, showToast } = deps;
  const close = useMoveClose(state);
  const start = useCallback(() => {
    if (state.openRef.current) return;
    if (runtime.toolManager.deactivate().status === 'needs-apply-or-discard') {
      showToast('Finish or cancel the tool first', 'warn');
      return;
    }
    const doc = runtime.store.getDocument();
    const seed = seedSketchMoveEntityIds({
      doc,
      selectedEntityIds: runtime.sketchSelection.getSnapshot().entityIds,
      selectedPointId: runtime.idleNodeController.getSnapshot().selectedPointId,
    });
    const first = readMoveSelection({ ...deps, doc, entityIds: seed });
    if (isEmptyMoveSelection(first)) {
      showToast('Select something to move', 'warn');
      return;
    }
    void loadMoveFeature().catch(() => undefined);
    state.editingFeatureRef.current = null;
    state.setEditingFeature(null);
    state.setEntityIds(seed);
    state.setDraft(ZERO_DRAFT);
    state.setPlaneUnlocked(false);
    state.setBlocked(null);
    state.openRef.current = true;
    state.setOpen(true);
  }, [deps, runtime, showToast, state]);

  const openEdit = useMoveOpenEdit(deps, state);
  const apply = useCallback(() => {
    executeMoveCardApply(runtime, showToast, state, close);
  }, [close, runtime, showToast, state]);
  const cancel = useCallback((): boolean => {
    if (!state.openRef.current) return false;
    close();
    return true;
  }, [close, state.openRef]);
  return { start, openEdit, apply, cancel };
}

function useLoadedMoveModule(open: boolean): MoveFeatureModule | null {
  const [loadedMod, setLoadedMod] = useState<MoveFeatureModule | null>(() =>
    getLoadedMoveFeature(),
  );
  useEffect(() => {
    if (!open || loadedMod !== null) return;
    void loadMoveFeature().then(
      (mod) => {
        setLoadedMod(mod);
      },
      () => undefined,
    );
  }, [loadedMod, open]);
  return loadedMod ?? getLoadedMoveFeature();
}

function buildMovePanelRenderer(data: Parameters<typeof renderMovePanel>[0]) {
  return (apply: () => void, cancel: () => boolean): MoveSession['renderPanel'] =>
    (pad, showKeypadButton) =>
      renderMovePanel(data, pad, showKeypadButton, { apply, cancel: () => void cancel() });
}

function useMoveCardDerived(
  deps: UseMoveSessionDeps,
  opts: {
    readonly open: boolean;
    readonly inSketch: boolean;
    readonly planeUnlocked: boolean;
    readonly onTogglePlaneUnlock: () => void;
    readonly doc: ProjectDocument;
    readonly draft: MoveDraft;
    readonly selection: MoveSelection;
    readonly editingFeature: MoveFeature | null;
    readonly blocked: string | null;
    readonly modForPreview: MoveFeatureModule | null;
  },
) {
  const { open, inSketch, planeUnlocked, onTogglePlaneUnlock, doc, draft, selection } = opts;
  const { editingFeature, blocked, modForPreview } = opts;
  const { runtime } = deps;
  const isWholeSketch = selection.sketches.length > 0 && selection.entities === null;
  const unlockPlane = isWholeSketch && planeUnlocked;
  const zEnabled = editingFeature
    ? editingFeature.targetKind !== 'entity'
    : !inSketch || unlockPlane;
  const rotationEnabled = isWholeSketch || selection.solids.length > 0;
  const cardPreview = useMemo(
    () =>
      evaluateMoveSessionPreview({
        open,
        zLocked: !zEnabled,
        draft,
        editingFeature,
        selection,
        runtime,
        mod: modForPreview,
        unlockPlane,
        rotationEnabled,
      }),
    [
      draft,
      editingFeature,
      modForPreview,
      open,
      rotationEnabled,
      runtime,
      selection,
      unlockPlane,
      zEnabled,
    ],
  );
  usePublishMoveCardSolidPreview(runtime, open, deps.solids, cardPreview.preview?.solid ?? null);
  const canApply = open && cardPreview.canApply && blocked === null;
  const hint = open
    ? (blocked ??
      cardPreview.blockedHint ??
      (isEmptyMoveSelection(selection)
        ? 'Move · select something to move'
        : moveCardHint(doc, selection, inSketch, unlockPlane, editingFeature)))
    : null;
  const selectionName = isEmptyMoveSelection(selection)
    ? ''
    : describeMoveSelection(doc, selection);
  const renderPanel = open
    ? buildMovePanelRenderer({
        draft,
        zEnabled,
        rotationEnabled,
        planeUnlock:
          isWholeSketch && editingFeature === null
            ? { unlocked: planeUnlocked, onToggle: onTogglePlaneUnlock }
            : undefined,
        targetName: selectionName,
        editingName: editingFeature?.name,
        canApply,
        units: doc.units,
      })
    : (): MoveSession['renderPanel'] => () => null;
  return { cardPreview, canApply, hint, selectionName, renderPanel };
}

function useMoveSelectionBridge(
  deps: UseMoveSessionDeps,
  doc: ProjectDocument,
  inSketch: boolean,
  planeUnlocked: boolean,
  editingFeature: MoveFeature | null,
  isOpen: () => boolean,
) {
  const zLockedRef = useRef(inSketch);
  const rotEnabledRef = useRef(false);
  const isZLocked = useCallback(() => zLockedRef.current, []);
  const isRotEnabled = useCallback(() => rotEnabledRef.current, []);
  const draftState = useMoveDraft(deps.runtime, isOpen, isZLocked, isRotEnabled);
  const picks = useMoveEntityPicks(deps.runtime, isOpen);
  const selection = useMemo<MoveSelection>(
    () =>
      editingFeature
        ? selectionFromMoveFeature(editingFeature)
        : readMoveSelection({ ...deps, doc, entityIds: picks.entityIds }),
    [deps, doc, editingFeature, picks.entityIds],
  );
  const isWholeSketch = selection.sketches.length > 0 && selection.entities === null;
  zLockedRef.current = editingFeature
    ? editingFeature.targetKind === 'entity'
    : inSketch && !(isWholeSketch && planeUnlocked);
  rotEnabledRef.current = isWholeSketch || selection.solids.length > 0;
  const selectionRef = useRef(selection);
  selectionRef.current = selection;
  return { ...draftState, picks, selection, selectionRef };
}

function useSketchMoveDerived(
  deps: UseMoveSessionDeps,
  opts: {
    readonly open: boolean;
    readonly inSketch: boolean;
    readonly planeUnlocked: boolean;
    readonly doc: ProjectDocument;
    readonly draft: MoveDraft;
    readonly entityIds: readonly string[] | null;
  },
) {
  const { open, inSketch, planeUnlocked, doc, draft, entityIds } = opts;
  const partSolidHandles = useMemo(
    () =>
      !inSketch
        ? resolveMoveSolidRefs(
            doc,
            deps.solids,
            deps.selectedSolids.map((item) => ({ kind: 'body' as const, handleId: item.handleId })),
            deps.outlinerNodeId,
            deps.timelineFeatureId,
          ).map((r) => r.handleId)
        : NO_IDS,
    [deps.outlinerNodeId, deps.selectedSolids, deps.solids, deps.timelineFeatureId, doc, inSketch],
  );
  const sketchGizmo = useMemo<SketchMoveGizmoState | null>(() => {
    if (!open || !inSketch) return null;
    const pivot = computeSketchMovePivot(doc, entityIds);
    if (!pivot) return null;
    return {
      open: true,
      planePivotMm: pivot.planePivotMm,
      planeFrame: getActivePlaneFrame(doc),
      camera: deps.runtime.store.getCamera(),
      renderState: {
        pivotMm: pivot.worldPivotMm,
        deltaMm: { x: draft.x, y: draft.y, z: draft.z },
        rotationDeg: { x: draft.rx ?? 0, y: draft.ry ?? 0, z: draft.rz ?? 0 },
        zLocked: !planeUnlocked,
        movingHandleIds: [],
        hoveredHandle: null,
        activeHandle: null,
        snapStepMm: null,
      },
    };
  }, [deps.runtime.store, doc, draft, entityIds, inSketch, open, planeUnlocked]);
  return { partSolidHandles, sketchGizmo };
}

/**
 * The one Move tool for every object type. `G` and the right-rail Move start it for the current
 * selection; the card takes X / Y / Z and optional rotation + whole-sketch `Unlock plane (Z)`.
 */
const NO_IDS: readonly NodeId[] = [];

function useMoveSessionState(runtime: AppRuntime) {
  const doc = useSyncExternalStore(runtime.store.subscribe, runtime.store.getDocument);
  const [open, setOpen] = useState(false);
  const [editingFeature, setEditingFeature] = useState<MoveFeature | null>(null);
  const [planeUnlocked, setPlaneUnlocked] = useState(false);
  const [blocked, setBlocked] = useState<string | null>(null);
  const openRef = useRef(false);
  const applyingRef = useRef(false);
  const editingFeatureRef = useRef<MoveFeature | null>(null);
  const planeUnlockedRef = useRef(false);
  planeUnlockedRef.current = planeUnlocked;
  const togglePlaneUnlock = useCallback(() => {
    setPlaneUnlocked((v) => !v);
  }, []);
  return {
    doc,
    open,
    setOpen,
    editingFeature,
    setEditingFeature,
    planeUnlocked,
    setPlaneUnlocked,
    togglePlaneUnlock,
    blocked,
    setBlocked,
    openRef,
    applyingRef,
    editingFeatureRef,
    planeUnlockedRef,
  };
}

/**
 * The one Move tool for every object type. `G` and the right-rail Move start it for the current
 * selection; the card takes X / Y / Z and optional rotation + whole-sketch `Unlock plane (Z)`.
 */
export function useMoveSession(deps: UseMoveSessionDeps): MoveSession {
  const { runtime } = deps;
  const st = useMoveSessionState(runtime);
  const inSketch = st.doc.activeSketchId !== null;
  const modForPreview = useLoadedMoveModule(st.open);
  const isOpen = useCallback(() => st.openRef.current, [st.openRef]);
  const { draft, draftRef, setDraft, bridge, picks, selection, selectionRef } =
    useMoveSelectionBridge(deps, st.doc, inSketch, st.planeUnlocked, st.editingFeature, isOpen);
  const { start, openEdit, apply, cancel } = useMoveLifecycle(deps, {
    ...st,
    setEntityIds: picks.setEntityIds,
    setDraft,
    draftRef,
    selectionRef,
  });
  const derived = useMoveCardDerived(deps, {
    open: st.open,
    inSketch,
    planeUnlocked: st.planeUnlocked,
    onTogglePlaneUnlock: st.togglePlaneUnlock,
    doc: st.doc,
    draft,
    selection,
    editingFeature: st.editingFeature,
    blocked: st.blocked,
    modForPreview,
  });
  const pickedIds = st.open && inSketch ? picks.entityIds : NO_IDS;
  const { partSolidHandles, sketchGizmo } = useSketchMoveDerived(deps, {
    open: st.open,
    inSketch,
    planeUnlocked: st.planeUnlocked,
    doc: st.doc,
    draft,
    entityIds: selection.entities?.entityIds ?? null,
  });
  const updateDraft = useCallback(
    (patch: Partial<MoveDraft>) => {
      if (!st.openRef.current) return;
      st.setBlocked(null);
      setDraft({ ...draftRef.current, ...patch });
    },
    [draftRef, setDraft, st],
  );
  return {
    open: st.open,
    editingFeatureId: st.editingFeature?.id ?? null,
    canApply: derived.canApply,
    draft: st.open ? draft : null,
    preview: st.open ? derived.cardPreview.preview : null,
    previewBlockerIds: st.open ? derived.cardPreview.blockerIds : NO_IDS,
    sketchGizmo,
    partSolidHandles,
    start,
    openEdit,
    updateDraft,
    cancel,
    apply,
    hint: derived.hint,
    selectionName: derived.selectionName,
    pickedIds,
    bridge,
    onTap: picks.onTap,
    renderPanel: derived.renderPanel(apply, cancel),
  };
}
