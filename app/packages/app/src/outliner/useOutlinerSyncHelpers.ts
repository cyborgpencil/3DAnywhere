import { useEffect, useMemo, useRef } from 'react';
import { isContainerNode, type NodeId, type ProjectDocument } from '@3da/core';
import type { ModelSelectionRef, WorldSolidMesh } from '@3da/render';
import type { OutlinerFilter, OutlinerSelectModifiers } from '@3da/ui';
import {
  buildOutlinerRows,
  isNodeShown,
  parseBoolGroupRowId,
  parseParamGroupRowId,
  setActiveComponentCommand,
  setActiveSketchCommand,
} from '../../../features/3d-view/src/outliner';
import { sketchSelectionRef } from '../model/partSketchInput';
import type { AppRuntime } from '../runtime';
import {
  findSolidsForOutlinerRow,
  type expandOutlinerRowTargets,
  projectSelectedIdsToVisibleRows,
} from './outlinerSelectionSync';
import type { OutlinerActionsExtra } from './useOutliner';

export function isComboRowId(doc: ProjectDocument, rowId: NodeId): boolean {
  if (parseParamGroupRowId(rowId) !== null || parseBoolGroupRowId(rowId) !== null) return true;
  const node = doc.nodes[rowId];
  return Boolean(node && isContainerNode(node));
}

export function collectRowSubtreeIds(
  parentMap: ReadonlyMap<NodeId, NodeId | null>,
  rootId: NodeId,
): Set<NodeId> {
  const childrenMap = new Map<NodeId, NodeId[]>();
  for (const [id, pid] of parentMap) {
    if (!pid) continue;
    const list = childrenMap.get(pid) ?? [];
    list.push(id);
    childrenMap.set(pid, list);
  }
  const out = new Set<NodeId>();
  const stack = [rootId];
  while (stack.length > 0) {
    const cur = stack.pop();
    if (!cur || out.has(cur)) continue;
    out.add(cur);
    for (const kid of childrenMap.get(cur) ?? []) stack.push(kid);
  }
  return out;
}

export function useSelectionSets(args: {
  readonly parentMap: ReadonlyMap<NodeId, NodeId | null>;
  readonly collapsedIds: ReadonlySet<NodeId>;
  readonly visibleViewportSelectedIds: readonly NodeId[];
  readonly selectedRowIds: readonly NodeId[];
  readonly expandedRowIds: readonly NodeId[];
  readonly hiddenRowIds: readonly NodeId[];
  readonly effectiveSelectedId: NodeId | null;
  readonly pinnedComboId: NodeId | null;
}) {
  const {
    parentMap,
    collapsedIds,
    visibleViewportSelectedIds,
    selectedRowIds,
    expandedRowIds,
    hiddenRowIds,
    effectiveSelectedId,
    pinnedComboId,
  } = args;
  const projectedExpandedIds = useMemo(
    () => projectSelectedIdsToVisibleRows(parentMap, collapsedIds, expandedRowIds),
    [collapsedIds, expandedRowIds, parentMap],
  );
  const ghostOutlinedIds = useMemo(
    () => new Set<NodeId>(projectSelectedIdsToVisibleRows(parentMap, collapsedIds, hiddenRowIds)),
    [collapsedIds, hiddenRowIds, parentMap],
  );
  const viewportSelectedSet = useMemo(() => {
    if (pinnedComboId !== null && visibleViewportSelectedIds.length > 0) {
      return new Set<NodeId>([pinnedComboId]);
    }
    const merged = new Set<NodeId>(visibleViewportSelectedIds);
    for (const id of projectedExpandedIds) if (selectedRowIds.length > 0) merged.add(id);
    return merged;
  }, [pinnedComboId, projectedExpandedIds, selectedRowIds.length, visibleViewportSelectedIds]);
  const primarySelectedId =
    pinnedComboId !== null && visibleViewportSelectedIds.length > 0
      ? pinnedComboId
      : visibleViewportSelectedIds.length > 0
        ? (visibleViewportSelectedIds[visibleViewportSelectedIds.length - 1] ?? null)
        : (selectedRowIds[selectedRowIds.length - 1] ?? effectiveSelectedId);
  const selectedIds = useMemo(() => {
    const set = new Set<NodeId>(projectedExpandedIds);
    for (const id of viewportSelectedSet) set.add(id);
    if (set.size > 0) return set;
    return primarySelectedId !== null ? new Set<NodeId>([primarySelectedId]) : new Set<NodeId>();
  }, [primarySelectedId, projectedExpandedIds, viewportSelectedSet]);
  return { primarySelectedId, selectedIds, viewportSelectedSet, ghostOutlinedIds };
}

