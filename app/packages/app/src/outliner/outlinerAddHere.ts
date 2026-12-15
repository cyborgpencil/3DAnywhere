import { isContainerNode, type Command, type NodeId, type ProjectDocument } from '@3da/core';
import { getFoldCreaseZone } from '@3da/ui';
import type { PointerEvent as ReactPointerEvent } from 'react';
import { reparentNodeCommand } from '../../../features/3d-view/src/outliner';
import type { AppRuntime } from '../runtime';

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
  if (parent.kind === 'folder' && parent.role === 'images') return false;
  if (
    parent.kind === 'draw-layer' ||
    parent.kind === 'svg-document' ||
    (parent.kind === 'folder' && parent.role === '2d')
  ) {
    return node.kind === 'sketch' && !parent.locked;
  }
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

/** Binds Outliner header pointer drag for floating/re-docking across fold crease. */
export function bindOutlinerHeaderDrag(
  runtime: AppRuntime,
  docked: boolean,
  floatLeft: number,
  floatTop: number,
  setDocked: (value: boolean | ((current: boolean) => boolean)) => void,
  setFloatLeft: (value: number) => void,
  setFloatTop: (value: number) => void,
): (event: ReactPointerEvent<HTMLDivElement>) => void {
  return (event) => {
    if (event.button !== 0) return;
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
      if (ev.clientX > redockX) setDocked(true);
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
