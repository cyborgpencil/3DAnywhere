import { useCallback, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { type NodeId, type ProjectDocument } from '@3da/core';
import type { WorldSolidMesh } from '@3da/render';
import type { OutlinerFilter, OutlinerSelectModifiers } from '@3da/ui';
import { isNodeShown } from '../../../features/3d-view/src/outliner';
import type { AppRuntime } from '../runtime';
import {
  expandOutlinerRowTargets,
  projectSelectedIdsToVisibleRows,
  resolveViewportSelectedOutlinerIds,
} from './outlinerSelectionSync';
import type { OutlinerActionsExtra } from './useOutliner';
import {
  collectRowSubtreeIds,
  isComboRowId,
  resolveNextOutlinerRowIds,
  syncViewportForExpandedRows,
  useHiddenPromotionEffect,
  useSelectionSets,
  useSelectionSyncEffect,
  type RecentMultiClick,
} from './useOutlinerSyncHelpers';

type ActionHandlerArgs = {
  readonly parentMap: ReadonlyMap<NodeId, NodeId | null>;
  readonly selectedRowIds: readonly NodeId[];
  readonly rawViewportSelectedIdsCount: number;
  readonly extra: OutlinerActionsExtra | undefined;
  readonly setSelectedId: (id: NodeId | null) => void;
  readonly setSelectedRowIds: (ids: readonly NodeId[]) => void;
  readonly setAnchorRowId: (id: NodeId | null) => void;
  readonly setPinnedComboId: (id: NodeId | null) => void;
  readonly pendingOutlinerComboRef: { current: NodeId | null };
  readonly skipNextViewportSyncRef: { current: boolean };
  readonly skipNextClearRef: { current: boolean };
  readonly runSelect: (
    rowId: NodeId,
    modifiers: OutlinerSelectModifiers | undefined,
    isDouble: boolean,
  ) => void;
};

function useOutlinerActionHandlers(a: ActionHandlerArgs) {
  const clearSelection = useCallback(() => {
    a.setSelectedRowIds([]);
    a.setSelectedId(null);
    a.setAnchorRowId(null);
    a.setPinnedComboId(null);
    a.pendingOutlinerComboRef.current = null;
    a.skipNextViewportSyncRef.current = true;
    a.extra?.onClearViewportSelection?.();
  }, [a]);
  const handleBeforeHideNode = useCallback(
    (id: NodeId) => {
      const subtree = collectRowSubtreeIds(a.parentMap, id);
      const remaining = a.selectedRowIds.filter((rid) => !subtree.has(rid));
      if (remaining.length === a.selectedRowIds.length) return;
      a.setSelectedRowIds(remaining);
      if (remaining.length === 0) {
        a.setSelectedId(null);
        a.setAnchorRowId(null);
        a.setPinnedComboId(null);
      }
    },
    [a],
  );
  const handleSelectFromOutliner = useCallback(
    (id: NodeId | null) => {
      if (id === null) clearSelection();
      else a.runSelect(id, undefined, false);
    },
    [a, clearSelection],
  );
  const handleClearViewportSelection = useCallback(() => {
    if (a.rawViewportSelectedIdsCount > 0) a.skipNextClearRef.current = true;
    a.extra?.onClearViewportSelection?.();
  }, [a]);
  return {
    clearSelection,
    handleBeforeHideNode,
    handleSelectRow: (id: NodeId, modifiers?: OutlinerSelectModifiers) => {
      a.runSelect(id, modifiers, false);
    },
    handleDoubleSelectRow: (id: NodeId, modifiers?: OutlinerSelectModifiers) => {
      a.runSelect(id, modifiers, true);
    },
    handleSelectFromOutliner,
    handleClearViewportSelection,
  };
}

type RunSelectArgs = {
  readonly doc: ProjectDocument;
  readonly search: string;
  readonly modeView: ReturnType<AppRuntime['modeView']['getSnapshot']>;
  readonly filter: OutlinerFilter;
  readonly collapsedIds: ReadonlySet<NodeId>;
  readonly visibleSolids: readonly WorldSolidMesh[];
  readonly allSolids: readonly WorldSolidMesh[];
  readonly selectedRowIds: readonly NodeId[];
  readonly anchorRowId: NodeId | null;
  readonly extra: OutlinerActionsExtra | undefined;
  readonly recentMultiClickRef: { current: RecentMultiClick | null };
  readonly pendingOutlinerComboRef: { current: NodeId | null };
  readonly setPinnedComboId: (id: NodeId | null) => void;
  readonly setSelectedRowIds: (ids: readonly NodeId[]) => void;
  readonly setSelectedId: (id: NodeId | null) => void;
  readonly setAnchorRowId: (id: NodeId | null) => void;
  readonly applyToViewport: (
    nextExpanded: ReturnType<typeof expandOutlinerRowTargets>,
    nextRowIds: readonly NodeId[],
    primaryId: NodeId | null,
  ) => void;
  readonly onEditSketch: ((sketchId: NodeId) => void) | undefined;
};

function executeOutlinerSelect(
  a: RunSelectArgs,
  rowId: NodeId,
  modifiers: OutlinerSelectModifiers | undefined,
  isDouble: boolean,
): void {
  if (a.extra?.onPickToolRow?.(rowId)) {
    a.setSelectedId(rowId);
    a.setSelectedRowIds([rowId]);
    return;
  }
  const nextRowIds = resolveNextOutlinerRowIds({
    doc: a.doc,
    search: a.search,
    modeView: a.modeView,
    filter: a.filter,
    collapsedIds: a.collapsedIds,
    visibleSolids: a.visibleSolids,
    selectedRowIds: a.selectedRowIds,
    anchorRowId: a.anchorRowId,
    multiSelect: a.extra?.multiSelect,
    recentMultiClickRef: a.recentMultiClickRef,
    rowId,
    modifiers,
    isDouble,
  });
  const nextExpanded = expandOutlinerRowTargets(a.doc, a.allSolids, a.visibleSolids, nextRowIds);
  const primaryId = nextRowIds[nextRowIds.length - 1] ?? null;
  const combo = primaryId !== null && isComboRowId(a.doc, primaryId) ? primaryId : null;
  a.pendingOutlinerComboRef.current = combo;
  a.setPinnedComboId(combo);
  a.setSelectedRowIds(nextRowIds);
  a.setSelectedId(primaryId);
  if (!modifiers?.range) a.setAnchorRowId(primaryId);
  a.applyToViewport(nextExpanded, nextRowIds, primaryId);
  if (!isDouble) return;
  a.extra?.onLookAtOutliner?.({
    targetSolids: [...nextExpanded.visibleSolids, ...nextExpanded.hiddenSolids],
    nodeIds: nextExpanded.lookAtNodeIds,
    fallbackLabel:
      nextRowIds.length === 1 && primaryId
        ? (a.doc.nodes[primaryId]?.name ?? 'selection')
        : 'selection',
  });
  if (
    nextRowIds.length === 1 &&
    a.doc.nodes[rowId]?.kind === 'sketch' &&
    isNodeShown(a.doc, rowId)
  ) {
    a.onEditSketch?.(rowId);
  }
}

function useDerivedOutlinerSelection(args: {
  readonly doc: ProjectDocument;
  readonly parentMap: ReadonlyMap<NodeId, NodeId | null>;
  readonly collapsedIds: ReadonlySet<NodeId>;
  readonly pickedSketchIds: ReadonlySet<NodeId>;
  readonly selectedRowIds: readonly NodeId[];
  readonly extra: OutlinerActionsExtra | undefined;
}) {
  const visibleSolids = useMemo(
    () => args.extra?.viewportSolids ?? [],
    [args.extra?.viewportSolids],
  );
  const allSolids = useMemo(
    () => args.extra?.allSolids ?? visibleSolids,
    [args.extra?.allSolids, visibleSolids],
  );
  const rawViewportSelectedIds = useMemo(
    () =>
      resolveViewportSelectedOutlinerIds({
        doc: args.doc,
        solids: visibleSolids,
        selectedSolids: args.extra?.selectedSolids ?? [],
        pickedSketchIds: args.pickedSketchIds,
        sketchEntityIds: args.extra?.sketchEntityIds,
      }),
    [
      args.doc,
      visibleSolids,
      args.extra?.selectedSolids,
      args.pickedSketchIds,
      args.extra?.sketchEntityIds,
    ],
  );
  const visibleViewportSelectedIds = useMemo(
    () =>
      projectSelectedIdsToVisibleRows(args.parentMap, args.collapsedIds, rawViewportSelectedIds),
    [args.collapsedIds, args.parentMap, rawViewportSelectedIds],
  );
  const expanded = useMemo(
    () => expandOutlinerRowTargets(args.doc, allSolids, visibleSolids, args.selectedRowIds),
    [allSolids, args.doc, args.selectedRowIds, visibleSolids],
  );
  return { visibleSolids, allSolids, rawViewportSelectedIds, visibleViewportSelectedIds, expanded };
}

function useSyncLocalState() {
  const [scrollVersion, setScrollVersion] = useState(0);
  const [pinnedComboId, setPinnedComboId] = useState<NodeId | null>(null);
  const [selectedRowIds, setSelectedRowIds] = useState<readonly NodeId[]>([]);
  const [anchorRowId, setAnchorRowId] = useState<NodeId | null>(null);
  const pendingOutlinerComboRef = useRef<NodeId | null>(null);
  const skipNextClearRef = useRef(false);
  const skipNextViewportSyncRef = useRef(false);
  const recentMultiClickRef = useRef<RecentMultiClick | null>(null);
  return {
    scrollVersion,
    setScrollVersion,
    pinnedComboId,
    setPinnedComboId,
    selectedRowIds,
    setSelectedRowIds,
    anchorRowId,
    setAnchorRowId,
    pendingOutlinerComboRef,
    skipNextClearRef,
    skipNextViewportSyncRef,
    recentMultiClickRef,
  };
}

type SyncArgs = {
  readonly runtime: AppRuntime;
  readonly doc: ProjectDocument;
  readonly open: boolean;
  readonly search: string;
  readonly filter: OutlinerFilter;
  readonly parentMap: ReadonlyMap<NodeId, NodeId | null>;
  readonly collapsedIds: ReadonlySet<NodeId>;
  readonly effectiveSelectedId: NodeId | null;
  readonly setSelectedId: (id: NodeId | null) => void;
  readonly onEditSketch: ((sketchId: NodeId) => void) | undefined;
  readonly extra: OutlinerActionsExtra | undefined;
};

function useOutlinerFinalOutput(
  a: SyncArgs,
  s: ReturnType<typeof useSyncLocalState>,
  derived: ReturnType<typeof useDerivedOutlinerSelection>,
  runSelect: (
    rowId: NodeId,
    modifiers: OutlinerSelectModifiers | undefined,
    isDouble: boolean,
  ) => void,
) {
  useSelectionSyncEffect({
    open: a.open,
    parentMap: a.parentMap,
    rawCount: derived.rawViewportSelectedIds.length,
    rawViewportSelectedIds: derived.rawViewportSelectedIds,
    visibleViewportSelectedIds: derived.visibleViewportSelectedIds,
    viewportSelectedKey: derived.rawViewportSelectedIds.join('\n'),
    viewportClearSeq: a.extra?.viewportClearSeq ?? 0,
    pendingOutlinerComboRef: s.pendingOutlinerComboRef,
    skipNextClearRef: s.skipNextClearRef,
    skipNextViewportSyncRef: s.skipNextViewportSyncRef,
    setPinnedComboId: s.setPinnedComboId,
    setSelectedId: a.setSelectedId,
    setSelectedRowIds: s.setSelectedRowIds,
    setAnchorRowId: s.setAnchorRowId,
    setScrollVersion: s.setScrollVersion,
  });
  const effectivePinnedComboId =
    s.pinnedComboId !== null && a.parentMap.has(s.pinnedComboId) ? s.pinnedComboId : null;
  const sets = useSelectionSets({
    parentMap: a.parentMap,
    collapsedIds: a.collapsedIds,
    visibleViewportSelectedIds: derived.visibleViewportSelectedIds,
    selectedRowIds: s.selectedRowIds,
    expandedRowIds: derived.expanded.expandedRowIds,
    hiddenRowIds: derived.expanded.hiddenRowIds,
    effectiveSelectedId: a.effectiveSelectedId,
    pinnedComboId: effectivePinnedComboId,
  });
  const handlers = useOutlinerActionHandlers({
    parentMap: a.parentMap,
    selectedRowIds: s.selectedRowIds,
    rawViewportSelectedIdsCount: derived.rawViewportSelectedIds.length,
    extra: a.extra,
    setSelectedId: a.setSelectedId,
    setSelectedRowIds: s.setSelectedRowIds,
    setAnchorRowId: s.setAnchorRowId,
    setPinnedComboId: s.setPinnedComboId,
    pendingOutlinerComboRef: s.pendingOutlinerComboRef,
    skipNextViewportSyncRef: s.skipNextViewportSyncRef,
    skipNextClearRef: s.skipNextClearRef,
    runSelect,
  });
  return {
    ...sets,
    selectedRowIds: s.selectedRowIds,
    expanded: derived.expanded,
    scrollVersion: s.scrollVersion,
    ...handlers,
  };
}

/** Coordinates bidirectional viewport <-> Outliner selection, hidden ghosts, and double-tap Look at. */
export function useViewportOutlinerSync(a: SyncArgs) {
  const pickSnapshot = useSyncExternalStore(
    a.runtime.pickState.subscribe,
    a.runtime.pickState.getSnapshot,
  );
  const modeView = useSyncExternalStore(
    a.runtime.modeView.subscribe,
    a.runtime.modeView.getSnapshot,
  );
  const s = useSyncLocalState();
  const derived = useDerivedOutlinerSelection({
    doc: a.doc,
    parentMap: a.parentMap,
    collapsedIds: a.collapsedIds,
    pickedSketchIds: pickSnapshot.pickedSketchIds,
    selectedRowIds: s.selectedRowIds,
    extra: a.extra,
  });
  const applyToViewport = useCallback(
    (
      nextExpanded: ReturnType<typeof expandOutlinerRowTargets>,
      nextRowIds: readonly NodeId[],
      primaryId: NodeId | null,
    ) => {
      syncViewportForExpandedRows({
        runtime: a.runtime,
        doc: a.doc,
        extra: a.extra,
        rawViewportCount: derived.rawViewportSelectedIds.length,
        skipNextViewportSyncRef: s.skipNextViewportSyncRef,
        nextExpanded,
        nextRowIds,
        primaryId,
      });
    },
    [a.doc, a.extra, a.runtime, derived.rawViewportSelectedIds.length, s.skipNextViewportSyncRef],
  );
  useHiddenPromotionEffect(derived.expanded, s.selectedRowIds, applyToViewport);
  const runSelect = useCallback(
    (rowId: NodeId, modifiers: OutlinerSelectModifiers | undefined, isDouble: boolean) => {
      executeOutlinerSelect(
        {
          doc: a.doc,
          search: a.search,
          modeView,
          filter: a.filter,
          collapsedIds: a.collapsedIds,
          visibleSolids: derived.visibleSolids,
          allSolids: derived.allSolids,
          selectedRowIds: s.selectedRowIds,
          anchorRowId: s.anchorRowId,
          extra: a.extra,
          recentMultiClickRef: s.recentMultiClickRef,
          pendingOutlinerComboRef: s.pendingOutlinerComboRef,
          setPinnedComboId: s.setPinnedComboId,
          setSelectedRowIds: s.setSelectedRowIds,
          setSelectedId: a.setSelectedId,
          setAnchorRowId: s.setAnchorRowId,
          applyToViewport,
          onEditSketch: a.onEditSketch,
        },
        rowId,
        modifiers,
        isDouble,
      );
    },
    [a, applyToViewport, derived.allSolids, derived.visibleSolids, modeView, s],
  );
  return useOutlinerFinalOutput(a, s, derived, runSelect);
}
