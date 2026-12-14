import {
  isContainerNode,
  removeFeatureCommand,
  removeParametricObjectCommand,
  reorderChildNodeCommand,
  updateSplitFeatureCommand,
  type Command,
  type ComponentNode,
  type NodeId,
  type ProjectDocument,
} from '@3da/core';
import type { OutlinerPanelProps, OutlinerSelectModifiers } from '@3da/ui';
import type { AppRuntime } from '../runtime';
import {
  addFolder,
  deleteSketchConstraintCommand,
  duplicateNodeCommand,
  isolateNode,
  moveNode,
  parseBoolGroupRowId,
  parseParamGroupRowId,
  removeNodeCommand,
  renameNodeCommand,
  reparentNodeCommand,
  setActiveComponentCommand,
  setNodeLockedCommand,
  setNodeVisibilityCommand,
  showAllNodes,
  type OutlinerSolidRef,
} from '../../../features/3d-view/src/outliner';
import { isOutlinerRowShown, toggleSpecialOutlinerVisibility } from './outlinerVisibilityHelpers';
import type { PointerEvent as ReactPointerEvent } from 'react';

export type OutlinerActionState = {
  readonly runtime: AppRuntime;
  readonly viewportSolids?: readonly OutlinerSolidRef[] | undefined;
  readonly selectedId: NodeId | null;
  readonly setSelectedId: (id: NodeId | null) => void;
  readonly setMenuId: (id: NodeId | null) => void;
  readonly setRenamingId: (id: NodeId | null) => void;
  readonly setRenameValue: (value: string) => void;
  readonly renameValue: string;
  readonly renamingId: NodeId | null;
  readonly setOpen: (value: boolean) => void;
  readonly setDocked: (value: boolean | ((current: boolean) => boolean)) => void;
  readonly selectNode: (
    runtime: AppRuntime,
    id: NodeId,
    modifiers?: OutlinerSelectModifiers,
  ) => void;
  readonly doubleSelectNode?:
    ((runtime: AppRuntime, id: NodeId, modifiers?: OutlinerSelectModifiers) => void) | undefined;
  readonly onBeforeHideNode?: ((id: NodeId) => void) | undefined;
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

function collectSubtreeIds(doc: ProjectDocument, rootId: NodeId): Set<NodeId> {
  const result = new Set<NodeId>();
  const stack: NodeId[] = [rootId];
  while (stack.length > 0) {
    const cur = stack.pop();
    if (cur === undefined || result.has(cur)) continue;
    result.add(cur);
    const node = doc.nodes[cur];
    if (node && isContainerNode(node)) {
      for (const childId of node.childIds) stack.push(childId);
    }
  }
  return result;
}

function findFeatureOwner(
  components: readonly ComponentNode[],
  featureId: NodeId,
): { readonly comp: ComponentNode; readonly kind: string } | null {
  for (const comp of components) {
    const feat = comp.features.find((item) => item.id === featureId);
    if (feat) return { comp, kind: feat.kind };
  }
  return null;
}

function hasSiblingSplitBody(
  doc: ProjectDocument,
  subtree: ReadonlySet<NodeId>,
  otherSourceId: NodeId,
): boolean {
  for (const node of Object.values(doc.nodes)) {
    if (node.kind === 'body' && node.sourceFeatureId === otherSourceId && !subtree.has(node.id)) {
      return true;
    }
  }
  return false;
}

/** Deletes an Outliner node (or parametric/boolean combo) and syncs removed features in one undoable batch. */
export function deleteOutlinerNode(runtime: AppRuntime, id: NodeId): void {
  const doc = runtime.store.getDocument();
  const paramId = parseParamGroupRowId(id);
  if (paramId !== null) {
    runtime.store.dispatch(removeParametricObjectCommand(paramId, true));
    return;
  }
  const boolFeatId = parseBoolGroupRowId(id);
  if (boolFeatId !== null) {
    const owner = Object.values(doc.nodes).find(
      (node): node is ComponentNode =>
        node.kind === 'component' && node.features.some((f) => f.id === boolFeatId),
    );
    if (owner) {
      runtime.store.dispatch(removeFeatureCommand(owner.id, boolFeatId));
    }
    return;
  }
  const subtree = collectSubtreeIds(doc, id);
  const survivingComps = Object.values(doc.nodes).filter(
    (node): node is ComponentNode => node.kind === 'component' && !subtree.has(node.id),
  );
  const commands: Command[] = [];
  const handledFeatures = new Set<NodeId>();
  for (const nodeId of subtree) {
    const node = doc.nodes[nodeId];
    if (node?.kind !== 'body' || node.sourceFeatureId === null) continue;
    const srcId = node.sourceFeatureId;
    if (srcId.endsWith('.A') || srcId.endsWith('.B')) {
      const baseId = srcId.slice(0, -2);
      if (handledFeatures.has(baseId)) continue;
      const owner = findFeatureOwner(survivingComps, baseId);
      if (owner?.kind === 'split') {
        handledFeatures.add(baseId);
        const side = srcId.endsWith('.A') ? 'a' : 'b';
        const otherSrc = `${baseId}.${side === 'a' ? 'B' : 'A'}`;
        if (hasSiblingSplitBody(doc, subtree, otherSrc)) {
          commands.push(
            updateSplitFeatureCommand(owner.comp.id, baseId, { keep: side === 'a' ? 'b' : 'a' }),
          );
        } else {
          commands.push(removeFeatureCommand(owner.comp.id, baseId));
        }
        continue;
      }
    }
    if (handledFeatures.has(srcId)) continue;
    const owner = findFeatureOwner(survivingComps, srcId);
    if (owner) {
      handledFeatures.add(srcId);
      commands.push(removeFeatureCommand(owner.comp.id, srcId));
    }
  }
  commands.push(removeNodeCommand(id));
  if (commands.length > 1) {
    runtime.store.dispatchBatch('Delete item', commands);
  } else {
    runtime.store.dispatch(removeNodeCommand(id));
  }
}

/** Reorders a node before/after `targetId` within its parent, or reparents into `targetId`'s parent at that index. */
export function reorderOutlinerNode(
  runtime: AppRuntime,
  draggedId: NodeId,
  targetId: NodeId,
  position: 'before' | 'after',
  showToast?: (text: string, tone?: 'success' | 'warn') => void,
): void {
  if (draggedId === targetId) return;
  const doc = runtime.store.getDocument();
  const dragged = doc.nodes[draggedId];
  const target = doc.nodes[targetId];
  if (!dragged || !target || target.parentId === null || dragged.locked) return;
  const parent = doc.nodes[target.parentId];
  if (!parent || !isContainerNode(parent)) return;
  const targetIdx = parent.childIds.indexOf(targetId);
  if (targetIdx === -1) return;
  if (dragged.parentId === target.parentId) {
    const fromIdx = parent.childIds.indexOf(draggedId);
    if (fromIdx === -1) return;
    const toIndex =
      position === 'before'
        ? fromIdx < targetIdx
          ? targetIdx - 1
          : targetIdx
        : fromIdx < targetIdx
          ? targetIdx
          : targetIdx + 1;
    runtime.store.dispatch(reorderChildNodeCommand(target.parentId, draggedId, toIndex));
    return;
  }
  const toIndex = position === 'before' ? targetIdx : targetIdx + 1;
  try {
    runtime.store.dispatch(reparentNodeCommand(draggedId, target.parentId, toIndex));
  } catch (err) {
    showToast?.(err instanceof Error ? err.message : 'Cannot move item there', 'warn');
  }
}

type OutlinerActions = Pick<
  OutlinerPanelProps,
  | 'onSelect'
  | 'onDoubleSelect'
  | 'onToggleVisible'
  | 'onToggleLock'
  | 'onToggleMenu'
  | 'onIsolate'
  | 'onStartRename'
  | 'onRenameValue'
  | 'onCommitRename'
  | 'onCancelRename'
  | 'onDuplicate'
  | 'onDelete'
  | 'onMove'
  | 'onReorder'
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
    onCancelRename: () => {
      state.setRenamingId(null);
    },
    onDuplicate: (id: NodeId) => {
      runtime.store.dispatch(duplicateNodeCommand(id, runtime.nextId));
    },
    onDelete: (id: NodeId) => {
      deleteOutlinerNode(runtime, id);
      if (state.selectedId === id) state.setSelectedId(null);
    },
    onMove: (id: NodeId, direction: 1 | -1) => {
      moveNode(runtime.store, id, direction);
    },
    onReorder: (draggedId: NodeId, targetId: NodeId, position: 'before' | 'after') => {
      reorderOutlinerNode(runtime, draggedId, targetId, position, state.showToast);
    },
    onDeleteConstraint: (sketchId: NodeId, constraintId: string) => {
      runtime.store.dispatch(deleteSketchConstraintCommand(sketchId, constraintId));
    },
  };
}

