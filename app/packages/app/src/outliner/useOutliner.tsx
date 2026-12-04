import {
  useMemo,
  useState,
  useSyncExternalStore,
  type PointerEvent as ReactPointerEvent,
  type ReactElement,
} from 'react';
import { LazyOutlinerPanel } from '../panels/LazyPanels';
import { lookAtPlaneFrame } from '../../../features/view-cube/src/index';
import {
  buildOutlinerRows,
  setActiveComponentCommand,
  setActiveSketchCommand,
} from '../../../features/3d-view/src/outliner';
import { buildOutlinerActions } from './outlinerActions';
import type { AppRuntime } from '../runtime';
import { getActivePlaneFrame } from '../sketchProjection';
import type { NodeId } from '@3da/core';

const FOLD_X = 376;

export type OutlinerWorkspace = {
  readonly open: boolean;
  readonly selectedNodeId: NodeId | null;
  readonly selectedSketchId: NodeId | null;
  readonly toggle: () => void;
  readonly close: () => void;
  readonly panel: ReactElement | null;
};

function selectNode(runtime: AppRuntime, nodeId: NodeId): void {
  const node = runtime.store.getDocument().nodes[nodeId];
  if (node?.kind === 'component') {
    runtime.store.dispatch(setActiveComponentCommand(nodeId));
    return;
  }
  if (node?.kind === 'sketch') {
    runtime.store.dispatch(setActiveSketchCommand(nodeId));
    runtime.setLockedFace(null);
    const camera = runtime.store.getCamera();
    runtime.store.setCamera(
      lookAtPlaneFrame(camera, getActivePlaneFrame(runtime.store.getDocument())),
    );
  }
}

function bindHeaderDrag(
  runtime: AppRuntime,
  docked: boolean,
  floatLeft: number,
  floatTop: number,
  setDocked: (value: boolean) => void,
  setFloatLeft: (value: number) => void,
  setFloatTop: (value: number) => void,
): (event: ReactPointerEvent<HTMLDivElement>) => void {
  return (event) => {
    if (event.button !== 0) {
      return;
    }
    event.preventDefault();
    const startX = event.clientX;
    const startY = event.clientY;
    const canvasWidth = runtime.getCanvasSize().width;
    const originLeft = docked ? Math.max(16, canvasWidth - 86 - 276) : floatLeft;
    const originTop = docked ? 56 : floatTop;
    const cleanup = (): void => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('keydown', onKeyDown, true);
    };
    const move = (ev: PointerEvent): void => {
      setDocked(false);
      setFloatLeft(Math.max(0, originLeft + ev.clientX - startX));
      setFloatTop(Math.max(0, originTop + ev.clientY - startY));
    };
    const up = (ev: PointerEvent): void => {
      cleanup();
      if (ev.clientX > FOLD_X) {
        setDocked(true);
      }
    };
    const onKeyDown = (ev: KeyboardEvent): void => {
      if (ev.key !== 'Escape') return;
      ev.preventDefault();
      ev.stopPropagation();
      cleanup();
      setDocked(docked);
      setFloatLeft(floatLeft);
      setFloatTop(floatTop);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('keydown', onKeyDown, true);
  };
}

/** Owns Outliner open/dock state and maps tree actions onto the document store. */
export function useOutliner(runtime: AppRuntime): OutlinerWorkspace {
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
  const rows = useMemo(() => buildOutlinerRows(doc, search), [doc, search]);
  const actions = buildOutlinerActions({
    runtime,
    selectedId: effectiveSelectedId,
    setSelectedId,
    setMenuId,
    setRenamingId,
    setRenameValue,
    renameValue,
    renamingId,
    setOpen,
    setDocked,
    selectNode,
    onHeaderPointerDown: bindHeaderDrag(
      runtime,
      docked,
      floatLeft,
      floatTop,
      setDocked,
      setFloatLeft,
      setFloatTop,
    ),
  });
  const selectedSketchId =
    effectiveSelectedId !== null && doc.nodes[effectiveSelectedId]?.kind === 'sketch'
      ? effectiveSelectedId
      : null;
  const panel = open ? (
    <LazyOutlinerPanel
      rows={rows}
      selectedId={effectiveSelectedId}
      search={search}
      docked={docked}
      floatLeft={floatLeft}
      floatTop={floatTop}
      renamingId={renamingId}
      renameValue={renameValue}
      menuId={menuId}
      onSearch={setSearch}
      {...actions}
    />
  ) : null;
  return {
    open,
    selectedNodeId: effectiveSelectedId,
    selectedSketchId,
    toggle: () => {
      setOpen((value) => !value);
    },
    close: () => {
      setOpen(false);
    },
    panel,
  };
}
