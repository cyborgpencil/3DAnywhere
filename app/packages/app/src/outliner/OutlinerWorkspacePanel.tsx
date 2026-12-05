import { useMemo, type PointerEvent as ReactPointerEvent, type ReactElement } from 'react';
import type { NodeId, ProjectDocument } from '@3da/core';
import { OutlinerPanel, getFoldCreaseZone } from '@3da/ui';
import {
  buildOutlinerRows,
  setActiveComponentCommand,
  setActiveSketchCommand,
} from '../../../features/3d-view/src/outliner';
import type { AppRuntime } from '../runtime';
import { getActivePlaneFrame } from '../sketchProjection';
import { lookAtSketchFrame } from '../sketchViewCubeHandlers';
import { useModeView } from '../modeView/useModeView';
import { buildOutlinerActions } from './outlinerActions';

export type OutlinerWorkspacePanelProps = {
  readonly runtime: AppRuntime;
  readonly doc: ProjectDocument;
  readonly selectedId: NodeId | null;
  readonly search: string;
  readonly docked: boolean;
  readonly floatLeft: number;
  readonly floatTop: number;
  readonly menuId: NodeId | null;
  readonly renamingId: NodeId | null;
  readonly renameValue: string;
  readonly onBodyPick?: ((featureId: NodeId) => void) | undefined;
  readonly setSelectedId: (id: NodeId | null) => void;
  readonly setSearch: (value: string) => void;
  readonly setDocked: (value: boolean | ((current: boolean) => boolean)) => void;
  readonly setFloatLeft: (value: number) => void;
  readonly setFloatTop: (value: number) => void;
  readonly setMenuId: (id: NodeId | null) => void;
  readonly setRenamingId: (id: NodeId | null) => void;
  readonly setRenameValue: (value: string) => void;
  readonly setOpen: (value: boolean) => void;
};

function selectNode(
  runtime: AppRuntime,
  nodeId: NodeId,
  onBodyPick?: (featureId: NodeId) => void,
): void {
  const node = runtime.store.getDocument().nodes[nodeId];
  if (node?.kind === 'body' && node.sourceFeatureId && onBodyPick) {
    onBodyPick(node.sourceFeatureId);
    return;
  }
  if (node?.kind === 'component') {
    runtime.store.dispatch(setActiveComponentCommand(nodeId));
    return;
  }
  if (node?.kind === 'sketch') {
    runtime.store.dispatch(setActiveSketchCommand(nodeId));
    runtime.setLockedFace(null);
    const nextDoc = runtime.store.getDocument();
    const camera = runtime.store.getCamera();
    runtime.store.setCamera(lookAtSketchFrame(camera, nextDoc, getActivePlaneFrame(nextDoc)));
  }
}

function bindHeaderDrag(
  runtime: AppRuntime,
  docked: boolean,
  floatLeft: number,
  floatTop: number,
  setDocked: (value: boolean | ((current: boolean) => boolean)) => void,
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
    const canvasSize = runtime.getCanvasSize();
    const originLeft = docked ? Math.max(16, canvasSize.width - 86 - 276) : floatLeft;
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
      const crease = getFoldCreaseZone(canvasSize);
      const redockX = crease ? crease.right : canvasSize.width / 2;
      if (ev.clientX > redockX) {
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

/** Lazy-loaded Outliner panel wired to document tree rows and actions. */
export function OutlinerWorkspacePanel(props: OutlinerWorkspacePanelProps): ReactElement {
  const modeView = useModeView(props.runtime);
  const rows = useMemo(
    () => buildOutlinerRows(props.doc, props.search, modeView),
    [props.doc, props.search, modeView],
  );
  const actions = buildOutlinerActions({
    runtime: props.runtime,
    selectedId: props.selectedId,
    setSelectedId: props.setSelectedId,
    setMenuId: props.setMenuId,
    setRenamingId: props.setRenamingId,
    setRenameValue: props.setRenameValue,
    renameValue: props.renameValue,
    renamingId: props.renamingId,
    setOpen: props.setOpen,
    setDocked: props.setDocked,
    selectNode: (rt, id) => {
      selectNode(rt, id, props.onBodyPick);
    },
    onHeaderPointerDown: bindHeaderDrag(
      props.runtime,
      props.docked,
      props.floatLeft,
      props.floatTop,
      props.setDocked,
      props.setFloatLeft,
      props.setFloatTop,
    ),
  });
  return (
    <OutlinerPanel
      rows={rows}
      selectedId={props.selectedId}
      search={props.search}
      docked={props.docked}
      floatLeft={props.floatLeft}
      floatTop={props.floatTop}
      renamingId={props.renamingId}
      renameValue={props.renameValue}
      menuId={props.menuId}
      onSearch={props.setSearch}
      {...actions}
    />
  );
}
