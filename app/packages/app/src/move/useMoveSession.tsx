import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactElement,
} from 'react';
import {
  isZeroVec3Deg,
  type CameraState,
  type NodeId,
  type ProjectDocument,
  type ToolEvent,
  type Vec2Mm,
} from '@3da/core';
import type { MoveGizmoRenderState, WorldSolidMesh } from '@3da/render';
import { computeSketchMovePivot, resolveMoveSolidRefs } from '../model/moveGizmoPivot';
import {
  describeMoveSelection,
  isEmptyMoveSelection,
  type MoveFailure,
  type MovePreview,
  type MoveSelection,
} from '../../../features/move/src/index';
import type { AppRuntime } from '../runtime';
import type { CustomNumberPadBridge, useNumberPadControls } from '../useSketchNumberPad';
import { getLoadedMoveFeature, loadMoveFeature, type MoveFeatureModule } from './moveFeatureLoader';
import { blockedMoveFailureHint, computeMoveCardPreview } from './movePreviewState';
import { readMoveSelection, type MoveSelectionSources } from './moveSelection';
import { renderMovePanel } from './renderMovePanel';
import { draftRotationDeg, ZERO_DRAFT, useMoveDraft, type MoveDraft } from './useMoveDraft';
import { useMoveEntityPicks } from './useMoveEntityPicks';

export type SketchMoveGizmoState = {
  readonly open: boolean;
  readonly planePivotMm: Vec2Mm;
  readonly camera: CameraState;
  readonly renderState: MoveGizmoRenderState;
};

