import { createElement, Fragment, useCallback, useState, type ReactNode } from 'react';
import {
  buildCloneSketchEntitiesCommands,
  getSketchNode,
  isReferenceEntity,
  type Command,
  type FeatureHostContext,
  type NodeId,
  type ProjectDocument,
  type Vec2Mm,
} from '@3da/core';
import { DEFAULT_LINEAR_ARRAY, normalizeLinearArray, type LinearArrayParams } from '@3da/sketch';

export type ArrayFeatureSessionDeps = {
  readonly host: FeatureHostContext;
  readonly uiMode: string;
  readonly openPartArray: () => void;
  readonly partArrayOpen: boolean;
  readonly getSelectedSketchEntityIds: () => readonly NodeId[];
  readonly replaceSketchSelection: (ids: readonly NodeId[]) => void;
  readonly getOffsets: (params: LinearArrayParams) => readonly Vec2Mm[];
};

export type ArraySession = {
  readonly open: boolean;
  readonly active: boolean;
  readonly openArray: () => void;
  readonly cancelArray: () => boolean;
  readonly panel: ReactNode;
  readonly preview: ReactNode;
};

export type SketchArrayState = {
  readonly entityIds: readonly NodeId[];
  readonly params: LinearArrayParams;
};

/** Selected, non-reference entity ids of the active sketch that an Array can copy. */
export function arrayableSelection(
  doc: ProjectDocument,
  selectedIds: readonly string[],
): { readonly sketchId: NodeId; readonly ids: readonly NodeId[] } | null {
  if (doc.activeSketchId === null) return null;
  const sketch = getSketchNode(doc, doc.activeSketchId);
  if (!sketch) return null;
  const ids = selectedIds.filter((id) => {
    const entity = sketch.entities[id];
    return entity !== undefined && !isReferenceEntity(entity);
  });
  return ids.length > 0 ? { sketchId: sketch.id, ids } : null;
}

/** Applies a Linear Array of `entityIds` as one undo step; returns the number of new entities. */
export function applySketchArrayViaHost(
  host: FeatureHostContext,
  entityIds: readonly NodeId[],
  replaceSelection: (ids: readonly NodeId[]) => void,
  offsets: readonly Vec2Mm[],
): number {
  const doc = host.document.getDocument();
  const sketchId = doc.activeSketchId;
  if (sketchId === null) return 0;
  const commands: Command[] = [];
  const newIds: NodeId[] = [];
  for (const offset of offsets) {
    const copy = buildCloneSketchEntitiesCommands(
      doc,
      sketchId,
      entityIds,
      host.document.nextId,
      offset,
    );
    commands.push(...copy.commands);
    newIds.push(...copy.newIds);
  }
  if (commands.length === 0) return 0;
  if (!host.document.store.dispatchBatch('Array sketch geometry', commands)) return 0;
  replaceSelection([...entityIds, ...newIds]);
  return offsets.length;
}

/** Feature-owned Array session hook consuming `FeatureHostContext`. */
export function useArraySession(deps: ArrayFeatureSessionDeps) {
  const {
    host,
    uiMode,
    openPartArray,
    partArrayOpen,
    getSelectedSketchEntityIds,
    replaceSketchSelection,
    getOffsets,
  } = deps;
  const [state, setState] = useState<SketchArrayState | null>(null);

  const openArray = useCallback(() => {
    if (uiMode === 'part') {
      openPartArray();
      return;
    }
    if (uiMode !== 'sketch') return;
    const picked = arrayableSelection(host.document.getDocument(), getSelectedSketchEntityIds());
    if (!picked) {
      host.toast.show('Select sketch geometry first', 'warn');
      return;
    }
    host.document.toolManager.deactivate({ force: 'discard' });
    setState({ entityIds: picked.ids, params: DEFAULT_LINEAR_ARRAY });
  }, [getSelectedSketchEntityIds, host, openPartArray, uiMode]);

  const cancelArray = useCallback((): boolean => {
    if (state === null) return false;
    setState(null);
    return true;
  }, [state]);

  const applyArray = useCallback(() => {
    if (state === null) return;
    const params = normalizeLinearArray(state.params);
    const made = applySketchArrayViaHost(
      host,
      state.entityIds,
      replaceSketchSelection,
      getOffsets(params),
    );
    setState(null);
    if (made > 0) host.toast.show(`Array · ${String(made)} ${made === 1 ? 'copy' : 'copies'}`);
  }, [getOffsets, host, replaceSketchSelection, state]);

  const patchParams = useCallback((patch: Partial<LinearArrayParams>) => {
    setState((prev) => (prev ? { ...prev, params: { ...prev.params, ...patch } } : prev));
  }, []);

  return {
    open: state !== null,
    active: state !== null || partArrayOpen,
    state,
    openArray,
    cancelArray,
    applyArray,
    patchParams,
  };
}

/** Adds the Array card (view chrome) and ghost preview (canvas underlay) to the screen props. */
export function withArrayScreenProps<
  T extends { readonly viewChrome: ReactNode; readonly canvasUnderlay?: ReactNode | undefined },
>(
  screen: T,
  array: ArraySession,
  uiMode: string,
): T & { readonly onArray: (() => void) | undefined; readonly arrayActive: boolean } {
  return {
    ...screen,
    viewChrome: array.panel
      ? createElement(Fragment, null, screen.viewChrome, array.panel)
      : screen.viewChrome,
    canvasUnderlay: array.preview
      ? createElement(Fragment, null, screen.canvasUnderlay, array.preview)
      : screen.canvasUnderlay,
    onArray: uiMode === 'sketch' || uiMode === 'part' ? array.openArray : undefined,
    arrayActive: array.active,
  };
}