export type SyncEffectArgs = {
  readonly open: boolean;
  readonly parentMap: ReadonlyMap<NodeId, NodeId | null>;
  readonly rawCount: number;
  readonly rawViewportSelectedIds: readonly NodeId[];
  readonly visibleViewportSelectedIds: readonly NodeId[];
  readonly viewportSelectedKey: string;
  readonly viewportClearSeq: number;
  readonly pendingOutlinerComboRef: { current: NodeId | null };
  readonly skipNextClearRef: { current: boolean };
  readonly skipNextViewportSyncRef: { current: boolean };
  readonly setPinnedComboId: (id: NodeId | null) => void;
  readonly setSelectedId: (id: NodeId | null) => void;
  readonly setSelectedRowIds: (ids: readonly NodeId[]) => void;
  readonly setAnchorRowId: (id: NodeId | null) => void;
  readonly setScrollVersion: (fn: (v: number) => number) => void;
};

function applySyncSelectionTransition(a: SyncEffectArgs): void {
  if (a.skipNextViewportSyncRef.current) {
    a.skipNextViewportSyncRef.current = false;
    return;
  }
  const pendingCombo = a.pendingOutlinerComboRef.current;
  a.pendingOutlinerComboRef.current = null;
  if (a.rawCount > 0) {
    a.skipNextClearRef.current = false;
    if (pendingCombo && a.parentMap.has(pendingCombo)) {
      a.setPinnedComboId(pendingCombo);
      a.setSelectedId(pendingCombo);
      a.setSelectedRowIds([pendingCombo]);
      a.setAnchorRowId(pendingCombo);
      return;
    }
    a.setPinnedComboId(null);
    a.setSelectedId(a.visibleViewportSelectedIds[a.visibleViewportSelectedIds.length - 1] ?? null);
    a.setSelectedRowIds([...a.rawViewportSelectedIds]);
    a.setAnchorRowId(a.rawViewportSelectedIds[a.rawViewportSelectedIds.length - 1] ?? null);
    return;
  }
  if (a.skipNextClearRef.current) {
    a.skipNextClearRef.current = false;
    a.setPinnedComboId(null);
    return;
  }
  a.setPinnedComboId(null);
  a.setSelectedId(null);
  a.setSelectedRowIds([]);
  a.setAnchorRowId(null);
}

export function useSelectionSyncEffect(a: SyncEffectArgs): void {
  const prevViewportKeyRef = useRef(a.viewportSelectedKey);
  const prevClearSeqRef = useRef(a.viewportClearSeq);
  const wasOpenRef = useRef(a.open);
  useEffect(() => {
    const viewportChanged = prevViewportKeyRef.current !== a.viewportSelectedKey;
    const clearedExplicitly = prevClearSeqRef.current !== a.viewportClearSeq;
    const justOpened = !wasOpenRef.current && a.open && a.visibleViewportSelectedIds.length > 0;
    prevViewportKeyRef.current = a.viewportSelectedKey;
    prevClearSeqRef.current = a.viewportClearSeq;
    wasOpenRef.current = a.open;
    if (clearedExplicitly) {
      a.skipNextViewportSyncRef.current = false;
      a.skipNextClearRef.current = false;
      a.pendingOutlinerComboRef.current = null;
      a.setPinnedComboId(null);
      a.setSelectedId(null);
      a.setSelectedRowIds([]);
      a.setAnchorRowId(null);
    } else if (viewportChanged) {
      applySyncSelectionTransition(a);
    }
    if ((viewportChanged || justOpened) && a.visibleViewportSelectedIds.length > 0) {
      a.setScrollVersion((version) => version + 1);
    }
  });
}

export type RecentMultiClick = {
  readonly prevRowIds: readonly NodeId[];
  readonly rowId: NodeId;
  readonly timeMs: number;
};

export function resolveNextOutlinerRowIds(args: {
  readonly doc: ProjectDocument;
  readonly search: string;
  readonly modeView: ReturnType<AppRuntime['modeView']['getSnapshot']>;
  readonly filter: OutlinerFilter;
  readonly collapsedIds: ReadonlySet<NodeId>;
  readonly visibleSolids: readonly WorldSolidMesh[];
  readonly selectedRowIds: readonly NodeId[];
  readonly anchorRowId: NodeId | null;
  readonly multiSelect: boolean | undefined;
  readonly recentMultiClickRef: { current: RecentMultiClick | null };
  readonly rowId: NodeId;
  readonly modifiers: OutlinerSelectModifiers | undefined;
  readonly isDouble: boolean;
}): readonly NodeId[] {
  const { rowId, modifiers, isDouble, selectedRowIds, recentMultiClickRef } = args;
  if (isDouble && !modifiers?.additive && !modifiers?.range) {
    const recent = recentMultiClickRef.current;
    recentMultiClickRef.current = null;
    if (recent && recent.rowId === rowId && Date.now() - recent.timeMs <= 450) {
      return recent.prevRowIds;
    }
    if (selectedRowIds.length > 1 && selectedRowIds.includes(rowId)) return selectedRowIds;
  }
  if (modifiers?.range && args.anchorRowId) {
    const rows = buildOutlinerRows(
      args.doc,
      args.search,
      args.modeView,
      args.filter,
      args.collapsedIds,
      args.visibleSolids,
    );
    const ids = rows.map((r) => r.id);
    const aIdx = ids.indexOf(args.anchorRowId);
    const bIdx = ids.indexOf(rowId);
    if (aIdx >= 0 && bIdx >= 0) return ids.slice(Math.min(aIdx, bIdx), Math.max(aIdx, bIdx) + 1);
  }
  if (modifiers?.additive || args.multiSelect) {
    if (isDouble)
      return selectedRowIds.includes(rowId) ? selectedRowIds : [...selectedRowIds, rowId];
    return selectedRowIds.includes(rowId)
      ? selectedRowIds.filter((id) => id !== rowId)
      : [...selectedRowIds, rowId];
  }
  if (!isDouble && selectedRowIds.length > 1 && selectedRowIds.includes(rowId)) {
    recentMultiClickRef.current = { prevRowIds: [...selectedRowIds], rowId, timeMs: Date.now() };
  } else if (!(
    !isDouble &&
    recentMultiClickRef.current?.rowId === rowId &&
    Date.now() - recentMultiClickRef.current.timeMs <= 450
  )) {
    recentMultiClickRef.current = null;
  }
  return [rowId];
}

