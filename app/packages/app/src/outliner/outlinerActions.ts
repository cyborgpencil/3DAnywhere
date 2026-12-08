import { ensureImagesFolderCommand, type NodeId, type ProjectDocument } from '@3da/core';
import type { OutlinerPanelProps } from '@3da/ui';
import { SYNTHETIC_IMAGES_FOLDER_ID } from '../images/projectImagesFeature';
import type { AppRuntime } from '../runtime';
import {
  addFolder,
  deleteSketchConstraintCommand,
  duplicateNodeCommand,
  isolateNode,
  moveNode,
  removeNodeCommand,
  renameNodeCommand,
  reparentNodeCommand,
  setActiveComponentCommand,
  setNodeLockedCommand,
  setNodeVisibilityCommand,
  showAllNodes,
} from '../../../features/3d-view/src/outliner';
import type { PointerEvent as ReactPointerEvent } from 'react';

export type OutlinerActionState = {
  readonly runtime: AppRuntime;
  readonly selectedId: NodeId | null;
  readonly setSelectedId: (id: NodeId | null) => void;
  readonly setMenuId: (id: NodeId | null) => void;
  readonly setRenamingId: (id: NodeId | null) => void;
  readonly setRenameValue: (value: string) => void;
  readonly renameValue: string;
  readonly renamingId: NodeId | null;
  readonly setOpen: (value: boolean) => void;
  readonly setDocked: (value: boolean | ((current: boolean) => boolean)) => void;
  readonly selectNode: (runtime: AppRuntime, id: NodeId) => void;
  readonly onOpenNewComponent: (parentId: NodeId) => void;
  readonly onOpenAddPlane?: (() => void) | undefined;
  readonly onOpenAddAxis?: (() => void) | undefined;
  readonly onOpenAddPoint?: (() => void) | undefined;
  readonly showToast?: ((text: string, tone?: 'success' | 'warn') => void) | undefined;
  readonly onHeaderPointerDown: (event: ReactPointerEvent<HTMLDivElement>) => void;
};

function commitRename(state: OutlinerActionState): void {
  if (state.renamingId !== null && state.renameValue.trim().length > 0) {
    state.runtime.store.dispatch(renameNodeCommand(state.renamingId, state.renameValue.trim()));
  }
  state.setRenamingId(null);
}

function toggleFlag(
  runtime: AppRuntime,
  id: NodeId,
  key: 'visible' | 'locked',
  dispatch: (id: NodeId, value: boolean) => void,
): void {
  const node = runtime.store.getDocument().nodes[id];
  if (node) {
    dispatch(id, !node[key]);
  }
}

type OutlinerActions = Pick<
  OutlinerPanelProps,
  | 'onSelect'
  | 'onToggleVisible'
  | 'onToggleLock'
  | 'onToggleMenu'
  | 'onIsolate'
  | 'onStartRename'
  | 'onRenameValue'
  | 'onCommitRename'
  | 'onDuplicate'
  | 'onDelete'
  | 'onMove'
  | 'onDeleteConstraint'
  | 'onAddFolder'
  | 'onAddComponent'
  | 'onOpenNewComponent'
  | 'onActivateComponent'
  | 'onReparent'
  | 'onOpenAddPlane'
  | 'onOpenAddAxis'
  | 'onOpenAddPoint'
  | 'onShowAll'
  | 'onClose'
  | 'onToggleDock'
  | 'onHeaderPointerDown'
>;

function defaultComponentParent(doc: ProjectDocument, selectedId: NodeId | null): NodeId {
  const sel = selectedId !== null ? doc.nodes[selectedId] : undefined;
  const defaultParent =
    sel?.kind === 'assembly' || sel?.kind === 'component'
      ? sel.id
      : (sel?.parentId ?? doc.rootAssemblyId);
  return doc.nodes[defaultParent]?.kind === 'assembly' ||
    doc.nodes[defaultParent]?.kind === 'component'
    ? defaultParent
    : doc.rootAssemblyId;
}

function buildNodeEditActions(state: OutlinerActionState) {
  const { runtime } = state;
  return {
    onToggleMenu: state.setMenuId,
    onIsolate: (id: NodeId) => {
      isolateNode(runtime.store, id);
    },
    onStartRename: (id: NodeId, name: string) => {
      state.setRenamingId(id);
      state.setRenameValue(name);
    },
    onRenameValue: state.setRenameValue,
    onCommitRename: () => {
      commitRename(state);
    },
    onDuplicate: (id: NodeId) => {
      runtime.store.dispatch(duplicateNodeCommand(id, runtime.nextId));
    },
    onDelete: (id: NodeId) => {
      runtime.store.dispatch(removeNodeCommand(id));
      state.setSelectedId(null);
    },
    onMove: (id: NodeId, direction: 1 | -1) => {
      moveNode(runtime.store, id, direction);
    },
    onDeleteConstraint: (sketchId: NodeId, constraintId: string) => {
      runtime.store.dispatch(deleteSketchConstraintCommand(sketchId, constraintId));
    },
  };
}

/** Builds OutlinerPanel callbacks from session state and the document store. */
export function buildOutlinerActions(state: OutlinerActionState): OutlinerActions {
  const { runtime } = state;
  return {
    onSelect: (id) => {
      state.setSelectedId(id);
      state.setMenuId(null);
      state.selectNode(runtime, id);
    },
    onToggleVisible: (id) => {
      if (id === SYNTHETIC_IMAGES_FOLDER_ID) {
        runtime.store.dispatch(ensureImagesFolderCommand(runtime.nextId(), { visible: false }));
        return;
      }
      toggleFlag(runtime, id, 'visible', (nodeId, value) => {
        runtime.store.dispatch(setNodeVisibilityCommand(nodeId, value));
      });
    },
    onToggleLock: (id) => {
      toggleFlag(runtime, id, 'locked', (nodeId, value) => {
        runtime.store.dispatch(setNodeLockedCommand(nodeId, value));
      });
    },
    ...buildNodeEditActions(state),
    onAddFolder: () => {
      state.setSelectedId(addFolder(runtime.store, state.selectedId, runtime.nextId));
    },
    onAddComponent: () => {
      state.onOpenNewComponent(
        defaultComponentParent(runtime.store.getDocument(), state.selectedId),
      );
    },
    onOpenNewComponent: state.onOpenNewComponent,
    onActivateComponent: (componentId) => {
      runtime.store.dispatch(setActiveComponentCommand(componentId));
    },
    onReparent: (nodeId, newParentId) => {
      try {
        runtime.store.dispatch(reparentNodeCommand(nodeId, newParentId));
      } catch (err) {
        state.showToast?.(err instanceof Error ? err.message : 'Cannot move item there', 'warn');
      }
    },
    onOpenAddPlane: state.onOpenAddPlane,
    onOpenAddAxis: state.onOpenAddAxis,
    onOpenAddPoint: state.onOpenAddPoint,
    onShowAll: () => {
      showAllNodes(runtime.store);
    },
    onClose: () => {
      state.setOpen(false);
    },
    onToggleDock: () => {
      state.setDocked((value) => !value);
    },
    onHeaderPointerDown: state.onHeaderPointerDown,
  };
}
