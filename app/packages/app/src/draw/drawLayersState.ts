import {
  addDrawLayerCommand,
  addSvgDocumentCommand,
  autoSendSketchTo2DCommand,
  createDefaultSvgDocumentDefaults,
  createSketchCommand,
  ensure2DFolderCommand,
  find2DFolder,
  findBasePlaneId,
  isContainerNode,
  isDrawNodeEffectivelyLocked,
  isFeatureEnabled,
  isNodeInside2DFolder,
  moveSketchToDrawContainerCommand,
  type DrawLayerNode,
  type NodeId,
  type ProjectDocument,
  type SvgDocumentNode,
  type SvgDocumentPresetId,
} from '@3da/core';
import type { AppRuntime } from '../runtime';

export type DrawLayersUiSnapshot = {
  readonly open: boolean;
  readonly activeLayerId: NodeId | null;
  readonly documentPanelOpen: boolean;
  readonly activeDocumentId: NodeId | null;
};

let snapshot: DrawLayersUiSnapshot = {
  open: false,
  activeLayerId: null,
  documentPanelOpen: false,
  activeDocumentId: null,
};
const listeners = new Set<() => void>();
let lockedToastHandler: (() => void) | null = null;
let lastLockedToastMs = 0;

function emit(): void {
  for (const listener of listeners) listener();
}

export function getDrawLayersUiSnapshot(): DrawLayersUiSnapshot {
  return snapshot;
}

