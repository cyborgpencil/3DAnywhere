import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactElement,
} from 'react';
import { isContainerNode, type NodeId, type ProjectDocument } from '@3da/core';
import type { ModelSelectionRef, WorldSolidMesh } from '@3da/render';
import {
  collectDefaultCollapsedComboIds,
  collectOutlinerParentMap,
  parseBoolGroupRowId,
  parseParamGroupRowId,
  type OutlinerFilter,
} from '../../../features/3d-view/src/outliner';
import { SYNTHETIC_IMAGES_FOLDER_ID } from '../images/projectImagesFeature';
import { LazyOutlinerWorkspacePanel } from '../panels/LazyPanels';
import { loadLazyPanels } from '../panels/panelsLoader';
import type { AppRuntime } from '../runtime';
import {
  projectSelectedIdsToVisibleRows,
  resolveViewportSelectedOutlinerIds,
} from './outlinerSelectionSync';

export type OutlinerWorkspace = {
  readonly open: boolean;
  readonly selectedNodeId: NodeId | null;
  readonly selectedSketchId: NodeId | null;
  readonly toggle: () => void;
  readonly close: () => void;
  readonly panel: ReactElement | null;
  /** Workspace section (schema 2): dock state and restore setters. */
  readonly docked: boolean;
  readonly restore: (state: {
    readonly open: boolean;
    readonly docked: boolean;
    readonly selectedNodeId: NodeId | null;
  }) => void;
};

export type OutlinerActionsExtra = {
  readonly viewportSolids?: readonly WorldSolidMesh[] | undefined;
  readonly selectedSolids?: readonly ModelSelectionRef[] | undefined;
  readonly sketchEntityIds?: readonly string[] | undefined;
  readonly onViewportSelectBody?: ((bodyId: NodeId) => boolean) | undefined;
  readonly onViewportSelectRow?: ((rowId: NodeId) => boolean) | undefined;
  readonly onClearViewportSelection?: (() => void) | undefined;
  readonly onOpenAddPlane?: (() => void) | undefined;
  readonly onOpenAddAxis?: (() => void) | undefined;
  readonly onOpenAddPoint?: (() => void) | undefined;
  readonly onEditConstructNode?: ((nodeId: NodeId) => void) | undefined;
  readonly onSelectNodeOverride?: ((nodeId: NodeId) => boolean) | undefined;
  readonly onSketchPick?: ((sketchId: NodeId) => boolean) | undefined;
  readonly onChangeSketchPlane?: ((sketchId: NodeId) => void) | undefined;
  readonly showToast?: ((text: string, tone?: 'success' | 'warn') => void) | undefined;
};

function isComboRowId(doc: ProjectDocument, rowId: NodeId): boolean {
  if (parseParamGroupRowId(rowId) !== null || parseBoolGroupRowId(rowId) !== null) return true;
  const node = doc.nodes[rowId];
  return Boolean(node && isContainerNode(node));
}

function collectAllContainerIds(doc: ProjectDocument): NodeId[] {
  return Object.values(doc.nodes)
    .filter((n) => n.kind === 'folder' || n.kind === 'component' || n.kind === 'assembly')
    .map((n) => n.id);
}

function useDefaultCollapsedSync(
  doc: ProjectDocument,
  defaultComboIds: ReadonlySet<NodeId>,
  setCollapsedIds: (
    fn: ReadonlySet<NodeId> | ((prev: ReadonlySet<NodeId>) => ReadonlySet<NodeId>),
  ) => void,
): void {
  const docIdRef = useRef(doc.id);
  const seenContainersRef = useRef<Set<NodeId> | null>(null);
  if (seenContainersRef.current === null) {
    seenContainersRef.current = new Set([...defaultComboIds, ...collectAllContainerIds(doc)]);
  }
  useEffect(() => {
    const allContainerIds = new Set(collectAllContainerIds(doc));
    if (docIdRef.current !== doc.id) {
      docIdRef.current = doc.id;
      seenContainersRef.current = new Set([...defaultComboIds, ...allContainerIds]);
      setCollapsedIds(new Set(defaultComboIds));
      return;
    }
    const seen = seenContainersRef.current ?? new Set<NodeId>();
    for (const id of [...seen]) {
      if (!allContainerIds.has(id) && !defaultComboIds.has(id)) {
        seen.delete(id);
      }
    }
    const addedCombos: NodeId[] = [];
    for (const id of defaultComboIds) {
      if (!seen.has(id)) {
        addedCombos.push(id);
      }
      seen.add(id);
    }
    for (const id of allContainerIds) {
      seen.add(id);
    }
    seenContainersRef.current = seen;
    if (addedCombos.length > 0) {
      setCollapsedIds((prev) => {
        const next = new Set(prev);
        for (const id of addedCombos) next.add(id);
        return next;
      });
    }
  }, [doc, defaultComboIds, setCollapsedIds]);
}

