import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactElement,
} from 'react';
import { type NodeId, type ProjectDocument } from '@3da/core';
import type { ModelSelectionRef, WorldSolidMesh } from '@3da/render';
import {
  collectDefaultCollapsedComboIds,
  collectOutlinerParentMap,
  type OutlinerFilter,
} from '../../../features/3d-view/src/outliner';
import { SYNTHETIC_IMAGES_FOLDER_ID } from '../images/imageConstants';
import { flushRuntimeAutosave } from '../errors/crashLogService';
import { PanelErrorBoundary } from '../errors/PanelErrorBoundary';
import { LazyOutlinerWorkspacePanel } from '../panels/LazyPanels';
import { loadLazyPanels } from '../panels/panelsLoader';
import type { AppRuntime } from '../runtime';
import { useViewportOutlinerSync } from './useOutlinerSelectionSync';

export type OutlinerWorkspace = {
  readonly open: boolean;
  readonly selectedNodeId: NodeId | null;
  readonly selectedNodeIds: readonly NodeId[];
  readonly selectedSketchId: NodeId | null;
  readonly ghostOutlineSolids: readonly WorldSolidMesh[];
  readonly ghostOutlineSketchIds: readonly NodeId[];
  readonly ghostOutlineConstructIds: readonly NodeId[];
  readonly selectedConstructIds: readonly NodeId[];
  readonly selectedImageIds: readonly NodeId[];
  readonly activeImageId: NodeId | null;
  readonly ghostOutlineImageIds: readonly NodeId[];
  readonly clearSelection: () => void;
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
  readonly allSolids?: readonly WorldSolidMesh[] | undefined;
  readonly selectedSolids?: readonly ModelSelectionRef[] | undefined;
  readonly sketchEntityIds?: readonly string[] | undefined;
  readonly viewportClearSeq?: number | undefined;
  readonly multiSelect?: boolean | undefined;
  readonly onSetSelectedSolids?:
    ((fn: (current: ModelSelectionRef[]) => ModelSelectionRef[]) => void) | undefined;
  readonly onViewportSelectBody?: ((bodyId: NodeId) => boolean) | undefined;
  readonly onViewportSelectRow?: ((rowId: NodeId) => boolean) | undefined;
  readonly onClearViewportSelection?: (() => void) | undefined;
  readonly onPickToolRow?: ((rowId: NodeId) => boolean) | undefined;
  readonly onLookAtOutliner?:
    | ((args: {
        readonly targetSolids: readonly WorldSolidMesh[];
        readonly nodeIds: readonly NodeId[];
        readonly fallbackLabel?: string | undefined;
      }) => void)
    | undefined;
  readonly onOpenAddPlane?: (() => void) | undefined;
  readonly onOpenAddAxis?: (() => void) | undefined;
  readonly onOpenAddPoint?: (() => void) | undefined;
  readonly onEditConstructNode?: ((nodeId: NodeId) => void) | undefined;
  readonly onEditFeature?: ((featureId: NodeId) => void) | undefined;
  readonly onSelectNodeOverride?: ((nodeId: NodeId) => boolean) | undefined;
  readonly onSketchPick?: ((sketchId: NodeId) => boolean) | undefined;
  readonly onChangeSketchPlane?: ((sketchId: NodeId) => void) | undefined;
  readonly showToast?: ((text: string, tone?: 'success' | 'warn') => void) | undefined;
};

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
      if (!allContainerIds.has(id) && !defaultComboIds.has(id)) seen.delete(id);
    }
    const addedCombos: NodeId[] = [];
    for (const id of defaultComboIds) {
      if (!seen.has(id)) addedCombos.push(id);
      seen.add(id);
    }
    for (const id of allContainerIds) seen.add(id);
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
      ghostOutlinedIds={sync.ghostOutlinedIds}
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
      onSelectRow={sync.handleSelectRow}
      onDoubleSelectRow={sync.handleDoubleSelectRow}
      onBeforeHideNode={sync.handleBeforeHideNode}
      onBodyPick={onBodyPick}
      onViewportSelectBody={extra?.onViewportSelectBody}
      onViewportSelectRow={extra?.onViewportSelectRow}
      onClearViewportSelection={sync.handleClearViewportSelection}
      onEditSketch={onEditSketch}
      onEditFeature={extra?.onEditFeature}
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
    search: st.search,
    filter: st.filter,
    parentMap: st.parentMap,
    collapsedIds: st.collapsedIds,
    effectiveSelectedId: st.effectiveSelectedId,
    setSelectedId: st.setSelectedId,
    onEditSketch,
    extra,
  });
  const selectedSketchId =
    sync.primarySelectedId !== null && doc.nodes[sync.primarySelectedId]?.kind === 'sketch'
      ? sync.primarySelectedId
      : null;
  const activeImageId =
    sync.primarySelectedId !== null &&
    sync.expanded.visibleImageIds.includes(sync.primarySelectedId)
      ? sync.primarySelectedId
      : (sync.expanded.visibleImageIds[sync.expanded.visibleImageIds.length - 1] ?? null);
  return {
    open: st.open,
    selectedNodeId: sync.primarySelectedId,
    selectedNodeIds: sync.selectedRowIds,
    selectedSketchId,
    ghostOutlineSolids: sync.expanded.hiddenSolids,
    ghostOutlineSketchIds: sync.expanded.hiddenSketchIds,
    ghostOutlineConstructIds: sync.expanded.hiddenConstructIds,
    selectedConstructIds: sync.expanded.visibleConstructIds,
    selectedImageIds: sync.expanded.visibleImageIds,
    activeImageId,
    ghostOutlineImageIds: sync.expanded.hiddenImageIds,
    clearSelection: sync.clearSelection,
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
    panel: st.open ? (
      <PanelErrorBoundary
        boundaryId="outliner"
        panelLabel="Outliner"
        placement="panel"
        onFlushAutosave={() => flushRuntimeAutosave(runtime)}
        onResetPanel={() => {
          st.setMenuId(null);
          st.setRenamingId(null);
        }}
      >
        {renderOutlinerPanel({ runtime, doc, st, sync, onBodyPick, onEditSketch, extra })}
      </PanelErrorBoundary>
    ) : null,
    docked: st.docked,
    restore: (state) => {
      st.setDocked(state.docked);
      st.setSelectedId(state.selectedNodeId);
      sync.handleSelectFromOutliner(state.selectedNodeId);
      st.setOpen(state.open);
      if (state.open) void loadLazyPanels().catch(() => undefined);
    },
  };
}
