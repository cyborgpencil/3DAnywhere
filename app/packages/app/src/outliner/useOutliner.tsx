import { useState, useSyncExternalStore, type ReactElement } from 'react';
import type { NodeId } from '@3da/core';
import type { OutlinerFilter } from '../../../features/3d-view/src/outliner';
import { LazyOutlinerWorkspacePanel } from '../panels/LazyPanels';
import { loadLazyPanels } from '../panels/panelsLoader';
import type { AppRuntime } from '../runtime';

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
  readonly onOpenAddPlane?: (() => void) | undefined;
  readonly onOpenAddAxis?: (() => void) | undefined;
  readonly onOpenAddPoint?: (() => void) | undefined;
  readonly onEditConstructNode?: ((nodeId: NodeId) => void) | undefined;
  readonly onSelectNodeOverride?: ((nodeId: NodeId) => boolean) | undefined;
  readonly onSketchPick?: ((sketchId: NodeId) => boolean) | undefined;
  readonly showToast?: ((text: string, tone?: 'success' | 'warn') => void) | undefined;
};

function useOutlinerUiState(doc: ReturnType<AppRuntime['store']['getDocument']>) {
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
  const toggleCollapse = (id: NodeId): void => {
    setCollapsedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };
  return {
    open,
    setOpen,
    search,
    setSearch,
    filter,
    setFilter,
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

/** Owns Outliner open/dock state and renders the lazy-loaded Outliner panel when open. */
export function useOutliner(
  runtime: AppRuntime,
  onBodyPick?: (featureId: NodeId) => void,
  onEditSketch?: (sketchId: NodeId) => void,
  extra?: OutlinerActionsExtra,
): OutlinerWorkspace {
  const doc = useSyncExternalStore(runtime.store.subscribe, runtime.store.getDocument);
  const st = useOutlinerUiState(doc);
  const selectedSketchId =
    st.effectiveSelectedId !== null && doc.nodes[st.effectiveSelectedId]?.kind === 'sketch'
      ? st.effectiveSelectedId
      : null;
  const panel = st.open ? (
    <LazyOutlinerWorkspacePanel
      runtime={runtime}
      doc={doc}
      selectedId={st.effectiveSelectedId}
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
  ) : null;
  return {
    open: st.open,
    selectedNodeId: st.effectiveSelectedId,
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
    panel,
    docked: st.docked,
    restore: (state) => {
      st.setDocked(state.docked);
      st.setSelectedId(state.selectedNodeId);
      st.setOpen(state.open);
      if (state.open) void loadLazyPanels().catch(() => undefined);
    },
  };
}
