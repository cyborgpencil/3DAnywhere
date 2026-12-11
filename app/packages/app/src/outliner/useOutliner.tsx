import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactElement,
} from 'react';
import type { NodeId, ProjectDocument } from '@3da/core';
import type { ModelSelectionRef, WorldSolidMesh } from '@3da/render';
import type { OutlinerFilter } from '../../../features/3d-view/src/outliner';
import { LazyOutlinerWorkspacePanel } from '../panels/LazyPanels';
import { loadLazyPanels } from '../panels/panelsLoader';
import type { AppRuntime } from '../runtime';
import {
  collectAncestorContainerIds,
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
  readonly onClearViewportSelection?: (() => void) | undefined;
  readonly onOpenAddPlane?: (() => void) | undefined;
  readonly onOpenAddAxis?: (() => void) | undefined;
  readonly onOpenAddPoint?: (() => void) | undefined;
  readonly onEditConstructNode?: ((nodeId: NodeId) => void) | undefined;
  readonly onSelectNodeOverride?: ((nodeId: NodeId) => boolean) | undefined;
  readonly onSketchPick?: ((sketchId: NodeId) => boolean) | undefined;
  readonly showToast?: ((text: string, tone?: 'success' | 'warn') => void) | undefined;
};

function useOutlinerUiState(doc: ProjectDocument) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<OutlinerFilter>('all');
  const [collapsedIds, setCollapsedIds] = useState<ReadonlySet<NodeId>>(() => new Set());
  const [docked, setDocked] = useState(true);
  const [floatLeft, setFloatLeft] = useState(16);
  const [floatTop, setFloatTop] = useState(60);
  const [selectedId, setSelectedId] = useState<NodeId | null>(null);
  const [menuId, setMenuId] = useState<NodeId | null>(null);
  const [renamingId, setRenamingId] = useState<NodeId | null>(null);
  const [renameValue, setRenameValue] = useState('');
  const effectiveSelectedId = selectedId !== null && doc.nodes[selectedId] ? selectedId : null;
  const toggleCollapse = useCallback((id: NodeId): void => {
    setCollapsedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }, []);
  const expandIds = useCallback((ids: ReadonlySet<NodeId>): void => {
    if (ids.size === 0) return;
    setCollapsedIds((prev) => {
      const hasAny = Array.from(ids).some((id) => prev.has(id));
      if (!hasAny) return prev;
      const next = new Set(prev);
      for (const id of ids) next.delete(id);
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
    collapsedIds,
    toggleCollapse,
    expandIds,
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
  viewportSelectedIds: readonly NodeId[],
  effectiveSelectedId: NodeId | null,
) {
  const viewportSelectedSet = useMemo(
    () => new Set<NodeId>(viewportSelectedIds),
    [viewportSelectedIds],
  );
  const primarySelectedId =
    viewportSelectedIds.length > 0
      ? (viewportSelectedIds[viewportSelectedIds.length - 1] ?? null)
      : effectiveSelectedId;
  const selectedIds = useMemo(() => {
    if (viewportSelectedSet.size > 0) return viewportSelectedSet;
    return primarySelectedId !== null ? new Set<NodeId>([primarySelectedId]) : new Set<NodeId>();
  }, [primarySelectedId, viewportSelectedSet]);
  return { primarySelectedId, selectedIds, viewportSelectedSet };
}

function useViewportOutlinerSync(args: {
  readonly runtime: AppRuntime;
  readonly doc: ProjectDocument;
  readonly open: boolean;
  readonly effectiveSelectedId: NodeId | null;
  readonly setSelectedId: (id: NodeId | null) => void;
  readonly expandIds: (ids: ReadonlySet<NodeId>) => void;
  readonly extra: OutlinerActionsExtra | undefined;
}) {
  const { runtime, doc, open, effectiveSelectedId, setSelectedId, expandIds, extra } = args;
  const pickSnapshot = useSyncExternalStore(
    runtime.pickState.subscribe,
    runtime.pickState.getSnapshot,
  );
  const [scrollVersion, setScrollVersion] = useState(0);
  const viewportSelectedIds = useMemo(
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
  const viewportSelectedKey = viewportSelectedIds.join('\n');
  const prevViewportKeyRef = useRef(viewportSelectedKey);
  const wasOpenRef = useRef(open);
  const skipNextClearRef = useRef(false);

  const handleClearViewportSelection = useCallback(() => {
    if (viewportSelectedIds.length > 0) skipNextClearRef.current = true;
    extra?.onClearViewportSelection?.();
  }, [extra, viewportSelectedIds.length]);

  useEffect(() => {
    const prevKey = prevViewportKeyRef.current;
    const prevOpen = wasOpenRef.current;
    prevViewportKeyRef.current = viewportSelectedKey;
    wasOpenRef.current = open;
    const viewportChanged = prevKey !== viewportSelectedKey;
    const justOpenedWithSelection = !prevOpen && open && viewportSelectedIds.length > 0;
    if (viewportChanged) {
      if (viewportSelectedIds.length > 0) {
        skipNextClearRef.current = false;
        setSelectedId(viewportSelectedIds[viewportSelectedIds.length - 1] ?? null);
      } else if (skipNextClearRef.current) {
        skipNextClearRef.current = false;
      } else {
        setSelectedId(null);
      }
    }
    if ((viewportChanged || justOpenedWithSelection) && viewportSelectedIds.length > 0) {
      expandIds(collectAncestorContainerIds(doc, viewportSelectedIds));
      setScrollVersion((version) => version + 1);
    }
  }, [doc, expandIds, open, setSelectedId, viewportSelectedIds, viewportSelectedKey]);

  const sets = useSelectionSets(viewportSelectedIds, effectiveSelectedId);
  return { ...sets, scrollVersion, handleClearViewportSelection };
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
      onClearViewportSelection={sync.handleClearViewportSelection}
      onEditSketch={onEditSketch}
      onOpenAddPlane={extra?.onOpenAddPlane}
      onOpenAddAxis={extra?.onOpenAddAxis}
      onOpenAddPoint={extra?.onOpenAddPoint}
      onEditConstructNode={extra?.onEditConstructNode}
      onSelectNodeOverride={extra?.onSelectNodeOverride}
      onSketchPick={extra?.onSketchPick}
      showToast={extra?.showToast}
      setSelectedId={st.setSelectedId}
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
  const st = useOutlinerUiState(doc);
  const sync = useViewportOutlinerSync({
    runtime,
    doc,
    open: st.open,
    effectiveSelectedId: st.effectiveSelectedId,
    setSelectedId: st.setSelectedId,
    expandIds: st.expandIds,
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
