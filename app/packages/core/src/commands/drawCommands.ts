import {
  DRAW_2D_FOLDER_NAME,
  assertValidDrawLayerNode,
  assertValidSvgDocumentNode,
  defaultSvgDocumentViewBox,
  type DrawLayerNode,
  type SvgDocumentBackground,
  type SvgDocumentExportSettings,
  type SvgDocumentPresetId,
  type SvgDocumentUnit,
  type SvgDocumentViewBox,
  type SvgDocumentNode,
} from '../document/drawTypes';
import { isContainerNode } from '../document/factory';
import type { NodeId } from '../document/ids';
import type { SketchLayerIntent } from '../document/layers';
import type { DocumentNode, FolderNode, ProjectDocument } from '../document/types';
import { createCommand } from './createCommand';
import { castDraft, type Draft } from './immer';
import type { Command } from './types';

export type AddDrawLayerInput = {
  readonly id: NodeId;
  readonly name: string;
  readonly color: string;
  readonly intent: SketchLayerIntent;
  readonly visible?: boolean | undefined;
  readonly locked?: boolean | undefined;
};

export type DrawLayerUpdatePatch = {
  readonly name?: string | undefined;
  readonly color?: string | undefined;
  readonly intent?: SketchLayerIntent | undefined;
  readonly visible?: boolean | undefined;
  readonly locked?: boolean | undefined;
};

export type SvgDocumentUpdatePatch = {
  readonly name?: string | undefined;
  readonly planeId?: NodeId | undefined;
  readonly preset?: SvgDocumentPresetId | undefined;
  readonly widthMm?: number | undefined;
  readonly heightMm?: number | undefined;
  readonly units?: SvgDocumentUnit | undefined;
  readonly viewBox?: SvgDocumentViewBox | undefined;
  readonly background?: SvgDocumentBackground | undefined;
  readonly exportSettings?: SvgDocumentExportSettings | undefined;
  readonly visible?: boolean | undefined;
  readonly locked?: boolean | undefined;
};

export type DrawContainerRemoveMode = 'keep-sketches' | 'delete-children';

/** Returns the built-in 2D folder node if present in the document. */
export function find2DFolder(doc: ProjectDocument): FolderNode | undefined {
  for (const node of Object.values(doc.nodes)) {
    if (node.kind === 'folder' && node.role === '2d') {
      return node;
    }
  }
  const root = doc.nodes[doc.rootAssemblyId];
  if (root?.kind !== 'assembly') return undefined;
  for (const childId of root.childIds) {
    const child = doc.nodes[childId];
    if (child?.kind === 'folder' && child.name === DRAW_2D_FOLDER_NAME) {
      return child;
    }
  }
  return undefined;
}

function hasAncestorRole2D(doc: ProjectDocument, nodeId: NodeId): boolean {
  let cursor: NodeId | null = nodeId;
  const seen = new Set<NodeId>();
  while (cursor && !seen.has(cursor)) {
    seen.add(cursor);
    const node: DocumentNode | undefined = doc.nodes[cursor];
    if (!node) return false;
    if (node.kind === 'folder' && node.role === '2d') return true;
    cursor = node.parentId;
  }
  return false;
}

/** True when `nodeId` is the 2D folder itself or sits inside the 2D folder subtree. */
export function isNodeInside2DFolder(doc: ProjectDocument, nodeId: NodeId): boolean {
  return hasAncestorRole2D(doc, nodeId);
}

/** True when `nodeId` and every ancestor container are visible. */
export function isDrawNodeEffectivelyVisible(doc: ProjectDocument, nodeId: NodeId): boolean {
  let cursor: NodeId | null = nodeId;
  const seen = new Set<NodeId>();
  while (cursor && !seen.has(cursor)) {
    seen.add(cursor);
    const node: DocumentNode | undefined = doc.nodes[cursor];
    if (!node || !node.visible) return false;
    cursor = node.parentId;
  }
  return true;
}

/** True when `nodeId` or any ancestor `draw-layer` / `svg-document` / `2d` folder is locked. */
export function isDrawNodeEffectivelyLocked(doc: ProjectDocument, nodeId: NodeId): boolean {
  let cursor: NodeId | null = nodeId;
  const seen = new Set<NodeId>();
  while (cursor && !seen.has(cursor)) {
    seen.add(cursor);
    const node: DocumentNode | undefined = doc.nodes[cursor];
    if (!node) return false;
    if (node.locked) return true;
    cursor = node.parentId;
  }
  return false;
}

