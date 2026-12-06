import { ensureImagesFolderCommand, type NodeId } from '@3da/core';
import type { OutlinerPanelProps } from '@3da/ui';
import { SYNTHETIC_IMAGES_FOLDER_ID } from '../images/projectImagesFeature';
import type { AppRuntime } from '../runtime';
import {
  addComponent,
  addFolder,
  deleteSketchConstraintCommand,
  duplicateNodeCommand,
  isOtherModeNode,
  isolateNode,
  moveNode,
  removeNodeCommand,
  renameNodeCommand,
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

/**
 * Eye on an other-mode object (a sketch in Part, a body in Sketch) ghosts or auto-hides it for
 * this session only; the document keeps its own `visible` flag, so a user-hidden object is turned
 * back on first. Returns true when the click was handled here.
 */
function toggleOtherModeEye(runtime: AppRuntime, id: NodeId): boolean {
  const view = runtime.modeView.getSnapshot();
  const node = runtime.store.getDocument().nodes[id];
  if (!node || !isOtherModeNode(node, view.mode)) return false;
  if (!node.visible) {
    runtime.store.dispatch(setNodeVisibilityCommand(id, true));
    runtime.modeView.setShown(id, true);
    return true;
  }
  runtime.modeView.setShown(id, !view.shown.has(id));
  return true;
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
  | 'onShowAll'
  | 'onClose'
  | 'onToggleDock'
  | 'onHeaderPointerDown'
>;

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
      if (toggleOtherModeEye(runtime, id)) return;
      toggleFlag(runtime, id, 'visible', (nodeId, value) => {
        runtime.store.dispatch(setNodeVisibilityCommand(nodeId, value));
      });
    },
    onToggleLock: (id) => {
      toggleFlag(runtime, id, 'locked', (nodeId, value) => {
        runtime.store.dispatch(setNodeLockedCommand(nodeId, value));
      });
    },
    onToggleMenu: state.setMenuId,
    onIsolate: (id) => {
      isolateNode(runtime.store, id);
    },
    onStartRename: (id, name) => {
      state.setRenamingId(id);
      state.setRenameValue(name);
    },
    onRenameValue: state.setRenameValue,
    onCommitRename: () => {
      commitRename(state);
    },
    onDuplicate: (id) => {
      runtime.store.dispatch(duplicateNodeCommand(id, runtime.nextId));
    },
    onDelete: (id) => {
      runtime.store.dispatch(removeNodeCommand(id));
      state.setSelectedId(null);
    },
    onMove: (id, direction) => {
      moveNode(runtime.store, id, direction);
    },
    onDeleteConstraint: (sketchId, constraintId) => {
      runtime.store.dispatch(deleteSketchConstraintCommand(sketchId, constraintId));
    },
    onAddFolder: () => {
      state.setSelectedId(addFolder(runtime.store, state.selectedId, runtime.nextId));
    },
    onAddComponent: () => {
      state.setSelectedId(addComponent(runtime.store, state.selectedId, runtime.nextId));
    },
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
