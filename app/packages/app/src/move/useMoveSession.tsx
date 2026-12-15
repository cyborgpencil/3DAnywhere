import { useCallback, useMemo, useRef, type ReactElement } from 'react';
import {
  type CameraState,
  type ImperativeCameraHost,
  type MoveFeature,
  type NodeId,
  type ProjectDocument,
  type ToolEvent,
  type Vec2Mm,
} from '@3da/core';
import { useLegacyOrImperativeCamera } from '../camera/useCameraSelectors';
import type { MoveGizmoRenderState, WorldSolidMesh } from '@3da/render';
import {
  useMoveSessionCore,
  useMoveSessionLifecycle,
  type MoveSessionBridge,
} from '../../../features/move/src/useMoveSession';
import { useAppFeatureHost, useRegisterFeatureSession } from '../featureHost/useAppFeatureHost';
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
  executeMoveCardApply,
  resolveMoveStatusHint,
  selectionFromMoveFeature,
  useMoveBlockedUnlock,
  useMoveCardPreview,
  usePublishMoveCardSolidPreview,
  type MoveCardDerivedOpts,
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
  readonly imperativeCamera?: ImperativeCameraHost | undefined;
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

function buildMovePanelRenderer(data: Parameters<typeof renderMovePanel>[0]) {
  return (apply: () => void, cancel: () => boolean): MoveSession['renderPanel'] =>
    (pad, showKeypadButton) =>
      renderMovePanel(data, pad, showKeypadButton, { apply, cancel: () => void cancel() });
}