function ensure2DFolderDraft(draft: Draft<ProjectDocument>, folderId: NodeId): Draft<FolderNode> {
  const existing = find2DFolder(draft);
  if (existing) {
    const node = draft.nodes[existing.id];
    if (node?.kind === 'folder') {
      node.role = '2d';
      return node;
    }
  }
  if (draft.nodes[folderId]) {
    throw new Error(`Node "${folderId}" already exists.`);
  }
  const root = draft.nodes[draft.rootAssemblyId];
  if (root?.kind !== 'assembly') {
    throw new Error('Root assembly node is missing.');
  }
  const folder: FolderNode = {
    id: folderId,
    kind: 'folder',
    role: '2d',
    name: DRAW_2D_FOLDER_NAME,
    parentId: root.id,
    visible: true,
    locked: false,
    childIds: [],
  };
  const drafted = castDraft(folder);
  draft.nodes[folderId] = drafted;
  root.childIds.push(folderId);
  return drafted;
}

function moveChildToContainerDraft(
  draft: Draft<ProjectDocument>,
  childId: NodeId,
  targetParentId: NodeId,
): void {
  const child = draft.nodes[childId];
  if (!child) throw new Error(`Node "${childId}" does not exist.`);
  const target = draft.nodes[targetParentId];
  if (!target || !isContainerNode(target)) {
    throw new Error(`Target container "${targetParentId}" is missing or not a container.`);
  }
  if (child.parentId === targetParentId) {
    if (!target.childIds.includes(childId)) target.childIds.push(childId);
    return;
  }
  if (child.parentId !== null) {
    const prevParent = draft.nodes[child.parentId];
    if (prevParent && isContainerNode(prevParent)) {
      prevParent.childIds = prevParent.childIds.filter((id) => id !== childId);
    }
  }
  child.parentId = targetParentId;
  if (!target.childIds.includes(childId)) {
    target.childIds.push(childId);
  }
}

function collectSubtreeDraftIds(draft: Draft<ProjectDocument>, rootId: NodeId): Set<NodeId> {
  const out = new Set<NodeId>();
  const stack: NodeId[] = [rootId];
  while (stack.length > 0) {
    const cur = stack.pop();
    if (!cur || out.has(cur)) continue;
    out.add(cur);
    const node = draft.nodes[cur];
    if (node && isContainerNode(node)) {
      for (const childId of node.childIds) stack.push(childId);
    }
  }
  return out;
}

function removeDrawContainerDraft(
  draft: Draft<ProjectDocument>,
  containerId: NodeId,
  expectedKind: 'draw-layer' | 'svg-document',
  mode: DrawContainerRemoveMode,
): void {
  const node = draft.nodes[containerId];
  if (node?.kind !== expectedKind) {
    throw new Error(`Container "${containerId}" is missing or not a ${expectedKind}.`);
  }
  const parentId = node.parentId;
  const parent = parentId !== null ? draft.nodes[parentId] : undefined;
  if (!parent || !isContainerNode(parent)) {
    throw new Error(`Parent container for "${containerId}" is missing.`);
  }
  if (mode === 'keep-sketches') {
    for (const childId of [...node.childIds]) {
      moveChildToContainerDraft(draft, childId, parent.id);
    }
    parent.childIds = parent.childIds.filter((id) => id !== containerId);
    Reflect.deleteProperty(draft.nodes, containerId);
    return;
  }
  const subtree = collectSubtreeDraftIds(draft, containerId);
  parent.childIds = parent.childIds.filter((id) => id !== containerId);
  for (const id of subtree) {
    if (draft.activeSketchId === id) draft.activeSketchId = null;
    Reflect.deleteProperty(draft.nodes, id);
  }
}

/** Ensures the built-in 2D Outliner folder exists and optionally sets its visibility or lock flags. */
export function ensure2DFolderCommand(
  folderId: NodeId,
  flags?: { readonly visible?: boolean | undefined; readonly locked?: boolean | undefined },
): Command {
  return createCommand('draw.ensure2DFolder', 'Ensure 2D folder', (draft) => {
    const folder = ensure2DFolderDraft(draft, folderId);
    if (flags?.visible !== undefined) folder.visible = flags.visible;
    if (flags?.locked !== undefined) folder.locked = flags.locked;
  });
}

/**
 * Auto-sends a finished sketch to the 2D Outliner folder (or an active Layer / SVG Document inside it)
 * without changing its node ID or breaking downstream Part feature references.
 */