function useOutlinerUiState(doc: ProjectDocument, solids: readonly WorldSolidMesh[] | undefined) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<OutlinerFilter>('all');
  const parentMap = useMemo(() => collectOutlinerParentMap(doc, solids), [doc, solids]);
  const defaultComboIds = useMemo(
    () => collectDefaultCollapsedComboIds(doc, solids),
    [doc, solids],
  );
  const [collapsedIds, setCollapsedIds] = useState<ReadonlySet<NodeId>>(() =>
    collectDefaultCollapsedComboIds(doc, solids),
  );
  useDefaultCollapsedSync(doc, defaultComboIds, setCollapsedIds);

  const [docked, setDocked] = useState(true);
  const [floatLeft, setFloatLeft] = useState(16);
  const [floatTop, setFloatTop] = useState(60);
  const [selectedId, setSelectedId] = useState<NodeId | null>(null);
  const [menuId, setMenuId] = useState<NodeId | null>(null);
  const [renamingId, setRenamingId] = useState<NodeId | null>(null);
  const [renameValue, setRenameValue] = useState('');
  const effectiveSelectedId =
    selectedId !== null && (parentMap.has(selectedId) || selectedId === SYNTHETIC_IMAGES_FOLDER_ID)
      ? selectedId
      : null;
  const toggleCollapse = useCallback((id: NodeId): void => {
    setCollapsedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }, []);
  return {
    open,
    setOpen,
    search,
    setSearch,
    filter,
    setFilter,
    parentMap,
    collapsedIds,
    toggleCollapse,
    docked,
    setDocked,
    floatLeft,
    setFloatLeft,
    floatTop,
    setFloatTop,
    effectiveSelectedId,
    setSelectedId,
    menuId,
    setMenuId,
    renamingId,
    setRenamingId,
    renameValue,
    setRenameValue,
  };
}

function useSelectionSets(
  visibleViewportSelectedIds: readonly NodeId[],
  effectiveSelectedId: NodeId | null,
  pinnedComboId: NodeId | null,
) {
  const viewportSelectedSet = useMemo(() => {
    if (pinnedComboId !== null && visibleViewportSelectedIds.length > 0) {
      return new Set<NodeId>([pinnedComboId]);
    }
    return new Set<NodeId>(visibleViewportSelectedIds);
  }, [pinnedComboId, visibleViewportSelectedIds]);
  const primarySelectedId =
    pinnedComboId !== null && visibleViewportSelectedIds.length > 0
      ? pinnedComboId
      : visibleViewportSelectedIds.length > 0
        ? (visibleViewportSelectedIds[visibleViewportSelectedIds.length - 1] ?? null)
        : effectiveSelectedId;
  const selectedIds = useMemo(() => {
    if (viewportSelectedSet.size > 0) return viewportSelectedSet;
    return primarySelectedId !== null ? new Set<NodeId>([primarySelectedId]) : new Set<NodeId>();
  }, [primarySelectedId, viewportSelectedSet]);
  return { primarySelectedId, selectedIds, viewportSelectedSet };
}

