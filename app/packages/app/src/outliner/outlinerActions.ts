import {
  addNodeCommand,
  ensureImagesFolderCommand,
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
import type { OutlinerPanelProps } from '@3da/ui';
import { SYNTHETIC_IMAGES_FOLDER_ID } from '../images/projectImagesFeature';
import type { AppRuntime } from '../runtime';
import {
  addFolder,
  deleteSketchConstraintCommand,
  duplicateNodeCommand,
  isolateNode,
  moveNode,
  parseBoolGroupRowId,
  parseParamBodyRowId,
  parseParamGroupRowId,
  removeNodeCommand,
  renameNodeCommand,
  reparentNodeCommand,
  resolveBooleanCombos,
  resolveParametricBodySlots,
  setActiveComponentCommand,
  setNodeLockedCommand,
  setNodeVisibilityCommand,
  showAllNodes,
  type OutlinerSolidRef,
} from '../../../features/3d-view/src/outliner';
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

function toggleParametricGroupVisibility(
  runtime: AppRuntime,
  doc: ProjectDocument,
  paramId: NodeId,
  viewportSolids?: readonly OutlinerSolidRef[],
): void {
  const inst = (doc.parametricObjects ?? []).find((item) => item.id === paramId);
  if (!inst) return;
  const slots = resolveParametricBodySlots(doc, inst, viewportSolids);
  if (slots.length > 0) {
    const anyVisible = slots.some((slot) =>
      slot.bodyNodeId ? doc.nodes[slot.bodyNodeId]?.visible !== false : true,
    );
    const nextVisible = !anyVisible;
    const cmds: Command[] = [];
    for (const slot of slots) {
      const existingId =
        slot.bodyNodeId && doc.nodes[slot.bodyNodeId]?.kind === 'body'
          ? slot.bodyNodeId
          : doc.nodes[slot.rowId]?.kind === 'body'
            ? slot.rowId
            : null;
      if (existingId) {
        cmds.push(setNodeVisibilityCommand(existingId, nextVisible));
      } else if (!nextVisible) {
        cmds.push(
          addNodeCommand({
            id: slot.rowId,
            kind: 'body',
            name: slot.name,
            parentId: inst.componentId,
            visible: false,
            locked: false,
            sourceFeatureId: slot.currentFeatureId,
          }),
        );
      }
    }
    if (cmds.length > 0) {
      runtime.store.dispatchBatch(anyVisible ? `Hide ${inst.name}` : `Show ${inst.name}`, cmds);
    }
    return;
  }
  const fallbackIds = [...inst.ownedSketchIds, ...inst.ownedPlaneIds].filter((nid) =>
    Boolean(doc.nodes[nid]),
  );
  if (fallbackIds.length === 0) return;
  const anyVisible = fallbackIds.some((nid) => doc.nodes[nid]?.visible);
  runtime.store.dispatchBatch(
    anyVisible ? `Hide ${inst.name}` : `Show ${inst.name}`,
    fallbackIds.map((nid) => setNodeVisibilityCommand(nid, !anyVisible)),
  );
}

function toggleParametricSlotVisibility(
  runtime: AppRuntime,
  doc: ProjectDocument,
  rowId: NodeId,
  slotRef: { readonly instanceId: NodeId; readonly slotId: NodeId },
  viewportSolids?: readonly OutlinerSolidRef[],
): void {
  const direct = doc.nodes[rowId];
  if (direct?.kind === 'body') {
    runtime.store.dispatch(setNodeVisibilityCommand(direct.id, !direct.visible));
    return;
  }
  const inst = (doc.parametricObjects ?? []).find((item) => item.id === slotRef.instanceId);
  if (!inst) return;
  const slot = resolveParametricBodySlots(doc, inst, viewportSolids).find(
    (s) => s.rowId === rowId || s.slotId === slotRef.slotId,
  );
  if (!slot) return;
  if (slot.bodyNodeId && doc.nodes[slot.bodyNodeId]?.kind === 'body') {
    const existing = doc.nodes[slot.bodyNodeId];
    runtime.store.dispatch(setNodeVisibilityCommand(slot.bodyNodeId, !(existing?.visible ?? true)));
    return;
  }
  runtime.store.dispatch(
    addNodeCommand({
      id: slot.rowId,
      kind: 'body',
      name: slot.name,
      parentId: inst.componentId,
      visible: false,
      locked: false,
      sourceFeatureId: slot.currentFeatureId,
    }),
  );
}

function toggleBooleanComboVisibility(
  runtime: AppRuntime,
  doc: ProjectDocument,
  boolFeatId: NodeId,
): void {
  for (const node of Object.values(doc.nodes)) {
    if (node.kind !== 'component') continue;
    const combo = resolveBooleanCombos(doc, node.id).find((c) => c.featureId === boolFeatId);
    if (!combo) continue;
    const childIds = combo.childBodyNodeIds.filter((cid) => doc.nodes[cid]?.kind === 'body');
    if (childIds.length === 0) return;
    const anyVisible = childIds.some((cid) => doc.nodes[cid]?.visible !== false);
    runtime.store.dispatchBatch(
      anyVisible ? `Hide ${combo.name}` : `Show ${combo.name}`,
      childIds.map((cid) => setNodeVisibilityCommand(cid, !anyVisible)),
    );
    return;
  }
}

function toggleOutlinerVisibility(
  runtime: AppRuntime,
  id: NodeId,
  viewportSolids?: readonly OutlinerSolidRef[],
): void {
  if (id === SYNTHETIC_IMAGES_FOLDER_ID) {
    runtime.store.dispatch(ensureImagesFolderCommand(runtime.nextId(), { visible: false }));
    return;
  }
  const doc = runtime.store.getDocument();
  const paramId = parseParamGroupRowId(id);
  if (paramId !== null) {
    toggleParametricGroupVisibility(runtime, doc, paramId, viewportSolids);
    return;
  }
  const slotRef = parseParamBodyRowId(id);
  if (slotRef !== null) {
    toggleParametricSlotVisibility(runtime, doc, id, slotRef, viewportSolids);
    return;
  }
  const boolFeatId = parseBoolGroupRowId(id);
  if (boolFeatId !== null) {
    toggleBooleanComboVisibility(runtime, doc, boolFeatId);
    return;
  }
  toggleFlag(runtime, id, 'visible', (nodeId, value) => {
    runtime.store.dispatch(setNodeVisibilityCommand(nodeId, value));
  });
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
