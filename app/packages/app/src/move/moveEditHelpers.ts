import { useEffect, useMemo, useRef } from 'react';
import {
  getSketchNode,
  isZeroVec3Deg,
  type MoveFeature,
  type NodeId,
  type ProjectDocument,
  type Vec3,
  type Vec3Mm,
} from '@3da/core';
import type { WorldSolidMesh } from '@3da/render';
import { describeBlockedMove } from '../../../features/close-gap/src/index';
import {
  describeMoveSelection,
  EMPTY_MOVE_SELECTION,
  isEmptyMoveSelection,
  type MoveFailure,
  type MovePreview,
  type MoveSelection,
} from '../../../features/move/src/index';
import type { AppRuntime } from '../runtime';
import { solidMatchesTargetId } from '../model/importedBodyTransforms';
import { getLoadedMoveFeature, loadMoveFeature, type MoveFeatureModule } from './moveFeatureLoader';
import {
  blockedMoveFailureHint,
  collectResolvedPlaneFrames,
  computeMoveCardPreview,
  type MoveCardPreviewState,
} from './movePreviewState';
import { draftRotationDeg, isZeroDraft, type MoveDraft } from './useMoveDraft';

/** Builds a MoveSelection directly from a stored MoveFeature for reopening from the timeline. */
export function selectionFromMoveFeature(feature: MoveFeature): MoveSelection {
  if (feature.targetKind === 'solid') {
    return { ...EMPTY_MOVE_SELECTION, solids: feature.targetIds };
  }
  if (feature.targetKind === 'sketch') {
    return { ...EMPTY_MOVE_SELECTION, sketches: feature.targetIds };
  }
  if (feature.targetKind === 'plane') {
    return { ...EMPTY_MOVE_SELECTION, planes: feature.targetIds };
  }
  return {
    ...EMPTY_MOVE_SELECTION,
    entities: feature.sketchId
      ? { sketchId: feature.sketchId, entityIds: feature.targetIds }
      : null,
  };
}

/** Extracts the initial MoveDraft values from an existing MoveFeature. */
export function draftFromMoveFeature(feature: MoveFeature): MoveDraft {
  return {
    x: feature.deltaMm.x,
    y: feature.deltaMm.y,
    z: feature.deltaMm.z,
    rx: feature.rotationDeg?.x ?? 0,
    ry: feature.rotationDeg?.y ?? 0,
    rz: feature.rotationDeg?.z ?? 0,
  };
}

/** Computes incremental delta/rotation relative to a stored MoveFeature for live preview checks. */
export function diffDraftForMoveEdit(draft: MoveDraft, feature: MoveFeature): MoveDraft {
  return {
    x: draft.x - feature.deltaMm.x,
    y: draft.y - feature.deltaMm.y,
    z: draft.z - feature.deltaMm.z,
    rx: (draft.rx ?? 0) - (feature.rotationDeg?.x ?? 0),
    ry: (draft.ry ?? 0) - (feature.rotationDeg?.y ?? 0),
    rz: (draft.rz ?? 0) - (feature.rotationDeg?.z ?? 0),
  };
}

/** Evaluates live preview for either a new Move card or an edited MoveFeature. */
export function evaluateMoveSessionPreview(args: {
  readonly open: boolean;
  readonly zLocked: boolean;
  readonly draft: MoveDraft;
  readonly editingFeature: MoveFeature | null;
  readonly selection: MoveSelection;
  readonly runtime: AppRuntime;
  readonly mod: MoveFeatureModule | null;
  readonly unlockPlane: boolean;
  readonly rotationEnabled: boolean;
}): MoveCardPreviewState {
  const {
    open,
    zLocked,
    draft,
    editingFeature,
    selection,
    runtime,
    mod,
    unlockPlane,
    rotationEnabled,
  } = args;
  if (!open) {
    return computeMoveCardPreview(
      false,
      zLocked,
      draft,
      selection,
      runtime.store,
      runtime.solver,
      runtime.nextId,
      mod,
    );
  }
  if (editingFeature === null) {
    return computeMoveCardPreview(
      open,
      zLocked,
      draft,
      selection,
      runtime.store,
      runtime.solver,
      runtime.nextId,
      mod,
      {
        unlockPlane,
        rotationEnabled,
      },
    );
  }
  if (isZeroDraft(draft, zLocked, rotationEnabled)) {
    return { status: 'zero', canApply: false, preview: null, blockedHint: null, blockerIds: [] };
  }
  const diff = diffDraftForMoveEdit(draft, editingFeature);
  if (isZeroDraft(diff, zLocked, rotationEnabled)) {
    return { status: 'ready', canApply: true, preview: null, blockedHint: null, blockerIds: [] };
  }
  return computeMoveCardPreview(
    open,
    zLocked,
    diff,
    selection,
    runtime.store,
    runtime.solver,
    runtime.nextId,
    mod,
    {
      unlockPlane,
      rotationEnabled,
    },
  );
}