function useSelectionSyncEffect(args: {
  readonly open: boolean;
  readonly parentMap: ReadonlyMap<NodeId, NodeId | null>;
  readonly rawCount: number;
  readonly visibleViewportSelectedIds: readonly NodeId[];
  readonly viewportSelectedKey: string;
  readonly pendingOutlinerComboRef: { current: NodeId | null };
  readonly skipNextClearRef: { current: boolean };
  readonly setPinnedComboId: (id: NodeId | null) => void;
  readonly setSelectedId: (id: NodeId | null) => void;
  readonly setScrollVersion: (fn: (v: number) => number) => void;
}): void {
  const {
    open,
    parentMap,
    rawCount,
    visibleViewportSelectedIds,
    viewportSelectedKey,
    pendingOutlinerComboRef,
    skipNextClearRef,
    setPinnedComboId,
    setSelectedId,
    setScrollVersion,
  } = args;
  const prevViewportKeyRef = useRef(viewportSelectedKey);
  const wasOpenRef = useRef(open);
  useEffect(() => {
    const prevKey = prevViewportKeyRef.current;
    const prevOpen = wasOpenRef.current;
    prevViewportKeyRef.current = viewportSelectedKey;
    wasOpenRef.current = open;
    const viewportChanged = prevKey !== viewportSelectedKey;
    const justOpenedWithSelection = !prevOpen && open && visibleViewportSelectedIds.length > 0;
    if (viewportChanged) {
      const pendingCombo = pendingOutlinerComboRef.current;
      pendingOutlinerComboRef.current = null;
      if (rawCount > 0) {
        skipNextClearRef.current = false;
        if (pendingCombo && parentMap.has(pendingCombo)) {
          setPinnedComboId(pendingCombo);
          setSelectedId(pendingCombo);
        } else {
          setPinnedComboId(null);
          setSelectedId(visibleViewportSelectedIds[visibleViewportSelectedIds.length - 1] ?? null);
        }
      } else if (skipNextClearRef.current) {
        skipNextClearRef.current = false;
        setPinnedComboId(null);
      } else {
        setPinnedComboId(null);
        setSelectedId(null);
      }
    }
    if ((viewportChanged || justOpenedWithSelection) && visibleViewportSelectedIds.length > 0) {
      setScrollVersion((version) => version + 1);
    }
  }, [
    open,
    parentMap,
    pendingOutlinerComboRef,
    rawCount,
    setPinnedComboId,
    setScrollVersion,
    setSelectedId,
    skipNextClearRef,
    viewportSelectedKey,
    visibleViewportSelectedIds,
  ]);
}

function useViewportOutlinerSync(args: {
  readonly runtime: AppRuntime;
  readonly doc: ProjectDocument;
  readonly open: boolean;
  readonly parentMap: ReadonlyMap<NodeId, NodeId | null>;
  readonly collapsedIds: ReadonlySet<NodeId>;
  readonly effectiveSelectedId: NodeId | null;
  readonly setSelectedId: (id: NodeId | null) => void;
  readonly extra: OutlinerActionsExtra | undefined;
}) {
  const { runtime, doc, open, parentMap, collapsedIds, effectiveSelectedId, setSelectedId, extra } =
    args;
  const pickSnapshot = useSyncExternalStore(
    runtime.pickState.subscribe,
    runtime.pickState.getSnapshot,
  );
  const [scrollVersion, setScrollVersion] = useState(0);
  const [pinnedComboId, setPinnedComboId] = useState<NodeId | null>(null);
  const pendingOutlinerComboRef = useRef<NodeId | null>(null);
  const skipNextClearRef = useRef(false);

  const rawViewportSelectedIds = useMemo(
    () =>
      resolveViewportSelectedOutlinerIds({
        doc,
        solids: extra?.viewportSolids ?? [],
        selectedSolids: extra?.selectedSolids ?? [],
        pickedSketchIds: pickSnapshot.pickedSketchIds,
        sketchEntityIds: extra?.sketchEntityIds,
      }),
    [
      doc,
      extra?.viewportSolids,
      extra?.selectedSolids,
      pickSnapshot.pickedSketchIds,
      extra?.sketchEntityIds,
    ],
  );
  const visibleViewportSelectedIds = useMemo(
    () => projectSelectedIdsToVisibleRows(parentMap, collapsedIds, rawViewportSelectedIds),
    [collapsedIds, parentMap, rawViewportSelectedIds],
  );
  const viewportSelectedKey = rawViewportSelectedIds.join('\n');

  const handleSelectFromOutliner = useCallback(
    (id: NodeId | null) => {
      if (id !== null && isComboRowId(doc, id)) {
        pendingOutlinerComboRef.current = id;
        setPinnedComboId(id);
      } else {
        pendingOutlinerComboRef.current = null;
        setPinnedComboId(null);
      }
      setSelectedId(id);
    },
    [doc, setSelectedId],
  );

  const handleClearViewportSelection = useCallback(() => {
    if (rawViewportSelectedIds.length > 0) skipNextClearRef.current = true;
    extra?.onClearViewportSelection?.();
  }, [extra, rawViewportSelectedIds.length]);

  useSelectionSyncEffect({
    open,
    parentMap,
    rawCount: rawViewportSelectedIds.length,
    visibleViewportSelectedIds,
    viewportSelectedKey,
    pendingOutlinerComboRef,
    skipNextClearRef,
    setPinnedComboId,
    setSelectedId,
    setScrollVersion,
  });

  const effectivePinnedComboId =
    pinnedComboId !== null && parentMap.has(pinnedComboId) ? pinnedComboId : null;
  const sets = useSelectionSets(
    visibleViewportSelectedIds,
    effectiveSelectedId,
    effectivePinnedComboId,
  );
  return { ...sets, scrollVersion, handleSelectFromOutliner, handleClearViewportSelection };
}