export type MoveSession = {
  readonly open: boolean;
  readonly canApply: boolean;
  readonly draft: MoveDraft | null;
  readonly preview: MovePreview | null;
  readonly previewBlockerIds: readonly NodeId[];
  readonly sketchGizmo: SketchMoveGizmoState | null;
  readonly partSolidHandles: readonly string[];
  readonly start: () => void;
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

const NO_IDS: readonly NodeId[] = [];

function blockedHint(runtime: AppRuntime, failure: MoveFailure): string {
  return blockedMoveFailureHint(runtime.store.getDocument(), failure);
}

function moveHint(
  doc: ProjectDocument,
  selection: MoveSelection,
  inSketch: boolean,
  planeUnlocked: boolean,
): string {
  if (isEmptyMoveSelection(selection)) return 'Move · select something to move';
  const name = describeMoveSelection(doc, selection);
  const wholeSketch = selection.sketches.length > 0 && selection.entities === null;
  if (wholeSketch && planeUnlocked) return `${name} · Move · unlocked 3D plane (X, Y, Z, R)`;
  return inSketch ? `${name} · Move · in the sketch plane` : `${name} · Move · X, Y, Z`;
}

type Lifecycle = {
  readonly openRef: { current: boolean };
  readonly applyingRef: { current: boolean };
  readonly setOpen: (open: boolean) => void;
  readonly setBlocked: (hint: string | null) => void;
  readonly setEntityIds: (ids: readonly NodeId[]) => void;
  readonly setDraft: (draft: MoveDraft) => void;
  readonly setPlaneUnlocked: (unlocked: boolean) => void;
  readonly planeUnlockedRef: { readonly current: boolean };
  readonly draftRef: { readonly current: MoveDraft };
  readonly selectionRef: { readonly current: MoveSelection };
};

function commitMoveWithModule(
  mod: MoveFeatureModule,
  runtime: AppRuntime,
  draft: MoveDraft,
  selection: MoveSelection,
  planeUnlocked: boolean,
  close: () => void,
  setBlocked: (hint: string | null) => void,
  showToast: (text: string, tone?: 'success' | 'warn') => void,
): void {
  const env = { store: runtime.store, solver: runtime.solver, nextId: runtime.nextId };
  const isWholeSketch = selection.sketches.length > 0 && selection.entities === null;
  const unlockPlane = isWholeSketch && planeUnlocked;
  const rotEnabled = isWholeSketch || selection.solids.length > 0;
  const rotationDeg = rotEnabled ? draftRotationDeg(draft) : undefined;
  const delta = mod.draftToWorldDelta(runtime, draft, unlockPlane);
  const result = mod.applyMoveDelta(selection, delta, env, {
    unlockPlane,
    ...(rotationDeg && !isZeroVec3Deg(rotationDeg) ? { rotationDeg } : {}),
  });
  if (result.ok) {
    showToast(`Moved · ${describeMoveSelection(runtime.store.getDocument(), selection)}`);
    close();
    return;
  }
  const detail = blockedHint(runtime, result);
  setBlocked(detail);
  showToast(detail, 'warn');
}

function executeMoveApply(deps: UseMoveSessionDeps, state: Lifecycle, close: () => void): void {
  const { runtime, showToast } = deps;
  const { openRef, applyingRef, setBlocked, draftRef, selectionRef, planeUnlockedRef } = state;
  if (!openRef.current) return;
  const loaded = getLoadedMoveFeature();
  if (loaded) {
    commitMoveWithModule(
      loaded,
      runtime,
      draftRef.current,
      selectionRef.current,
      planeUnlockedRef.current,
      close,
      setBlocked,
      showToast,
    );
    return;
  }
  if (applyingRef.current) return;
  applyingRef.current = true;
  void loadMoveFeature().then(
    (mod) => {
      applyingRef.current = false;
      if (!openRef.current) return;
      commitMoveWithModule(
        mod,
        runtime,
        draftRef.current,
        selectionRef.current,
        planeUnlockedRef.current,
        close,
        setBlocked,
        showToast,
      );
    },
    () => {
      applyingRef.current = false;
      showToast('Move tool could not be loaded', 'warn');
    },
  );
}

/** Start, apply and cancel for the Move card (all read the latest selection and draft by ref). */
function useMoveLifecycle(deps: UseMoveSessionDeps, state: Lifecycle) {
  const { runtime, showToast } = deps;
  const { openRef, applyingRef, setOpen, setBlocked, setEntityIds, setDraft, setPlaneUnlocked } =
    state;
  const close = useCallback(() => {
    openRef.current = false;
    applyingRef.current = false;
    setOpen(false);
    setBlocked(null);
    setEntityIds([]);
    setDraft(ZERO_DRAFT);
    setPlaneUnlocked(false);
  }, [applyingRef, openRef, setBlocked, setDraft, setEntityIds, setOpen, setPlaneUnlocked]);

  const start = useCallback(() => {
    if (openRef.current) return;
    if (runtime.toolManager.deactivate().status === 'needs-apply-or-discard') {
      showToast('Finish or cancel the tool first', 'warn');
      return;
    }
    const doc = runtime.store.getDocument();
    const picked = runtime.idleNodeController.getSnapshot().selectedPointId;
    const seed = doc.activeSketchId !== null && picked !== null ? [picked] : [];
    const first = readMoveSelection({ ...deps, doc, entityIds: seed });
    if (isEmptyMoveSelection(first)) {
      showToast('Select something to move', 'warn');
      return;
    }
    void loadMoveFeature().catch(() => undefined);
    setEntityIds(seed);
    setDraft(ZERO_DRAFT);
    setPlaneUnlocked(false);
    setBlocked(null);
    openRef.current = true;
    setOpen(true);
  }, [
    deps,
    openRef,
    runtime,
    setBlocked,
    setDraft,
    setEntityIds,
    setOpen,
    setPlaneUnlocked,
    showToast,
  ]);

  const apply = useCallback(() => {
    executeMoveApply(deps, state, close);
  }, [close, deps, state]);

  const cancel = useCallback((): boolean => {
    if (!openRef.current) return false;
    close();
    return true;
  }, [close, openRef]);
  return { start, apply, cancel };
}

function usePublishMoveCardSolidPreview(
  runtime: AppRuntime,
  open: boolean,
  solids: readonly WorldSolidMesh[],
  solidPreview: MovePreview['solid'],
): void {
  const publishedRef = useRef(false);
  const delta = solidPreview?.deltaMm ?? null;
  const movingSolids = useMemo(() => {
    if (
      !open ||
      !solidPreview ||
      Math.hypot(solidPreview.deltaMm.x, solidPreview.deltaMm.y, solidPreview.deltaMm.z) <= 1e-6
    ) {
      return [];
    }
    const wanted = new Set(solidPreview.featureIds);
    return solids.filter((s) => s.featureId !== null && wanted.has(s.featureId));
  }, [open, solidPreview, solids]);
  useEffect(() => {
    const store = runtime.model.externalToolPreview;
    if (delta && movingSolids.length > 0) {
      publishedRef.current = true;
      store.set({ editingFeatureId: null, tone: 'add', meshes: movingSolids, offsetMm: delta });
    } else if (publishedRef.current) {
      publishedRef.current = false;
      store.set(null);
    }
  }, [delta, movingSolids, runtime]);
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

function useMoveCardDerived(
  deps: UseMoveSessionDeps,
  open: boolean,
  inSketch: boolean,
  planeUnlocked: boolean,
  onTogglePlaneUnlock: () => void,
  doc: ProjectDocument,
  draft: MoveDraft,
  selection: MoveSelection,
  blocked: string | null,
  modForPreview: MoveFeatureModule | null,
) {
  const { runtime } = deps;
  const isWholeSketch = selection.sketches.length > 0 && selection.entities === null;
  const unlockPlane = isWholeSketch && planeUnlocked;
  const zEnabled = !inSketch || unlockPlane;
  const rotationEnabled = isWholeSketch || selection.solids.length > 0;
  const cardPreview = useMemo(
    () =>
      computeMoveCardPreview(
        open,
        !zEnabled,
        draft,
        selection,
        runtime.store,
        runtime.solver,
        runtime.nextId,
        modForPreview,
        { unlockPlane, rotationEnabled },
      ),
    [draft, modForPreview, open, rotationEnabled, runtime, selection, unlockPlane, zEnabled],
  );
  usePublishMoveCardSolidPreview(runtime, open, deps.solids, cardPreview.preview?.solid ?? null);
  const canApply = open && cardPreview.canApply && blocked === null;
  const hint = open
    ? (blocked ?? cardPreview.blockedHint ?? moveHint(doc, selection, inSketch, unlockPlane))
    : null;
  const selectionName = isEmptyMoveSelection(selection)
    ? ''
    : describeMoveSelection(doc, selection);
  const renderPanel =
    (apply: () => void, cancel: () => boolean): MoveSession['renderPanel'] =>
    (pad, showKeypadButton) =>
      open
        ? renderMovePanel(
            {
              draft,
              zEnabled,
              rotationEnabled,
              planeUnlock: isWholeSketch
                ? { unlocked: planeUnlocked, onToggle: onTogglePlaneUnlock }
                : undefined,
              targetName: selectionName,
              canApply,
              units: doc.units,
            },
            pad,
            showKeypadButton,
            { apply, cancel: () => void cancel() },
          )
        : null;
  return { cardPreview, canApply, hint, selectionName, renderPanel };
}

function useMoveSelectionBridge(
  deps: UseMoveSessionDeps,
  doc: ProjectDocument,
  inSketch: boolean,
  planeUnlocked: boolean,
  isOpen: () => boolean,
) {
  const zLockedRef = useRef(inSketch);
  const rotEnabledRef = useRef(false);
  const isZLocked = useCallback(() => zLockedRef.current, []);
  const isRotEnabled = useCallback(() => rotEnabledRef.current, []);
  const draftState = useMoveDraft(deps.runtime, isOpen, isZLocked, isRotEnabled);
  const picks = useMoveEntityPicks(deps.runtime, isOpen);
  const selection = useMemo<MoveSelection>(
    () => readMoveSelection({ ...deps, doc, entityIds: picks.entityIds }),
    [deps, doc, picks.entityIds],
  );
  const isWholeSketch = selection.sketches.length > 0 && selection.entities === null;
  zLockedRef.current = inSketch && !(isWholeSketch && planeUnlocked);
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
export function useMoveSession(deps: UseMoveSessionDeps): MoveSession {
  const { runtime } = deps;
  const doc = useSyncExternalStore(runtime.store.subscribe, runtime.store.getDocument);
  const [open, setOpen] = useState(false);
  const [planeUnlocked, setPlaneUnlocked] = useState(false);
  const [blocked, setBlocked] = useState<string | null>(null);
  const openRef = useRef(false);
  const applyingRef = useRef(false);
  const planeUnlockedRef = useRef(false);
  planeUnlockedRef.current = planeUnlocked;
  const inSketch = doc.activeSketchId !== null;
  const modForPreview = useLoadedMoveModule(open);
  const isOpen = useCallback(() => openRef.current, []);
  const { draft, draftRef, setDraft, bridge, picks, selection, selectionRef } =
    useMoveSelectionBridge(deps, doc, inSketch, planeUnlocked, isOpen);
  const { start, apply, cancel } = useMoveLifecycle(deps, {
    openRef,
    applyingRef,
    setOpen,
    setBlocked,
    setEntityIds: picks.setEntityIds,
    setDraft,
    setPlaneUnlocked,
    planeUnlockedRef,
    draftRef,
    selectionRef,
  });
  const togglePlaneUnlock = useCallback(() => {
    setPlaneUnlocked((v) => !v);
  }, []);
  const derived = useMoveCardDerived(
    deps,
    open,
    inSketch,
    planeUnlocked,
    togglePlaneUnlock,
    doc,
    draft,
    selection,
    blocked,
    modForPreview,
  );
  const pickedIds = open && inSketch ? picks.entityIds : NO_IDS;
  const { partSolidHandles, sketchGizmo } = useSketchMoveDerived(deps, {
    open,
    inSketch,
    planeUnlocked,
    doc,
    draft,
    entityIds: selection.entities?.entityIds ?? null,
  });
  const updateDraft = useCallback(
    (patch: Partial<MoveDraft>) => {
      if (!openRef.current) return;
      setBlocked(null);
      setDraft({ ...draftRef.current, ...patch });
    },
    [draftRef, openRef, setDraft],
  );
  return {
    open,
    canApply: derived.canApply,
    draft: open ? draft : null,
    preview: open ? derived.cardPreview.preview : null,
    previewBlockerIds: open ? derived.cardPreview.blockerIds : NO_IDS,
    sketchGizmo,
    partSolidHandles,
    start,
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