export function syncViewportForExpandedRows(args: {
  readonly runtime: AppRuntime;
  readonly doc: ProjectDocument;
  readonly extra: OutlinerActionsExtra | undefined;
  readonly rawViewportCount: number;
  readonly skipNextViewportSyncRef: { current: boolean };
  readonly nextExpanded: ReturnType<typeof expandOutlinerRowTargets>;
  readonly nextRowIds: readonly NodeId[];
  readonly primaryId: NodeId | null;
}): void {
  const { runtime, doc, extra, nextExpanded, nextRowIds, primaryId } = args;
  const primaryHandles =
    primaryId !== null
      ? new Set(
          findSolidsForOutlinerRow(doc, nextExpanded.visibleSolids, primaryId).map(
            (s) => s.handleId,
          ),
        )
      : null;
  const orderedSolids =
    primaryHandles &&
    primaryHandles.size > 0 &&
    primaryHandles.size < nextExpanded.visibleSolids.length
      ? [
          ...nextExpanded.visibleSolids.filter((s) => !primaryHandles.has(s.handleId)),
          ...nextExpanded.visibleSolids.filter((s) => primaryHandles.has(s.handleId)),
        ]
      : nextExpanded.visibleSolids;
  const refs: ModelSelectionRef[] = orderedSolids.map((s) => ({
    kind: 'body',
    handleId: s.handleId,
  }));
  if (doc.activeSketchId === null) {
    for (const sid of nextExpanded.visibleSketchIds) refs.push(sketchSelectionRef(sid));
  }
  const prevRefs = extra?.selectedSolids ?? [];
  const refsChanged =
    refs.length !== prevRefs.length ||
    (refs.length === 0 && args.rawViewportCount > 0) ||
    refs.some((r, i) => {
      const prev = prevRefs[i];
      return !prev || prev.kind !== r.kind || prev.handleId !== r.handleId;
    });
  if (refsChanged) args.skipNextViewportSyncRef.current = true;
  if (refs.length > 0) {
    if (extra?.onSetSelectedSolids) extra.onSetSelectedSolids(() => refs);
    else if (primaryId) extra?.onViewportSelectRow?.(primaryId);
    runtime.pickState.clearPicked();
    for (const sid of nextExpanded.visibleSketchIds) runtime.pickState.pickSketch(sid, 'add');
  } else {
    extra?.onClearViewportSelection?.();
  }
  if (nextRowIds.length === 1 && primaryId) {
    const node = doc.nodes[primaryId];
    if (node?.kind === 'component')
      runtime.store.applyTransient(setActiveComponentCommand(primaryId));
    else if (
      node?.kind === 'sketch' &&
      doc.activeSketchId !== null &&
      isNodeShown(doc, primaryId)
    ) {
      runtime.store.applyTransient(setActiveSketchCommand(primaryId));
      runtime.setLockedFace(null);
    }
  }
}

export function useHiddenPromotionEffect(
  expanded: ReturnType<typeof expandOutlinerRowTargets>,
  selectedRowIds: readonly NodeId[],
  applyToViewport: (
    nextExpanded: ReturnType<typeof expandOutlinerRowTargets>,
    nextRowIds: readonly NodeId[],
    primaryId: NodeId | null,
  ) => void,
): void {
  const prevHiddenRowsRef = useRef<Set<NodeId>>(new Set());
  useEffect(() => {
    const prevHidden = prevHiddenRowsRef.current;
    const currentHidden = new Set(expanded.hiddenRowIds);
    prevHiddenRowsRef.current = currentHidden;
    if (selectedRowIds.length === 0 || prevHidden.size === 0) return;
    for (const id of prevHidden) {
      if (!currentHidden.has(id) && expanded.expandedRowIds.includes(id)) {
        applyToViewport(
          expanded,
          selectedRowIds,
          selectedRowIds[selectedRowIds.length - 1] ?? null,
        );
        break;
      }
    }
  }, [applyToViewport, expanded, selectedRowIds]);
}