function useMoveCardDerived(deps: UseMoveSessionDeps, opts: MoveCardDerivedOpts) {
  const { open, inSketch, planeUnlocked, onTogglePlaneUnlock, doc, draft, selection } = opts;
  const { editingFeature, blocked, onClearBlocked, modForPreview } = opts;
  const { runtime, showToast } = deps;
  const isWholeSketch = selection.sketches.length > 0 && selection.entities === null;
  const unlockPlane = isWholeSketch && planeUnlocked;
  const zEnabled = editingFeature
    ? editingFeature.targetKind !== 'entity'
    : !inSketch || unlockPlane;
  const rotationEnabled = isWholeSketch || selection.solids.length > 0;
  const cardPreview = useMoveCardPreview({
    open,
    zEnabled,
    rotationEnabled,
    unlockPlane,
    draft,
    editingFeature,
    selection,
    runtime,
    mod: modForPreview,
  });
  usePublishMoveCardSolidPreview(runtime, open, deps.solids, cardPreview.preview?.solid ?? null);
  const canApply = open && cardPreview.canApply && blocked === null;
  const { blockedReason, onUnlockBlockers } = useMoveBlockedUnlock({
    open,
    doc,
    cardPreview,
    selection,
    editingFeature,
    blocked,
    mod: modForPreview,
    runtime,
    onClearBlocked,
    showToast,
  });
  const hint = resolveMoveStatusHint({
    open,
    blocked,
    cardPreview,
    selection,
    doc,
    inSketch,
    unlockPlane,
    editingFeature,
  });
  const selectionName = isEmptyMoveSelection(selection)
    ? ''
    : describeMoveSelection(doc, selection);
  const planeUnlock =
    isWholeSketch && editingFeature === null
      ? { unlocked: planeUnlocked, onToggle: onTogglePlaneUnlock }
      : undefined;
  const renderPanel = open
    ? buildMovePanelRenderer({
        draft,
        zEnabled,
        rotationEnabled,
        planeUnlock,
        targetName: selectionName,
        editingName: editingFeature?.name,
        canApply,
        blockedReason,
        onUnlockBlockers,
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
  const camera = useLegacyOrImperativeCamera(deps.runtime);
  const sketchGizmo = useMemo<SketchMoveGizmoState | null>(() => {
    if (!open || !inSketch) return null;
    const pivot = computeSketchMovePivot(doc, entityIds);
    if (!pivot) return null;
    return {
      open: true,
      planePivotMm: pivot.planePivotMm,
      planeFrame: getActivePlaneFrame(doc),
      camera,
      imperativeCamera: deps.runtime.imperativeCamera,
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
  }, [camera, deps.runtime.imperativeCamera, doc, draft, entityIds, inSketch, open, planeUnlocked]);
  return { partSolidHandles, sketchGizmo };
}

/**
 * The one Move tool for every object type. `G` and the right-rail Move start it for the current
 * selection; the card takes X / Y / Z and optional rotation + whole-sketch `Unlock plane (Z)`.
 */
const NO_IDS: readonly NodeId[] = [];

function useMoveBridgeLifecycle(
  deps: UseMoveSessionDeps,
  host: ReturnType<typeof useAppFeatureHost>,
  st: ReturnType<typeof useMoveSessionCore<MoveFeatureModule>>,
  selBridge: ReturnType<typeof useMoveSelectionBridge>,
) {
  const { runtime, showToast } = deps;
  const lifecycleState = {
    ...st,
    setEntityIds: selBridge.picks.setEntityIds,
    setDraft: selBridge.setDraft,
    draftRef: selBridge.draftRef,
    selectionRef: selBridge.selectionRef,
  };
  const lifecycleRef = useRef(lifecycleState);
  lifecycleRef.current = lifecycleState;
  const bridge = useMemo<MoveSessionBridge<MoveFeatureModule, MoveDraft>>(
    () => ({
      zeroDraft: ZERO_DRAFT,
      getLoadedFeature: getLoadedMoveFeature,
      loadFeature: loadMoveFeature,
      seedSketchEntityIds: (doc) =>
        seedSketchMoveEntityIds({
          doc,
          selectedEntityIds: runtime.sketchSelection.getSnapshot().entityIds,
          selectedPointId: runtime.idleNodeController.getSnapshot().selectedPointId,
        }),
      readSelection: (doc, entityIds) => readMoveSelection({ ...deps, doc, entityIds }),
      draftFromFeature: draftFromMoveFeature,
      executeApply: (close) => {
        executeMoveCardApply(runtime, showToast, lifecycleRef.current, close);
      },
    }),
    [deps, runtime, showToast],
  );
  useRegisterFeatureSession(runtime.featureHostRegistry, {
    id: 'move-session',
    featureId: 'move',
    modeId: 'part',
    lazy: true,
    isActive: () => st.open,
  });
  return useMoveSessionLifecycle({ host, state: lifecycleState, bridge });
}

/**
 * The one Move tool for every object type. `G` and the right-rail Move start it for the current
 * selection; the card takes X / Y / Z and optional rotation + whole-sketch `Unlock plane (Z)`.
 */
export function useMoveSession(deps: UseMoveSessionDeps): MoveSession {
  const { runtime, showToast } = deps;
  const host = useAppFeatureHost({ runtime, showToast });
  const st = useMoveSessionCore({
    host,
    getLoadedFeature: getLoadedMoveFeature,
    loadFeature: loadMoveFeature,
  });
  const inSketch = st.doc.activeSketchId !== null;
  const isOpen = useCallback(() => st.openRef.current, [st.openRef]);
  const selBridge = useMoveSelectionBridge(
    deps,
    st.doc,
    inSketch,
    st.planeUnlocked,
    st.editingFeature,
    isOpen,
  );
  const { start, openEdit, apply, cancel } = useMoveBridgeLifecycle(deps, host, st, selBridge);
  const { draft, draftRef, setDraft, bridge: padBridge, picks, selection } = selBridge;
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
    onClearBlocked: st.clearBlocked,
    modForPreview: st.modForPreview,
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
    bridge: padBridge,
    onTap: picks.onTap,
    renderPanel: derived.renderPanel(apply, cancel),
  };
}
