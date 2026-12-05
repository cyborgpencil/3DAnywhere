import type { NodeId } from './ids';
import type { SketchEntity, SketchNode } from './types';

export type SketchLayerIntent = 'cut' | 'engrave' | 'score' | 'draw' | 'extrude';

export type SketchLayer = {
  readonly id: NodeId;
  readonly name: string;
  readonly color: string;
  readonly intent: SketchLayerIntent;
};

export const DEFAULT_SKETCH_LAYER_ID: NodeId = 'layer-cut';
export const DEFAULT_SKETCH_LAYER_COLOR = '#e5534b';

export const SKETCH_LAYER_INTENTS: readonly SketchLayerIntent[] = [
  'cut',
  'engrave',
  'score',
  'draw',
  'extrude',
];

export const SKETCH_LAYER_PALETTE = [
  '#e5534b',
  '#ff8a3d',
  '#e3b341',
  '#a371f7',
  '#2ec4c6',
  '#57ab5a',
  '#539bf5',
] as const;

const DEFAULT_LAYER_PRESETS: readonly {
  readonly name: string;
  readonly color: string;
  readonly intent: SketchLayerIntent;
}[] = [
  { name: 'Cut', color: '#e5534b', intent: 'cut' },
  { name: 'Engrave', color: '#ff8a3d', intent: 'engrave' },
  { name: 'Score', color: '#e3b341', intent: 'score' },
  { name: 'Draw', color: '#a371f7', intent: 'draw' },
  { name: 'Extrude', color: '#2ec4c6', intent: 'extrude' },
];

/** Default first layer created on every new sketch (and fallback for older documents). */
export function createDefaultSketchLayer(): SketchLayer {
  return {
    id: DEFAULT_SKETCH_LAYER_ID,
    name: 'Cut',
    color: DEFAULT_SKETCH_LAYER_COLOR,
    intent: 'cut',
  };
}

/** Returns a sketch's ordered layer list, falling back to the single default Cut layer. */
export function getSketchLayers(sketch: SketchNode): readonly SketchLayer[] {
  return sketch.layers && sketch.layers.length > 0 ? sketch.layers : [createDefaultSketchLayer()];
}

/** Returns the active layer id on a sketch, defaulting to the first layer id. */
export function getActiveSketchLayerId(sketch: SketchNode): NodeId {
  const layers = getSketchLayers(sketch);
  if (sketch.activeLayerId && layers.some((layer) => layer.id === sketch.activeLayerId)) {
    return sketch.activeLayerId;
  }
  return layers[0]?.id ?? DEFAULT_SKETCH_LAYER_ID;
}

/** Resolves an entity's layer id, defaulting missing or unknown layer ids to the first layer. */
export function resolveEntityLayerId(sketch: SketchNode, entity: SketchEntity): NodeId {
  const layers = getSketchLayers(sketch);
  if (entity.layerId && layers.some((layer) => layer.id === entity.layerId)) {
    return entity.layerId;
  }
  return layers[0]?.id ?? DEFAULT_SKETCH_LAYER_ID;
}

/** Resolves the SketchLayer record owning an entity. */
export function resolveEntityLayer(sketch: SketchNode, entity: SketchEntity): SketchLayer {
  const layers = getSketchLayers(sketch);
  const id = resolveEntityLayerId(sketch, entity);
  return layers.find((layer) => layer.id === id) ?? layers[0] ?? createDefaultSketchLayer();
}

/** Picks the next default layer name, colour, and intent when adding a new layer. */
export function nextDefaultLayerSpec(existing: readonly SketchLayer[]): {
  readonly name: string;
  readonly color: string;
  readonly intent: SketchLayerIntent;
} {
  const usedNames = new Set(existing.map((layer) => layer.name.trim().toLowerCase()));
  for (const preset of DEFAULT_LAYER_PRESETS) {
    if (!usedNames.has(preset.name.toLowerCase())) {
      return preset;
    }
  }
  let idx = existing.length + 1;
  while (usedNames.has(`layer ${String(idx)}`)) {
    idx += 1;
  }
  const color =
    SKETCH_LAYER_PALETTE[existing.length % SKETCH_LAYER_PALETTE.length] ??
    DEFAULT_SKETCH_LAYER_COLOR;
  return { name: `Layer ${String(idx)}`, color, intent: 'cut' };
}