function renderOutlinerPanel(args: {
  readonly runtime: AppRuntime;
  readonly doc: ProjectDocument;
  readonly st: ReturnType<typeof useOutlinerUiState>;
  readonly sync: ReturnType<typeof useViewportOutlinerSync>;
  readonly onBodyPick: ((featureId: NodeId) => void) | undefined;
  readonly onEditSketch: ((sketchId: NodeId) => void) | undefined;
  readonly extra: OutlinerActionsExtra | undefined;
}): ReactElement | null {
  const { runtime, doc, st, sync, onBodyPick, onEditSketch, extra } = args;
  if (!st.open) return null;
  return (
    <LazyOutlinerWorkspacePanel
      runtime={runtime}
      doc={doc}
      viewportSolids={extra?.viewportSolids}
      selectedId={sync.primarySelectedId}
      selectedIds={sync.selectedIds}
      viewportSelectedIds={sync.viewportSelectedSet}
      scrollToId={sync.primarySelectedId}
      scrollVersion={sync.scrollVersion}
      search={st.search}
      filter={st.filter}
      collapsedIds={st.collapsedIds}
      docked={st.docked}
      floatLeft={st.floatLeft}
      floatTop={st.floatTop}
      menuId={st.menuId}
      renamingId={st.renamingId}
      renameValue={st.renameValue}
      onBodyPick={onBodyPick}
      onViewportSelectBody={extra?.onViewportSelectBody}
      onViewportSelectRow={extra?.onViewportSelectRow}
      onClearViewportSelection={sync.handleClearViewportSelection}
      onEditSketch={onEditSketch}
      onChangeSketchPlane={extra?.onChangeSketchPlane}
      onOpenAddPlane={extra?.onOpenAddPlane}
      onOpenAddAxis={extra?.onOpenAddAxis}
      onOpenAddPoint={extra?.onOpenAddPoint}
      onEditConstructNode={extra?.onEditConstructNode}
      onSelectNodeOverride={extra?.onSelectNodeOverride}
      onSketchPick={extra?.onSketchPick}
      showToast={extra?.showToast}
      setSelectedId={sync.handleSelectFromOutliner}
      setSearch={st.setSearch}
      setFilter={st.setFilter}
      onToggleCollapse={st.toggleCollapse}
      setDocked={st.setDocked}
      setFloatLeft={st.setFloatLeft}
      setFloatTop={st.setFloatTop}
      setMenuId={st.setMenuId}
      setRenamingId={st.setRenamingId}
      setRenameValue={st.setRenameValue}
      setOpen={st.setOpen}
    />
  );
}

/** Owns Outliner open/dock state and renders the lazy-loaded Outliner panel when open. */
export function useOutliner(
  runtime: AppRuntime,
  onBodyPick?: (featureId: NodeId) => void,
  onEditSketch?: (sketchId: NodeId) => void,
  extra?: OutlinerActionsExtra,
): OutlinerWorkspace {
  const doc = useSyncExternalStore(runtime.store.subscribe, runtime.store.getDocument);
  const st = useOutlinerUiState(doc, extra?.viewportSolids);
  const sync = useViewportOutlinerSync({
    runtime,
    doc,
    open: st.open,
    parentMap: st.parentMap,
    collapsedIds: st.collapsedIds,
    effectiveSelectedId: st.effectiveSelectedId,
    setSelectedId: st.setSelectedId,
    extra,
  });
  const selectedSketchId =
    sync.primarySelectedId !== null && doc.nodes[sync.primarySelectedId]?.kind === 'sketch'
      ? sync.primarySelectedId
      : null;
  return {
    open: st.open,
    selectedNodeId: sync.primarySelectedId,
    selectedSketchId,
    toggle: () => {
      st.setOpen((value) => {
        const next = !value;
        if (next) void loadLazyPanels().catch(() => undefined);
        return next;
      });
    },
    close: () => {
      st.setOpen(false);
    },
    panel: renderOutlinerPanel({ runtime, doc, st, sync, onBodyPick, onEditSketch, extra }),
    docked: st.docked,
    restore: (state) => {
      st.setDocked(state.docked);
      st.setSelectedId(state.selectedNodeId);
      st.setOpen(state.open);
      if (state.open) void loadLazyPanels().catch(() => undefined);
    },
  };
}