function blockedHint(runtime: AppRuntime, fail: MoveFailure): string {
  return blockedMoveFailureHint(runtime.store.getDocument(), fail);
}

/** Commits either a new Move or an in-place edit of an existing MoveFeature. */
export function commitMoveSessionWithModule(args: {
  readonly mod: MoveFeatureModule;
  readonly runtime: AppRuntime;
  readonly draft: MoveDraft;
  readonly selection: MoveSelection;
  readonly editingFeature: MoveFeature | null;
  readonly planeUnlocked: boolean;
  readonly close: () => void;
  readonly setBlocked: (hint: string | null) => void;
  readonly showToast: (text: string, tone?: 'success' | 'warn') => void;
}): void {
  const {
    mod,
    runtime,
    draft,
    selection,
    editingFeature,
    planeUnlocked,
    close,
    setBlocked,
    showToast,
  } = args;
  const env = { store: runtime.store, solver: runtime.solver, nextId: runtime.nextId };
  const isWholeSketch = selection.sketches.length > 0 && selection.entities === null;
  const unlockPlane = isWholeSketch && planeUnlocked;
  const rotEnabled = isWholeSketch || selection.solids.length > 0;
  const rotationDeg: Vec3 | undefined = rotEnabled ? draftRotationDeg(draft) : undefined;
  const resolvedPlaneFrames = collectResolvedPlaneFrames(runtime.store.getDocument(), selection);
  if (editingFeature !== null) {
    const nextDelta: Vec3Mm =
      editingFeature.targetKind === 'entity'
        ? { x: draft.x, y: draft.y, z: 0 }
        : { x: draft.x, y: draft.y, z: draft.z };
    const result = mod.applyMoveEdit(editingFeature.id, nextDelta, env, {
      unlockPlane: editingFeature.targetKind === 'sketch' ? true : unlockPlane,
      ...(resolvedPlaneFrames ? { resolvedPlaneFrames } : {}),
      ...(rotationDeg && !isZeroVec3Deg(rotationDeg) ? { rotationDeg } : {}),
    });
    if (result.ok) {
      showToast(
        result.note ?? `Moved · ${describeMoveSelection(runtime.store.getDocument(), selection)}`,
      );
      close();
      return;
    }
    const detail = blockedHint(runtime, result);
    setBlocked(detail);
    showToast(detail, 'warn');
    return;
  }
  const delta = mod.draftToWorldDelta(runtime, draft, unlockPlane);
  const result = mod.applyMoveDelta(selection, delta, env, {
    unlockPlane,
    ...(resolvedPlaneFrames ? { resolvedPlaneFrames } : {}),
    ...(rotationDeg && !isZeroVec3Deg(rotationDeg) ? { rotationDeg } : {}),
  });
  if (result.ok) {
    showToast(
      result.note ?? `Moved · ${describeMoveSelection(runtime.store.getDocument(), selection)}`,
    );
    close();
    return;
  }
  const detail = blockedHint(runtime, result);
  setBlocked(detail);
  showToast(detail, 'warn');
}