export function autoSendSketchTo2DCommand(
  sketchId: NodeId,
  options: {
    readonly folderId: NodeId;
    readonly targetLayerId?: NodeId | undefined;
    readonly targetDocumentId?: NodeId | undefined;
  },
): Command {
  return createCommand('draw.autoSendSketchTo2D', 'Send sketch to 2D folder', (draft) => {
    const sketch = draft.nodes[sketchId];
    if (sketch?.kind !== 'sketch') {
      throw new Error(`Sketch "${sketchId}" does not exist.`);
    }
    const hasExplicitTarget =
      options.targetLayerId !== undefined || options.targetDocumentId !== undefined;
    const parent = sketch.parentId !== null ? draft.nodes[sketch.parentId] : undefined;
    if (
      !hasExplicitTarget &&
      (parent?.kind === 'draw-layer' ||
        parent?.kind === 'svg-document' ||
        isNodeInside2DFolder(draft, sketchId))
    ) {
      return;
    }
    const folder = ensure2DFolderDraft(draft, options.folderId);
    let destinationId: NodeId = folder.id;
    if (options.targetLayerId !== undefined) {
      const layer = draft.nodes[options.targetLayerId];
      if (layer?.kind !== 'draw-layer') {
        throw new Error(`Draw layer "${options.targetLayerId}" does not exist.`);
      }
      destinationId = layer.id;
    } else if (options.targetDocumentId !== undefined) {
      const svgDoc = draft.nodes[options.targetDocumentId];
      if (svgDoc?.kind !== 'svg-document') {
        throw new Error(`SVG Document "${options.targetDocumentId}" does not exist.`);
      }
      destinationId = svgDoc.id;
    }
    moveChildToContainerDraft(draft, sketchId, destinationId);
  });
}

/** Adds a DrawLayerNode inside the 2D folder (or target SVG Document container). */
export function addDrawLayerCommand(input: AddDrawLayerInput, parentOrFolderId: NodeId): Command {
  const trimmedName = input.name.trim();
  return createCommand('draw.addLayer', `Add layer "${trimmedName || input.name}"`, (draft) => {
    if (draft.nodes[input.id]) {
      throw new Error(`Node "${input.id}" already exists.`);
    }
    const existingParent = draft.nodes[parentOrFolderId];
    const parentId =
      existingParent && isContainerNode(existingParent)
        ? existingParent.id
        : ensure2DFolderDraft(draft, parentOrFolderId).id;
    const layer: DrawLayerNode = {
      id: input.id,
      kind: 'draw-layer',
      name: trimmedName,
      parentId,
      visible: input.visible ?? true,
      locked: input.locked ?? false,
      color: input.color,
      intent: input.intent,
      childIds: [],
    };
    assertValidDrawLayerNode(layer);
    draft.nodes[layer.id] = castDraft(layer);
    const parent = draft.nodes[parentId];
    if (parent && isContainerNode(parent)) {
      parent.childIds.push(layer.id);
    }
  });
}

/** Updates name, colour, intent, visibility, or lock flags on an existing DrawLayerNode. */
export function updateDrawLayerCommand(layerId: NodeId, patch: DrawLayerUpdatePatch): Command {
  return createCommand('draw.updateLayer', 'Update layer', (draft) => {
    const node = draft.nodes[layerId];
    if (node?.kind !== 'draw-layer') {
      throw new Error(`Draw layer "${layerId}" does not exist.`);
    }
    const next: DrawLayerNode = {
      ...node,
      name: patch.name !== undefined ? patch.name.trim() : node.name,
      color: patch.color ?? node.color,
      intent: patch.intent ?? node.intent,
      visible: patch.visible ?? node.visible,
      locked: patch.locked ?? node.locked,
      childIds: [...node.childIds],
    };
    assertValidDrawLayerNode(next);
    draft.nodes[layerId] = castDraft(next);
  });
}

/** Reorders a DrawLayerNode within its parent's child list. */
export function reorderDrawLayerCommand(layerId: NodeId, toIndex: number): Command {
  return createCommand('draw.reorderLayer', 'Reorder layer', (draft) => {
    const layer = draft.nodes[layerId];
    if (layer?.kind !== 'draw-layer') {
      throw new Error(`Draw layer "${layerId}" does not exist.`);
    }
    const parent = layer.parentId !== null ? draft.nodes[layer.parentId] : undefined;
    if (!parent || !isContainerNode(parent)) {
      throw new Error(`Parent container for layer "${layerId}" is missing.`);
    }
    const curIndex = parent.childIds.indexOf(layerId);
    if (curIndex < 0) return;
    const clamped = Math.max(0, Math.min(parent.childIds.length - 1, Math.floor(toIndex)));
    if (curIndex === clamped) return;
    const nextIds = [...parent.childIds];
    nextIds.splice(curIndex, 1);
    nextIds.splice(clamped, 0, layerId);
    parent.childIds = nextIds;
  });
}

/** Removes a DrawLayerNode, promoting child sketches up to its parent by default. */
export function removeDrawLayerCommand(
  layerId: NodeId,
  mode: DrawContainerRemoveMode = 'keep-sketches',
): Command {
  return createCommand('draw.removeLayer', 'Remove layer', (draft) => {
    removeDrawContainerDraft(draft, layerId, 'draw-layer', mode);
  });
}