export function subscribeDrawLayersUi(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function openDrawLayersPanel(): void {
  if (snapshot.open) return;
  snapshot = { ...snapshot, open: true };
  emit();
}

export function closeDrawLayersPanel(): void {
  if (!snapshot.open) return;
  snapshot = { ...snapshot, open: false };
  emit();
}

export function toggleDrawLayersPanel(): void {
  snapshot = { ...snapshot, open: !snapshot.open };
  emit();
}

export function setActiveDrawLayerId(layerId: NodeId | null): void {
  if (snapshot.activeLayerId === layerId) return;
  snapshot = { ...snapshot, activeLayerId: layerId };
  emit();
}

export function openDocumentSettingsPanel(docId?: NodeId | null): void {
  const nextDocId = docId !== undefined ? docId : snapshot.activeDocumentId;
  if (snapshot.documentPanelOpen && snapshot.activeDocumentId === nextDocId) return;
  snapshot = { ...snapshot, documentPanelOpen: true, activeDocumentId: nextDocId };
  emit();
}

export function closeDocumentSettingsPanel(): void {
  if (!snapshot.documentPanelOpen) return;
  snapshot = { ...snapshot, documentPanelOpen: false };
  emit();
}

export function setActiveSvgDocumentId(docId: NodeId | null): void {
  if (snapshot.activeDocumentId === docId) return;
  snapshot = { ...snapshot, activeDocumentId: docId };
  emit();
}

export function resetDrawLayersUi(): void {
  snapshot = {
    open: false,
    activeLayerId: null,
    documentPanelOpen: false,
    activeDocumentId: null,
  };
  emit();
}

export function registerLockedSketchToast(handler: (() => void) | null): () => void {
  lockedToastHandler = handler;
  return () => {
    if (lockedToastHandler === handler) {
      lockedToastHandler = null;
    }
  };
}

export function notifyLockedSketchEdit(): void {
  const now = Date.now();
  if (now - lastLockedToastMs < 400) return;
  lastLockedToastMs = now;
  lockedToastHandler?.();
}

const LAYER_COLORS: readonly string[] = [
  '#2ec4b6',
  '#ff9f1c',
  '#4ea8de',
  '#9b5de5',
  '#f15bb5',
  '#8ac926',
];

/** Collects ordered DrawLayerNode entries nested anywhere under the built-in 2D folder. */
export function collectDrawLayerNodes(doc: ProjectDocument): readonly DrawLayerNode[] {
  const folder = find2DFolder(doc);
  if (!folder) return [];
  const layers: DrawLayerNode[] = [];
  const walk = (containerId: NodeId): void => {
    const container = doc.nodes[containerId];
    if (!container || !isContainerNode(container)) return;
    for (const childId of container.childIds) {
      const child = doc.nodes[childId];
      if (!child) continue;
      if (child.kind === 'draw-layer') {
        layers.push(child);
      } else if (child.kind === 'svg-document') {
        walk(child.id);
      }
    }
  };
  walk(folder.id);
  return layers;
}

/** Returns the active layer ID if it exists and is effectively unlocked. */
export function resolveActiveUnlockedLayerId(doc: ProjectDocument): NodeId | undefined {
  const activeId = snapshot.activeLayerId;
  if (!activeId) return undefined;
  const node = doc.nodes[activeId];
  if (node?.kind !== 'draw-layer' || isDrawNodeEffectivelyLocked(doc, activeId)) {
    return undefined;
  }
  return activeId;
}

/** Ensures the 2D folder exists and adds a new DrawLayerNode in one undoable batch, setting it active. */
export function createDrawLayerInStore(runtime: AppRuntime, customName?: string): NodeId {
  const doc = runtime.store.getDocument();
  const existingLayers = collectDrawLayerNodes(doc);
  const existing2d = find2DFolder(doc);
  const layerId = runtime.nextId();
  const folderId = existing2d?.id ?? runtime.nextId();
  const name =
    customName && customName.trim().length > 0
      ? customName.trim()
      : `Layer ${String(existingLayers.length + 1)}`;
  const color = LAYER_COLORS[existingLayers.length % LAYER_COLORS.length] ?? '#2ec4b6';
  const layerInput = {
    id: layerId,
    name,
    color,
    intent: 'cut' as const,
  };
  if (existing2d) {
    runtime.store.dispatch(addDrawLayerCommand(layerInput, folderId));
  } else {
    runtime.store.dispatchBatch(`Add layer "${name}"`, [
      ensure2DFolderCommand(folderId),
      addDrawLayerCommand(layerInput, folderId),
    ]);
  }
  setActiveDrawLayerId(layerId);
  return layerId;
}

/** Collects ordered SvgDocumentNode entries inside the built-in 2D folder (or anywhere in doc). */
export function collectSvgDocumentNodes(doc: ProjectDocument): readonly SvgDocumentNode[] {
  const out: SvgDocumentNode[] = [];
  const seen = new Set<NodeId>();
  const folder = find2DFolder(doc);
  if (folder) {
    for (const childId of folder.childIds) {
      const child = doc.nodes[childId];
      if (child?.kind === 'svg-document' && !seen.has(child.id)) {
        seen.add(child.id);
        out.push(child);
      }
    }
  }
  for (const node of Object.values(doc.nodes)) {
    if (node.kind === 'svg-document' && !seen.has(node.id)) {
      seen.add(node.id);
      out.push(node);
    }
  }
  return out;
}

/** Returns the active SVG Document ID (or single unlocked document) if unlocked, else undefined. */
export function resolveActiveUnlockedDocumentId(doc: ProjectDocument): NodeId | undefined {
  const activeId = snapshot.activeDocumentId;
  if (activeId) {
    const node = doc.nodes[activeId];
    if (node?.kind === 'svg-document' && !isDrawNodeEffectivelyLocked(doc, activeId)) {
      return activeId;
    }
    return undefined;
  }
  const docs = collectSvgDocumentNodes(doc).filter((d) => !isDrawNodeEffectivelyLocked(doc, d.id));
  return docs.length === 1 ? docs[0]?.id : undefined;
}

/** Creates an SvgDocumentNode under the 2D folder in one undoable step and activates it. */
export function createSvgDocumentInStore(
  runtime: AppRuntime,
  preset: SvgDocumentPresetId = 'a4',
): NodeId | null {
  const doc = runtime.store.getDocument();
  const planeId = findBasePlaneId(doc, 'XY');
  if (!planeId) return null;
  const existingDocs = collectSvgDocumentNodes(doc);
  const existing2d = find2DFolder(doc);
  const docId = runtime.nextId();
  const folderId = existing2d?.id ?? runtime.nextId();
  const defaults = createDefaultSvgDocumentDefaults(preset);
  const svgDoc: SvgDocumentNode = {
    id: docId,
    kind: 'svg-document',
    name: `Document ${String(existingDocs.length + 1)}`,
    parentId: folderId,
    planeId,
    visible: true,
    locked: false,
    childIds: [],
    ...defaults,
  };
  const ok = runtime.store.dispatch(addSvgDocumentCommand(svgDoc, folderId));
  if (!ok) return null;
  openDocumentSettingsPanel(docId);
  return docId;
}

/** Creates and activates a new Sketch inside `svgDocId` in 1 atomic undo step. */
export function createSketchInsideDocument(runtime: AppRuntime, svgDocId: NodeId): NodeId | null {
  const doc = runtime.store.getDocument();
  const svgDoc = doc.nodes[svgDocId];
  if (svgDoc?.kind !== 'svg-document') return null;
  if (isDrawNodeEffectivelyLocked(doc, svgDocId)) {
    notifyLockedSketchEdit();
    return null;
  }
  const sketchId = runtime.nextId();
  const ok = runtime.store.dispatchBatch(`New sketch in "${svgDoc.name}"`, [
    createSketchCommand({ id: sketchId, planeId: svgDoc.planeId, activate: true }),
    moveSketchToDrawContainerCommand(sketchId, svgDoc.id),
  ]);
  if (!ok) return null;
  setActiveSvgDocumentId(svgDoc.id);
  return sketchId;
}

/**
 * Auto-sends the given (or currently active) non-empty sketch into the Outliner 2D folder
 * (or active unlocked DrawLayerNode / SvgDocumentNode) in 1 atomic undo step without breaking Part feature refs.
 */
export function autoSendFinishedSketchTo2D(
  runtime: AppRuntime,
  sketchId?: NodeId | null,
  options?: { readonly transient?: boolean | undefined },
): boolean {
  if (!isFeatureEnabled('drawMode')) return false;
  const doc = runtime.store.getDocument();
  const targetId = sketchId ?? doc.activeSketchId;
  if (!targetId) return false;
  const sketch = doc.nodes[targetId];
  if (sketch?.kind !== 'sketch') return false;
  if (Object.keys(sketch.entities).length === 0) return false;
  if (isNodeInside2DFolder(doc, targetId)) return false;
  const targetLayerId = resolveActiveUnlockedLayerId(doc);
  const targetDocumentId = targetLayerId ? undefined : resolveActiveUnlockedDocumentId(doc);
  const folderId = find2DFolder(doc)?.id ?? runtime.nextId();
  const cmd = autoSendSketchTo2DCommand(targetId, {
    folderId,
    ...(targetLayerId ? { targetLayerId } : {}),
    ...(targetDocumentId ? { targetDocumentId } : {}),
  });
  if (options?.transient) {
    runtime.store.applyTransient(cmd);
    return true;
  }
  return runtime.store.dispatch(cmd);
}