export function moveCardHint(
  doc: ProjectDocument,
  selection: MoveSelection,
  inSketch: boolean,
  planeUnlocked: boolean,
  editingFeature: MoveFeature | null,
): string {
  if (editingFeature !== null) {
    return `Editing ${editingFeature.name} · delta & rotation unlocked`;
  }
  const name = describeMoveSelection(doc, selection);
  const wholeSketch = selection.sketches.length > 0 && selection.entities === null;
  if (wholeSketch && planeUnlocked) return `${name} · Move · unlocked 3D plane (X, Y, Z, R)`;
  return inSketch ? `${name} · Move · in the sketch plane` : `${name} · Move · X, Y, Z`;
}

export type MoveSessionLifecycleState = {
  readonly openRef: { current: boolean };
  readonly applyingRef: { current: boolean };
  readonly editingFeatureRef: { current: MoveFeature | null };
  readonly setOpen: (open: boolean) => void;
  readonly setEditingFeature: (feature: MoveFeature | null) => void;
  readonly setBlocked: (hint: string | null) => void;
  readonly setEntityIds: (ids: readonly NodeId[]) => void;
  readonly setDraft: (draft: MoveDraft) => void;
  readonly setPlaneUnlocked: (unlocked: boolean) => void;
  readonly planeUnlockedRef: { readonly current: boolean };
  readonly draftRef: { readonly current: MoveDraft };
  readonly selectionRef: { readonly current: MoveSelection };
};

/** Executes the Move card apply asynchronously if the lazy Move module is not yet loaded. */
export function executeMoveCardApply(
  runtime: AppRuntime,
  showToast: (text: string, tone?: 'success' | 'warn') => void,
  state: MoveSessionLifecycleState,
  close: () => void,
): void {
  const {
    openRef,
    applyingRef,
    editingFeatureRef,
    setBlocked,
    draftRef,
    selectionRef,
    planeUnlockedRef,
  } = state;
  if (!openRef.current) return;
  const loaded = getLoadedMoveFeature();
  if (loaded) {
    commitMoveSessionWithModule({
      mod: loaded,
      runtime,
      draft: draftRef.current,
      selection: selectionRef.current,
      editingFeature: editingFeatureRef.current,
      planeUnlocked: planeUnlockedRef.current,
      close,
      setBlocked,
      showToast,
    });
    return;
  }
  if (applyingRef.current) return;
  applyingRef.current = true;
  void loadMoveFeature().then(
    (mod) => {
      applyingRef.current = false;
      if (!openRef.current) return;
      commitMoveSessionWithModule({
        mod,
        runtime,
        draft: draftRef.current,
        selection: selectionRef.current,
        editingFeature: editingFeatureRef.current,
        planeUnlocked: planeUnlockedRef.current,
        close,
        setBlocked,
        showToast,
      });
    },
    () => {
      applyingRef.current = false;
      showToast('Move tool could not be loaded', 'warn');
    },
  );
}

