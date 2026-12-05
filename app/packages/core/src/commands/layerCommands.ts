import type { NodeId } from '../document/ids';
import {
  DEFAULT_SKETCH_LAYER_ID,
  createDefaultSketchLayer,
  type SketchLayer,
  type SketchLayerIntent,
} from '../document/layers';
import type { MachineExportSettings } from '../document/machineTypes';
import type { ProjectDocument, SketchNode } from '../document/types';
import { createCommand } from './createCommand';
import { castDraft, type Draft } from './immer';
import type { Command } from './types';

export type SketchLayerPatch = {
  readonly name?: string | undefined;
  readonly color?: string | undefined;
  readonly intent?: SketchLayerIntent | undefined;
};

function requireSketch(draft: Draft<ProjectDocument>, sketchId: NodeId): Draft<SketchNode> {
  const node = draft.nodes[sketchId];
  if (node?.kind !== 'sketch') {
    throw new Error(`Sketch "${sketchId}" does not exist.`);
  }
  return node;
}

/** Ensures `sketch.layers` and `sketch.activeLayerId` exist on legacy sketches before layer edits. */
export function ensureSketchLayers(sketch: Draft<SketchNode>): Draft<SketchLayer>[] {
  if (!sketch.layers || sketch.layers.length === 0) {
    sketch.layers = [castDraft(createDefaultSketchLayer())];
  }
  const hasActive =
    sketch.activeLayerId !== undefined &&
    sketch.layers.some((layer) => layer.id === sketch.activeLayerId);
  if (!hasActive) {
    sketch.activeLayerId = sketch.layers[0]?.id ?? DEFAULT_SKETCH_LAYER_ID;
  }
  return sketch.layers;
}

/** Adds a layer to a sketch and optionally activates it. */
export function addSketchLayerCommand(
  sketchId: NodeId,
  layer: SketchLayer,
  activate = true,
): Command {
  const trimmedName = layer.name.trim();
  return createCommand('sketch.addLayer', 'Add sketch layer', (draft) => {
    if (trimmedName.length === 0) {
      throw new Error('Layer name cannot be empty.');
    }
    const sketch = requireSketch(draft, sketchId);
    const layers = ensureSketchLayers(sketch);
    if (layers.some((existing) => existing.id === layer.id)) {
      throw new Error(`Layer "${layer.id}" already exists in sketch "${sketchId}".`);
    }
    layers.push(castDraft({ ...layer, name: trimmedName }));
    if (activate) {
      sketch.activeLayerId = layer.id;
    }
  });
}

/** Updates a layer's name, colour, or intent. */
export function updateSketchLayerCommand(
  sketchId: NodeId,
  layerId: NodeId,
  patch: SketchLayerPatch,
): Command {
  return createCommand('sketch.updateLayer', 'Update sketch layer', (draft) => {
    const sketch = requireSketch(draft, sketchId);
    const layers = ensureSketchLayers(sketch);
    const layer = layers.find((item) => item.id === layerId);
    if (!layer) {
      throw new Error(`Layer "${layerId}" does not exist in sketch "${sketchId}".`);
    }
    if (patch.name !== undefined) {
      const trimmed = patch.name.trim();
      if (trimmed.length === 0) {
        throw new Error('Layer name cannot be empty.');
      }
      layer.name = trimmed;
    }
    if (patch.color !== undefined) {
      layer.color = patch.color;
    }
    if (patch.intent !== undefined) {
      layer.intent = patch.intent;
    }
  });
}

/** Sets the active layer for new geometry in a sketch. */
export function setActiveSketchLayerCommand(sketchId: NodeId, layerId: NodeId): Command {
  return createCommand('sketch.setActiveLayer', 'Set active sketch layer', (draft) => {
    const sketch = requireSketch(draft, sketchId);
    const layers = ensureSketchLayers(sketch);
    if (!layers.some((item) => item.id === layerId)) {
      throw new Error(`Layer "${layerId}" does not exist in sketch "${sketchId}".`);
    }
    sketch.activeLayerId = layerId;
  });
}

/** Moves selected non-reference sketch entities onto a target layer. */
export function moveEntitiesToLayerCommand(
  sketchId: NodeId,
  entityIds: readonly NodeId[],
  layerId: NodeId,
): Command {
  return createCommand('sketch.moveEntitiesToLayer', 'Move selection to layer', (draft) => {
    const sketch = requireSketch(draft, sketchId);
    const layers = ensureSketchLayers(sketch);
    if (!layers.some((item) => item.id === layerId)) {
      throw new Error(`Layer "${layerId}" does not exist in sketch "${sketchId}".`);
    }
    for (const id of entityIds) {
      const entity = sketch.entities[id];
      if (!entity || entity.reference === true) continue;
      entity.layerId = layerId;
    }
  });
}

/** Saves Export for machine settings onto the project document. */
export function setMachineExportSettingsCommand(settings: MachineExportSettings): Command {
  return createCommand('project.setMachineExport', 'Save machine export settings', (draft) => {
    draft.machineExport = castDraft(settings);
  });
}