/** Moves an existing sketch into a DrawLayerNode, SvgDocumentNode, or the 2D folder. */
export function moveSketchToDrawContainerCommand(
  sketchId: NodeId,
  targetContainerId: NodeId,
): Command {
  return createCommand('draw.moveSketchToContainer', 'Move sketch', (draft) => {
    const sketch = draft.nodes[sketchId];
    if (sketch?.kind !== 'sketch') {
      throw new Error(`Sketch "${sketchId}" does not exist.`);
    }
    const target = draft.nodes[targetContainerId];
    if (
      target?.kind !== 'draw-layer' &&
      target?.kind !== 'svg-document' &&
      !(target?.kind === 'folder' && target.role === '2d')
    ) {
      throw new Error(
        `Target "${targetContainerId}" is not a valid 2D layer, document, or folder.`,
      );
    }
    moveChildToContainerDraft(draft, sketchId, targetContainerId);
  });
}

/** Removes a sketch from its current Draw layer back to the 2D folder root. */
export function removeSketchFromLayerCommand(sketchId: NodeId, folderId: NodeId): Command {
  return createCommand('draw.removeSketchFromLayer', 'Remove sketch from layer', (draft) => {
    const sketch = draft.nodes[sketchId];
    if (sketch?.kind !== 'sketch') {
      throw new Error(`Sketch "${sketchId}" does not exist.`);
    }
    const folder = ensure2DFolderDraft(draft, folderId);
    moveChildToContainerDraft(draft, sketchId, folder.id);
  });
}

/** Adds an SvgDocumentNode inside the 2D folder (creating the 2D folder if missing). */
export function addSvgDocumentCommand(docNode: SvgDocumentNode, folderId: NodeId): Command {
  return createCommand('draw.addSvgDocument', `Add document "${docNode.name}"`, (draft) => {
    if (draft.nodes[docNode.id]) {
      throw new Error(`Node "${docNode.id}" already exists.`);
    }
    if (draft.nodes[docNode.planeId]?.kind !== 'plane') {
      throw new Error(`Plane "${docNode.planeId}" does not exist.`);
    }
    const folder = ensure2DFolderDraft(draft, folderId);
    const attached: SvgDocumentNode = {
      ...docNode,
      name: docNode.name.trim(),
      parentId: folder.id,
      childIds: [...docNode.childIds],
    };
    assertValidSvgDocumentNode(attached);
    draft.nodes[attached.id] = castDraft(attached);
    folder.childIds.push(attached.id);
  });
}

/** Updates SVG Document artboard settings (size, preset, units, viewBox, background, export). */
export function updateSvgDocumentCommand(docId: NodeId, patch: SvgDocumentUpdatePatch): Command {
  return createCommand('draw.updateSvgDocument', 'Update SVG Document', (draft) => {
    const node = draft.nodes[docId];
    if (node?.kind !== 'svg-document') {
      throw new Error(`SVG Document "${docId}" does not exist.`);
    }
    if (patch.planeId !== undefined && draft.nodes[patch.planeId]?.kind !== 'plane') {
      throw new Error(`Plane "${patch.planeId}" does not exist.`);
    }
    const nextWidth = patch.widthMm ?? node.widthMm;
    const nextHeight = patch.heightMm ?? node.heightMm;
    const nextViewBox =
      patch.viewBox ??
      (node.viewBox.autoSync && (patch.widthMm !== undefined || patch.heightMm !== undefined)
        ? defaultSvgDocumentViewBox(nextWidth, nextHeight)
        : node.viewBox);
    const next: SvgDocumentNode = {
      ...node,
      name: patch.name !== undefined ? patch.name.trim() : node.name,
      planeId: patch.planeId ?? node.planeId,
      preset: patch.preset ?? node.preset,
      widthMm: nextWidth,
      heightMm: nextHeight,
      units: patch.units ?? node.units,
      viewBox: nextViewBox,
      background: patch.background ?? node.background,
      exportSettings: patch.exportSettings
        ? { ...node.exportSettings, ...patch.exportSettings }
        : node.exportSettings,
      visible: patch.visible ?? node.visible,
      locked: patch.locked ?? node.locked,
      childIds: [...node.childIds],
    };
    assertValidSvgDocumentNode(next);
    draft.nodes[docId] = castDraft(next);
  });
}

/** Removes an SvgDocumentNode, promoting child sketches up to its parent by default. */
export function removeSvgDocumentCommand(
  docId: NodeId,
  mode: DrawContainerRemoveMode = 'keep-sketches',
): Command {
  return createCommand('draw.removeSvgDocument', 'Remove SVG Document', (draft) => {
    removeDrawContainerDraft(draft, docId, 'svg-document', mode);
  });
}