/** Publishes the translucent solid preview overlay for the Move card when moving solids. */
export function usePublishMoveCardSolidPreview(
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
    return solids.filter((s) => solidMatchesTargetId(s, solidPreview.featureIds));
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

const NO_BLOCKER_IDS: readonly NodeId[] = [];

/** Derives inline blocked-move reason and one-click undoable Unlock callback for locked sketch moves. */
export function useMoveBlockedUnlock(args: {
  readonly open: boolean;
  readonly doc: ProjectDocument;
  readonly cardPreview: MoveCardPreviewState;
  readonly selection: MoveSelection;
  readonly editingFeature: MoveFeature | null;
  readonly blocked: string | null;
  readonly mod: MoveFeatureModule | null;
  readonly runtime: AppRuntime;
  readonly onClearBlocked: () => void;
  readonly showToast: (text: string, tone?: 'success' | 'warn') => void;
}): {
  readonly blockedReason: string | null;
  readonly onUnlockBlockers: (() => void) | undefined;
} {
  const { open, doc, cardPreview, selection, editingFeature, blocked, mod } = args;
  const { runtime, onClearBlocked, showToast } = args;
  const blockedSketchId =
    selection.entities?.sketchId ??
    (editingFeature?.targetKind === 'entity' ? (editingFeature.sketchId ?? null) : null);
  const anchorFallback = useMemo(() => {
    if (!open || cardPreview.status !== 'zero' || !selection.entities || !mod) return null;
    const sketch = getSketchNode(doc, selection.entities.sketchId);
    if (!sketch) return null;
    const ids = mod.findMoveAnchoringBlockerIds(sketch, selection.entities.entityIds);
    return ids.length > 0
      ? { ids, hintText: describeBlockedMove(sketch, ids, doc.units).hintText }
      : null;
  }, [cardPreview.status, doc, mod, open, selection.entities]);
  const activeBlockerIds =
    cardPreview.blockerIds.length > 0
      ? cardPreview.blockerIds
      : (anchorFallback?.ids ?? NO_BLOCKER_IDS);
  const blockedReason = blocked ?? cardPreview.blockedHint ?? anchorFallback?.hintText ?? null;
  const onUnlockBlockers = useMemo(() => {
    if (!open || !blockedSketchId || activeBlockerIds.length === 0 || !mod) return undefined;
    return () => {
      const sketch = getSketchNode(runtime.store.getDocument(), blockedSketchId);
      if (!sketch) return;
      const cmds = mod.buildUnlockMoveBlockersCommands(sketch, activeBlockerIds);
      if (cmds.length === 0) return;
      runtime.store.dispatchBatch('Unlock move constraints', cmds);
      onClearBlocked();
      showToast('Unlocked move constraints', 'success');
    };
  }, [activeBlockerIds, blockedSketchId, mod, onClearBlocked, open, runtime.store, showToast]);
  return { blockedReason, onUnlockBlockers };
}

export type MoveCardDerivedOpts = {
  readonly open: boolean;
  readonly inSketch: boolean;
  readonly planeUnlocked: boolean;
  readonly onTogglePlaneUnlock: () => void;
  readonly doc: ProjectDocument;
  readonly draft: MoveDraft;
  readonly selection: MoveSelection;
  readonly editingFeature: MoveFeature | null;
  readonly blocked: string | null;
  readonly onClearBlocked: () => void;
  readonly modForPreview: MoveFeatureModule | null;
};

export function useMoveCardPreview(args: {
  readonly open: boolean;
  readonly zEnabled: boolean;
  readonly rotationEnabled: boolean;
  readonly unlockPlane: boolean;
  readonly draft: MoveDraft;
  readonly editingFeature: MoveFeature | null;
  readonly selection: MoveSelection;
  readonly runtime: AppRuntime;
  readonly mod: MoveFeatureModule | null;
}): MoveCardPreviewState {
  const {
    open,
    zEnabled,
    rotationEnabled,
    unlockPlane,
    draft,
    editingFeature,
    selection,
    runtime,
    mod,
  } = args;
  return useMemo(
    () =>
      evaluateMoveSessionPreview({
        open,
        zLocked: !zEnabled,
        draft,
        editingFeature,
        selection,
        runtime,
        mod,
        unlockPlane,
        rotationEnabled,
      }),
    [draft, editingFeature, mod, open, rotationEnabled, runtime, selection, unlockPlane, zEnabled],
  );
}

export function resolveMoveStatusHint(args: {
  readonly open: boolean;
  readonly blocked: string | null;
  readonly cardPreview: MoveCardPreviewState;
  readonly selection: MoveSelection;
  readonly doc: ProjectDocument;
  readonly inSketch: boolean;
  readonly unlockPlane: boolean;
  readonly editingFeature: MoveFeature | null;
}): string | null {
  if (!args.open) return null;
  if (args.blocked !== null) return args.blocked;
  if (args.cardPreview.blockedHint !== null) return args.cardPreview.blockedHint;
  if (isEmptyMoveSelection(args.selection)) return 'Move · select something to move';
  return moveCardHint(
    args.doc,
    args.selection,
    args.inSketch,
    args.unlockPlane,
    args.editingFeature,
  );
}
