import { useState, useSyncExternalStore, type ReactElement } from 'react';
import type { NodeId } from '@3da/core';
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
  readonly onSelectNodeOverride?: ((nodeId: NodeId) => boolean) | undefined;
  readonly onSketchPick?: ((sketchId: NodeId) => boolean) | undefined;
  readonly showToast?: ((text: string, tone?: 'success' | 'warn') => void) | undefined;
};

/** Owns Outliner open/dock state and renders the lazy-loaded Outliner panel when open. */
export function useOutliner(
  runtime: AppRuntime,
  onBodyPick?: (featureId: NodeId) => void,
  onEditSketch?: (sketchId: NodeId) => void,
  extra?: OutlinerActionsExtra,
): OutlinerWorkspace {
  const doc = useSyncExternalStore(runtime.store.subscribe, runtime.store.getDocument);
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState('');
  const [docked, setDocked] = useState(true);
  const [floatLeft, setFloatLeft] = useState(16);
  const [floatTop, setFloatTop] = useState(60);
  const [selectedId, setSelectedId] = useState<NodeId | null>(null);
  const effectiveSelectedId = selectedId !== null && doc.nodes[selectedId] ? selectedId : null;
  const [menuId, setMenuId] = useState<NodeId | null>(null);
  const [renamingId, setRenamingId] = useState<NodeId | null>(null);
  const [renameValue, setRenameValue] = useState('');
  const selectedSketchId =
    effectiveSelectedId !== null && doc.nodes[effectiveSelectedId]?.kind === 'sketch'
      ? effectiveSelectedId
      : null;
  const panel = open ? (
    <LazyOutlinerWorkspacePanel
      runtime={runtime}
      doc={doc}
      selectedId={effectiveSelectedId}
      search={search}
      docked={docked}
      floatLeft={floatLeft}
      floatTop={floatTop}
      menuId={menuId}
      renamingId={renamingId}
      renameValue={renameValue}
      onBodyPick={onBodyPick}
      onEditSketch={onEditSketch}
      onOpenAddPlane={extra?.onOpenAddPlane}
      onOpenAddAxis={extra?.onOpenAddAxis}
      onOpenAddPoint={extra?.onOpenAddPoint}
      onSelectNodeOverride={extra?.onSelectNodeOverride}
      onSketchPick={extra?.onSketchPick}
      showToast={extra?.showToast}
      setSelectedId={setSelectedId}
      setSearch={setSearch}
      setDocked={setDocked}
      setFloatLeft={setFloatLeft}
      setFloatTop={setFloatTop}
      setMenuId={setMenuId}
      setRenamingId={setRenamingId}
      setRenameValue={setRenameValue}
      setOpen={setOpen}
    />
  ) : null;
  return {
    open,
    selectedNodeId: effectiveSelectedId,
    selectedSketchId,
    toggle: () => {
      setOpen((value) => {
        const next = !value;
        if (next) void loadLazyPanels().catch(() => undefined);
        return next;
      });
    },
    close: () => {
      setOpen(false);
    },
    panel,
    docked,
    restore: (state) => {
      setDocked(state.docked);
      setSelectedId(state.selectedNodeId);
      setOpen(state.open);
      if (state.open) void loadLazyPanels().catch(() => undefined);
    },
  };
}