function toggleOutlinerVisibility(
  runtime: AppRuntime,
  id: NodeId,
  viewportSolids?: readonly OutlinerSolidRef[],
): void {
  if (toggleSpecialOutlinerVisibility(runtime, id, viewportSolids)) return;
  toggleFlag(runtime, id, 'visible', (nodeId, value) => {
    runtime.store.dispatch(setNodeVisibilityCommand(nodeId, value));
  });
}

/** Builds OutlinerPanel callbacks from session state and the document store. */
export function buildOutlinerActions(state: OutlinerActionState): OutlinerActions {
  const { runtime } = state;
  return {
    onSelect: (id, modifiers) => {
      state.setMenuId(null);
      state.selectNode(runtime, id, modifiers);
    },
    onDoubleSelect: state.doubleSelectNode
      ? (id, modifiers) => {
          state.setMenuId(null);
          state.doubleSelectNode?.(runtime, id, modifiers);
        }
      : undefined,
    onToggleVisible: (id) => {
      if (isOutlinerRowShown(runtime.store.getDocument(), id, state.viewportSolids)) {
        state.onBeforeHideNode?.(id);
      }
      toggleOutlinerVisibility(runtime, id, state.viewportSolids);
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
      runtime.store.applyTransient(setActiveComponentCommand(componentId));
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

function isDescendantOfNode(
  doc: ProjectDocument,
  candidateId: NodeId,
  ancestorId: NodeId,
): boolean {
  let current = doc.nodes[candidateId]?.parentId ?? null;
  const seen = new Set<NodeId>();
  while (current && !seen.has(current)) {
    if (current === ancestorId) return true;
    seen.add(current);
    current = doc.nodes[current]?.parentId ?? null;
  }
  return false;
}

function resolveAddHereTarget(
  doc: ProjectDocument,
  targetRowId: NodeId,
): {
  readonly parentId: NodeId;
  readonly toIndex?: number | undefined;
  readonly intoContainer: boolean;
} | null {
  const target = doc.nodes[targetRowId];
  if (!target) return null;
  if (isContainerNode(target)) {
    if (target.kind === 'folder' && target.role === 'images') return null;
    return { parentId: target.id, intoContainer: true };
  }
  if (!target.parentId) return null;
  const parent = doc.nodes[target.parentId];
  if (!parent || !isContainerNode(parent)) return null;
  const idx = parent.childIds.indexOf(targetRowId);
  return {
    parentId: parent.id,
    toIndex: idx >= 0 ? idx + 1 : undefined,
    intoContainer: false,
  };
}

function canReparentKindInto(
  node: NonNullable<ProjectDocument['nodes'][NodeId]>,
  parent: NonNullable<ProjectDocument['nodes'][NodeId]>,
): boolean {
  if (!isContainerNode(parent) || node.parentId === null) return false;
  if (node.kind === 'plane' && node.source.kind === 'base') return false;
  if (node.kind === 'folder') return parent.kind !== 'folder' || parent.role !== 'images';
  if (node.kind === 'component') return parent.kind === 'assembly' || parent.kind === 'component';
  return (
    (node.kind === 'body' ||
      node.kind === 'sketch' ||
      node.kind === 'plane' ||
      node.kind === 'axis' ||
      node.kind === 'point') &&
    (parent.kind === 'component' || (parent.kind === 'folder' && parent.role !== 'images'))
  );
}

/** Returns true when at least one selected scene node can be moved into/beside `targetRowId`. */
export function canAddNodesHere(
  doc: ProjectDocument,
  sourceIds: readonly NodeId[],
  targetRowId: NodeId,
): boolean {
  const placement = resolveAddHereTarget(doc, targetRowId);
  if (!placement) return false;
  const parent = doc.nodes[placement.parentId];
  if (!parent) return false;
  for (const id of sourceIds) {
    if (id === targetRowId || id === placement.parentId) continue;
    const node = doc.nodes[id];
    if (!node) continue;
    if (placement.intoContainer && node.parentId === placement.parentId) continue;
    if (isDescendantOfNode(doc, placement.parentId, id)) continue;
    if (canReparentKindInto(node, parent)) return true;
  }
  return false;
}

/** Moves valid selected scene nodes into `targetRowId` (or after it in its parent) in one undoable batch. */
export function addNodesHere(
  runtime: AppRuntime,
  sourceIds: readonly NodeId[],
  targetRowId: NodeId,
): { readonly movedCount: number; readonly targetName: string; readonly intoContainer: boolean } {
  const doc = runtime.store.getDocument();
  const placement = resolveAddHereTarget(doc, targetRowId);
  if (!placement) return { movedCount: 0, targetName: '', intoContainer: false };
  const parent = doc.nodes[placement.parentId];
  if (!parent) return { movedCount: 0, targetName: '', intoContainer: false };

  const cmds: Command[] = [];
  let offset = 0;
  for (const id of sourceIds) {
    if (id === targetRowId || id === placement.parentId) continue;
    const node = doc.nodes[id];
    if (!node) continue;
    if (placement.intoContainer && node.parentId === placement.parentId) continue;
    if (isDescendantOfNode(doc, placement.parentId, id)) continue;
    if (!canReparentKindInto(node, parent)) continue;
    const toIndex = placement.toIndex !== undefined ? placement.toIndex + offset : undefined;
    cmds.push(reparentNodeCommand(id, placement.parentId, toIndex));
    offset += 1;
  }
  if (cmds.length === 0) {
    return { movedCount: 0, targetName: '', intoContainer: placement.intoContainer };
  }
  runtime.store.dispatchBatch('Add here', cmds);
  return {
    movedCount: cmds.length,
    targetName: doc.nodes[targetRowId]?.name ?? parent.name,
    intoContainer: placement.intoContainer,
  };
}
