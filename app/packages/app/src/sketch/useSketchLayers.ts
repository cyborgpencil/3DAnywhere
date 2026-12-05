import {
  addSketchLayerCommand,
  getActiveSketchLayerId,
  getSketchLayers,
  getSketchNode,
  moveEntitiesToLayerCommand,
  nextDefaultLayerSpec,
  resolveEntityLayerId,
  setActiveSketchLayerCommand,
  updateSketchLayerCommand,
  type NodeId,
  type SketchLayerIntent,
  type SketchNode,
} from '@3da/core';
import { detectOpenChainPaths, detectSketchProfiles } from '@3da/sketch';
import type { SketchLayersSectionProps, SketchLayerView } from '@3da/ui';
import type { AppRuntime } from '../runtime';
import type { useRuntimeSubscriptions } from '../sketchControllerHelpers';

type LayerCounts = {
  loops: number;
  paths: number;
};

function countSketchItemsByLayer(sketch: SketchNode): ReadonlyMap<NodeId, LayerCounts> {
  const counts = new Map<NodeId, LayerCounts>();
  const bump = (layerId: NodeId, field: 'loops' | 'paths'): void => {
    const cur = counts.get(layerId) ?? { loops: 0, paths: 0 };
    cur[field] += 1;
    counts.set(layerId, cur);
  };
  const layerOfFirst = (entityIds: readonly NodeId[]): NodeId | null => {
    for (const id of entityIds) {
      const ent = sketch.entities[id];
      if (ent) return resolveEntityLayerId(sketch, ent);
    }
    return null;
  };
  const analysis = detectSketchProfiles(sketch);
  for (const profile of analysis.profiles) {
    const lid = layerOfFirst(profile.entityIds);
    if (lid) bump(lid, 'loops');
  }
  for (const chain of detectOpenChainPaths(sketch)) {
    const lid = layerOfFirst(chain.entityIds ?? []);
    if (lid) bump(lid, 'paths');
  }
  for (const entity of Object.values(sketch.entities)) {
    if (entity.kind === 'spline' && !entity.construction && !entity.reference) {
      bump(resolveEntityLayerId(sketch, entity), 'paths');
    }
  }
  return counts;
}

function formatLayerCount(counts: LayerCounts | undefined): string {
  if (!counts || (counts.loops === 0 && counts.paths === 0)) return '0';
  const parts: string[] = [];
  if (counts.loops > 0) {
    parts.push(`${String(counts.loops)} ${counts.loops === 1 ? 'loop' : 'loops'}`);
  }
  if (counts.paths > 0) {
    parts.push(`${String(counts.paths)} ${counts.paths === 1 ? 'path' : 'paths'}`);
  }
  return parts.join(' · ');
}

function resolveSelectedEntityIds(
  sketch: SketchNode,
  rt: ReturnType<typeof useRuntimeSubscriptions>,
): readonly NodeId[] {
  const ids = rt.sketchSelection.entityIds.filter((id) => {
    const ent = sketch.entities[id];
    return ent !== undefined && ent.reference !== true;
  });
  if (ids.length > 0) return ids;
  const ptId = rt.idleNode.selectedPointId;
  const ptEnt = ptId ? sketch.entities[ptId] : undefined;
  if (ptId && ptEnt && ptEnt.reference !== true) {
    return [ptId];
  }
  return [];
}

function commonLayerId(sketch: SketchNode, entityIds: readonly NodeId[]): NodeId | null {
  if (entityIds.length === 0) return null;
  let common: NodeId | null = null;
  for (const id of entityIds) {
    const ent = sketch.entities[id];
    if (!ent) continue;
    const lid = resolveEntityLayerId(sketch, ent);
    if (common === null) common = lid;
    else if (common !== lid) return null;
  }
  return common;
}

/** Builds Features-panel SketchLayersSection props when a sketch is active. */
export function buildSketchLayersProps(
  runtime: AppRuntime,
  rt: ReturnType<typeof useRuntimeSubscriptions>,
): SketchLayersSectionProps | undefined {
  const sketchId = rt.doc.activeSketchId;
  if (!sketchId) return undefined;
  const sketch = getSketchNode(rt.doc, sketchId);
  if (!sketch) return undefined;

  const layers = getSketchLayers(sketch);
  const activeLayerId = getActiveSketchLayerId(sketch);
  const counts = countSketchItemsByLayer(sketch);
  const selectedIds = resolveSelectedEntityIds(sketch, rt);

  const views: SketchLayerView[] = layers.map((layer) => ({
    id: layer.id,
    name: layer.name,
    color: layer.color,
    intent: layer.intent,
    countLabel: formatLayerCount(counts.get(layer.id)),
    active: layer.id === activeLayerId,
  }));

  return {
    sketchName: sketch.name,
    layers: views,
    selectionCount: selectedIds.length,
    selectionLayerId: commonLayerId(sketch, selectedIds),
    onSelectLayer: (layerId) => {
      runtime.store.dispatch(setActiveSketchLayerCommand(sketch.id, layerId));
    },
    onAddLayer: () => {
      const current = getSketchNode(runtime.store.getDocument(), sketch.id);
      const existing = current ? getSketchLayers(current) : layers;
      const spec = nextDefaultLayerSpec(existing);
      runtime.store.dispatch(
        addSketchLayerCommand(sketch.id, { id: runtime.nextId(), ...spec }, true),
      );
    },
    onRenameLayer: (layerId, name) => {
      runtime.store.dispatch(updateSketchLayerCommand(sketch.id, layerId, { name }));
    },
    onChangeLayerColor: (layerId, color) => {
      runtime.store.dispatch(updateSketchLayerCommand(sketch.id, layerId, { color }));
    },
    onChangeLayerIntent: (layerId, intent: SketchLayerIntent) => {
      runtime.store.dispatch(updateSketchLayerCommand(sketch.id, layerId, { intent }));
    },
    onMoveSelectionToLayer: (layerId) => {
      const latestSketch = getSketchNode(runtime.store.getDocument(), sketch.id);
      if (!latestSketch) return;
      const latestSelected = resolveSelectedEntityIds(latestSketch, rt);
      if (latestSelected.length === 0) return;
      runtime.store.dispatch(moveEntitiesToLayerCommand(sketch.id, latestSelected, layerId));
    },
  };
}
