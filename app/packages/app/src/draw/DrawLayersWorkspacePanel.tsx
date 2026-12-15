import { useSyncExternalStore, type ReactElement } from 'react';
import {
  find2DFolder,
  is3DSketch,
  isDrawNodeEffectivelyLocked,
  isDrawNodeEffectivelyVisible,
  moveSketchToDrawContainerCommand,
  removeDrawLayerCommand,
  removeSketchFromLayerCommand,
  reorderDrawLayerCommand,
  updateDrawLayerCommand,
  type ProjectDocument,
} from '@3da/core';
import { DrawLayersPanel, type DrawLayerRowItem, type DrawLayerSketchItem } from '@3da/ui';
import type { AppRuntime } from '../runtime';
import {
  closeDrawLayersPanel,
  collectDrawLayerNodes,
  createDrawLayerInStore,
  getDrawLayersUiSnapshot,
  setActiveDrawLayerId,
  subscribeDrawLayersUi,
} from './drawLayersState';
import { collectComponentAnd2DSketchIds } from './drawSketchQuery';

function buildLayerRows(doc: ProjectDocument): readonly DrawLayerRowItem[] {
  return collectDrawLayerNodes(doc).map((layer) => {
    const sketchCount = layer.childIds.filter((cid) => doc.nodes[cid]?.kind === 'sketch').length;
    return {
      id: layer.id,
      name: layer.name,
      color: layer.color,
      visible: layer.visible,
      effectiveVisible: isDrawNodeEffectivelyVisible(doc, layer.id),
      locked: layer.locked,
      sketchCount,
    };
  });
}

function buildSketchItems(doc: ProjectDocument): readonly DrawLayerSketchItem[] {
  const items: DrawLayerSketchItem[] = [];
  for (const id of collectComponentAnd2DSketchIds(doc)) {
    const sk = doc.nodes[id];
    if (sk?.kind !== 'sketch') continue;
    const parent = sk.parentId ? doc.nodes[sk.parentId] : undefined;
    items.push({
      id: sk.id,
      name: sk.name,
      currentLayerId: parent?.kind === 'draw-layer' ? parent.id : null,
      is3d: is3DSketch(sk),
      locked: isDrawNodeEffectivelyLocked(doc, sk.id),
    });
  }
  return items;
}

/** Lazy-loaded Draw Layers panel wired to document DrawLayerNode & Sketch commands. */
export function DrawLayersWorkspacePanel({
  runtime,
}: {
  readonly runtime: AppRuntime;
}): ReactElement {
  const doc = useSyncExternalStore(runtime.store.subscribe, runtime.store.getSnapshot);
  const ui = useSyncExternalStore(subscribeDrawLayersUi, getDrawLayersUiSnapshot);
  const layers = buildLayerRows(doc);
  const sketches = buildSketchItems(doc);

  return (
    <DrawLayersPanel
      layers={layers}
      activeLayerId={ui.activeLayerId}
      sketches={sketches}
      onAddLayer={() => {
        createDrawLayerInStore(runtime);
      }}
      onSelectActiveLayer={(layerId) => {
        setActiveDrawLayerId(layerId === ui.activeLayerId ? null : layerId);
      }}
      onRenameLayer={(layerId, name) => {
        runtime.store.dispatch(updateDrawLayerCommand(layerId, { name }));
      }}
      onReorderLayer={(layerId, direction) => {
        const curDoc = runtime.store.getDocument();
        const layer = curDoc.nodes[layerId];
        if (layer?.kind !== 'draw-layer' || layer.parentId === null) return;
        const parent = curDoc.nodes[layer.parentId];
        if (!parent || !('childIds' in parent)) return;
        const layerPositions = parent.childIds
          .map((cid, i) => (curDoc.nodes[cid]?.kind === 'draw-layer' ? i : -1))
          .filter((i) => i >= 0);
        const pos = layerPositions.indexOf(parent.childIds.indexOf(layerId));
        const targetIndex = pos >= 0 ? layerPositions[pos + direction] : undefined;
        if (targetIndex !== undefined) {
          runtime.store.dispatch(reorderDrawLayerCommand(layerId, targetIndex));
        }
      }}
      onToggleLayerVisible={(layerId) => {
        const layer = runtime.store.getDocument().nodes[layerId];
        if (layer?.kind !== 'draw-layer') return;
        runtime.store.dispatch(updateDrawLayerCommand(layerId, { visible: !layer.visible }));
      }}
      onToggleLayerLocked={(layerId) => {
        const layer = runtime.store.getDocument().nodes[layerId];
        if (layer?.kind !== 'draw-layer') return;
        const nextLocked = !layer.locked;
        runtime.store.dispatch(updateDrawLayerCommand(layerId, { locked: nextLocked }));
        if (nextLocked && ui.activeLayerId === layerId) {
          setActiveDrawLayerId(null);
        }
      }}
      onDeleteLayer={(layerId) => {
        runtime.store.dispatch(removeDrawLayerCommand(layerId, 'keep-sketches'));
        if (ui.activeLayerId === layerId) {
          setActiveDrawLayerId(null);
        }
      }}
      onAssignSketchLayer={(sketchId, targetLayerId) => {
        const curDoc = runtime.store.getDocument();
        if (targetLayerId === null) {
          const folderId = find2DFolder(curDoc)?.id ?? runtime.nextId();
          runtime.store.dispatch(removeSketchFromLayerCommand(sketchId, folderId));
        } else {
          runtime.store.dispatch(moveSketchToDrawContainerCommand(sketchId, targetLayerId));
        }
      }}
      onRemoveSketchFromLayer={(sketchId) => {
        const curDoc = runtime.store.getDocument();
        const folderId = find2DFolder(curDoc)?.id ?? runtime.nextId();
        runtime.store.dispatch(removeSketchFromLayerCommand(sketchId, folderId));
      }}
      onClose={closeDrawLayersPanel}
    />
  );
}
