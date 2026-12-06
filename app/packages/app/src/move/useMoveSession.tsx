import {
  useCallback,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactElement,
} from 'react';
import { getSketchNode, type NodeId, type ProjectDocument, type ToolEvent } from '@3da/core';
import { describeBlockedMove } from '../../../features/close-gap/src/index';
import {
  describeMoveSelection,
  isEmptyMoveSelection,
  type MoveFailure,
  type MoveSelection,
} from '../../../features/move/src/index';
import type { AppRuntime } from '../runtime';
import type { CustomNumberPadBridge, useNumberPadControls } from '../useSketchNumberPad';
import { getLoadedMoveFeature, loadMoveFeature, type MoveFeatureModule } from './moveFeatureLoader';
import { readMoveSelection, type MoveSelectionSources } from './moveSelection';
import { renderMovePanel } from './renderMovePanel';
import { ZERO_DRAFT, isZeroDraft, useMoveDraft, type MoveDraft } from './useMoveDraft';
import { useMoveEntityPicks } from './useMoveEntityPicks';

export type MoveSession = {
  readonly open: boolean;
  readonly draft: MoveDraft | null;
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
  readonly solids: MoveSelectionSources['solids'];
  readonly selectedSolids: MoveSelectionSources['selectedSolids'];
  readonly outlinerNodeId: NodeId | null;
  readonly timelineFeatureId: NodeId | null;
  readonly showToast: (text: string, tone?: 'success' | 'warn') => void;
};

const NO_IDS: readonly NodeId[] = [];

function blockedHint(runtime: AppRuntime, failure: MoveFailure): string {
  if (failure.reason !== 'blocked') return failure.message;
  const doc = runtime.store.getDocument();
  const id = failure.sketchId;
  const sketch = id === undefined ? null : (getSketchNode(doc, id) ?? null);
  return describeBlockedMove(sketch, failure.blockerIds, doc.units).hintText;
}

function moveHint(doc: ProjectDocument, selection: MoveSelection, inSketch: boolean): string {
  if (isEmptyMoveSelection(selection)) return 'Move · select something to move';
  const name = describeMoveSelection(doc, selection);
  return inSketch ? `${name} · Move · in the sketch plane` : `${name} · Move · X, Y, Z`;
}

type Lifecycle = {
  readonly openRef: { current: boolean };
  readonly applyingRef: { current: boolean };
  readonly setOpen: (open: boolean) => void;
  readonly setBlocked: (hint: string | null) => void;
  readonly setEntityIds: (ids: readonly NodeId[]) => void;
  readonly setDraft: (draft: MoveDraft) => void;
  readonly draftRef: { readonly current: MoveDraft };
  readonly selectionRef: { readonly current: MoveSelection };
};

function commitMoveWithModule(
  mod: MoveFeatureModule,
  runtime: AppRuntime,
  draft: MoveDraft,
  selection: MoveSelection,
  close: () => void,
  setBlocked: (hint: string | null) => void,
  showToast: (text: string, tone?: 'success' | 'warn') => void,
): void {
  const env = { store: runtime.store, solver: runtime.solver, nextId: runtime.nextId };
  const delta = mod.draftToWorldDelta(runtime, draft);
  const result = mod.applyMoveDelta(selection, delta, env);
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
  const { openRef, applyingRef, setBlocked, draftRef, selectionRef } = state;
  if (!openRef.current) return;
  const loaded = getLoadedMoveFeature();
  if (loaded) {
    commitMoveWithModule(
      loaded,
      runtime,
      draftRef.current,
      selectionRef.current,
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
  const { openRef, applyingRef, setOpen, setBlocked, setEntityIds, setDraft } = state;
  const close = useCallback(() => {
    openRef.current = false;
    applyingRef.current = false;
    setOpen(false);
    setBlocked(null);
    setEntityIds([]);
    setDraft(ZERO_DRAFT);
  }, [applyingRef, openRef, setBlocked, setDraft, setEntityIds, setOpen]);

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
    setBlocked(null);
    openRef.current = true;
    setOpen(true);
  }, [deps, openRef, runtime, setBlocked, setDraft, setEntityIds, setOpen, showToast]);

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

/**
 * The one Move tool for every object type. `G` and the right-rail Move start it for the current
 * selection; the card takes an exact X / Y / Z distance (in a sketch only X and Y, in the sketch
 * plane) and `applyMoveDelta` makes it one undo step with a Features row. The 3D gizmo drives the
 * same `applyMoveDelta`.
 */
export function useMoveSession(deps: UseMoveSessionDeps): MoveSession {
  const { runtime } = deps;
  const doc = useSyncExternalStore(runtime.store.subscribe, runtime.store.getDocument);
  const [open, setOpen] = useState(false);
  const [blocked, setBlocked] = useState<string | null>(null);
  const openRef = useRef(false);
  const applyingRef = useRef(false);
  const inSketch = doc.activeSketchId !== null;
  const inSketchRef = useRef(inSketch);
  inSketchRef.current = inSketch;
  const isOpen = useCallback(() => openRef.current, []);
  const isInSketch = useCallback(() => inSketchRef.current, []);
  const { draft, draftRef, setDraft, bridge } = useMoveDraft(runtime, isOpen, isInSketch);
  const picks = useMoveEntityPicks(runtime, isOpen);
  const selection = useMemo<MoveSelection>(
    () => readMoveSelection({ ...deps, doc, entityIds: picks.entityIds }),
    [deps, doc, picks.entityIds],
  );
  const selectionRef = useRef(selection);
  selectionRef.current = selection;
  const { start, apply, cancel } = useMoveLifecycle(deps, {
    openRef,
    applyingRef,
    setOpen,
    setBlocked,
    setEntityIds: picks.setEntityIds,
    setDraft,
    draftRef,
    selectionRef,
  });
  const canApply = open && !isEmptyMoveSelection(selection) && !isZeroDraft(draft, inSketch);
  const renderPanel: MoveSession['renderPanel'] = (pad, showKeypadButton) => {
    const targetName = describeMoveSelection(doc, selection);
    const data = { draft, inSketch, targetName, canApply, units: doc.units };
    const handlers = { apply, cancel: () => void cancel() };
    return open ? renderMovePanel(data, pad, showKeypadButton, handlers) : null;
  };
  const hint = open ? (blocked ?? moveHint(doc, selection, inSketch)) : null;
  const pickedIds = open && inSketch ? picks.entityIds : NO_IDS;
  const selectionName = isEmptyMoveSelection(selection)
    ? ''
    : describeMoveSelection(doc, selection);
  const updateDraft = useCallback(
    (patch: Partial<MoveDraft>) => {
      if (!openRef.current) return;
      setDraft({ ...draftRef.current, ...patch });
    },
    [draftRef, openRef, setDraft],
  );
  return {
    open,
    draft: open ? draft : null,
    start,
    updateDraft,
    cancel,
    apply,
    hint,
    selectionName,
    pickedIds,
    bridge,
    onTap: picks.onTap,
    renderPanel,
  };
}
