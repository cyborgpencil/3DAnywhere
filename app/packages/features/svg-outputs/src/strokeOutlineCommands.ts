import {
  addSketchEntitiesCommand,
  addSketchLayerCommand,
  buildDeleteSketchEntitiesCommands,
  getSketchLayers,
  getSketchNode,
  type Command,
  type DocumentStore,
  type IdGenerator,
  type NodeId,
  type ProjectDocument,
  type SketchEntity,
  type SketchLayer,
  type SketchNode,
} from '@3da/core';
import { buildClosedLoopEntities, nextUniqueLayerName } from './artworkShared';
import { extractSketchChains } from './strokeOutlineChains';
import { generateStrokeOutlines } from './strokeOutlineMath';
import {
  STROKE_NEW_LAYER_COLOR,
  STROKE_NEW_LAYER_NAME,
  type SketchPathChain,
  type StrokeOutlineOptions,
} from './strokeOutlineTypes';

function entityPointIds(entity: SketchEntity): readonly NodeId[] {
  if (entity.kind === 'line') return [entity.startPointId, entity.endPointId];
  if (entity.kind === 'circle') return [entity.centerPointId];
  if (entity.kind === 'arc') return [entity.startPointId, entity.endPointId, entity.midPointId];
  if (entity.kind === 'spline') return entity.controlPointIds;
  return [];
}

/** Collects curve entities and orphaned non-reference endpoints belonging to `pickedChains`. */
export function collectRemovableChainEntityIds(
  sketch: SketchNode,
  pickedChains: readonly SketchPathChain[],
): readonly NodeId[] {
  const removableCurves = new Set<NodeId>();
  for (const chain of pickedChains) {
    for (const eid of chain.entityIds) {
      const ent = sketch.entities[eid];
      if (ent && ent.reference !== true) removableCurves.add(eid);
    }
  }
  if (removableCurves.size === 0) return [];
  const stillUsedPoints = new Set<NodeId>();
  for (const entity of Object.values(sketch.entities)) {
    if (entity.kind === 'point') {
      if (entity.reference === true) stillUsedPoints.add(entity.id);
      continue;
    }
    if (removableCurves.has(entity.id)) continue;
    for (const pid of entityPointIds(entity)) stillUsedPoints.add(pid);
  }
  const removablePoints: NodeId[] = [];
  for (const eid of removableCurves) {
    const ent = sketch.entities[eid];
    if (!ent) continue;
    for (const pid of entityPointIds(ent)) {
      const pt = sketch.entities[pid];
      if (pt?.kind === 'point' && pt.reference !== true && !stillUsedPoints.has(pid)) {
        stillUsedPoints.add(pid);
        removablePoints.push(pid);
      }
    }
  }
  return [...removableCurves, ...removablePoints];
}

export type StrokeOutlineBuildResult = {
  readonly commands: readonly Command[];
  readonly loopCount: number;
  readonly segmentCount: number;
  readonly exceededCap: boolean;
  readonly targetLayerId: NodeId | null;
};

/** Builds the single-undo command batch for applying Stroke to outline to picked chains. */
export function buildStrokeOutlineApplyCommands(
  doc: ProjectDocument,
  sketchId: NodeId,
  pickedChainIds: readonly string[],
  options: StrokeOutlineOptions,
  nextId: IdGenerator,
): StrokeOutlineBuildResult {
  const sketch = getSketchNode(doc, sketchId);
  if (!sketch || pickedChainIds.length === 0) {
    return { commands: [], loopCount: 0, segmentCount: 0, exceededCap: false, targetLayerId: null };
  }
  const byId = new Map(extractSketchChains(sketch).map((chain) => [chain.id, chain]));
  const pickedChains = pickedChainIds
    .map((id) => byId.get(id))
    .filter((chain): chain is SketchPathChain => chain !== undefined);
  if (pickedChains.length === 0) {
    return { commands: [], loopCount: 0, segmentCount: 0, exceededCap: false, targetLayerId: null };
  }
  const generated = generateStrokeOutlines(pickedChains, options);
  if (generated.exceededCap || generated.loops.length === 0) {
    return {
      commands: [],
      loopCount: 0,
      segmentCount: generated.segmentCount,
      exceededCap: generated.exceededCap,
      targetLayerId: null,
    };
  }
  const commands: Command[] = [];
  let newLayerId: NodeId | null = null;
  if (options.putOn === 'new') {
    newLayerId = nextId();
    const newLayer: SketchLayer = {
      id: newLayerId,
      name: nextUniqueLayerName(getSketchLayers(sketch), STROKE_NEW_LAYER_NAME),
      color: STROKE_NEW_LAYER_COLOR,
      intent: 'cut',
    };
    commands.push(addSketchLayerCommand(sketchId, newLayer, false));
  }
  const entities: SketchEntity[] = [];
  for (const chainResult of generated.chainResults) {
    const layerId = newLayerId ?? chainResult.layerId;
    entities.push(...buildClosedLoopEntities(chainResult.loops, layerId, nextId));
  }
  commands.push(addSketchEntitiesCommand(sketchId, entities));
  if (options.original === 'remove') {
    const removable = collectRemovableChainEntityIds(sketch, pickedChains);
    if (removable.length > 0) {
      commands.push(...buildDeleteSketchEntitiesCommands(doc, sketchId, removable));
    }
  }
  return {
    commands,
    loopCount: generated.loops.length,
    segmentCount: generated.segmentCount,
    exceededCap: false,
    targetLayerId: newLayerId ?? generated.chainResults[0]?.layerId ?? null,
  };
}

/** Dispatches Stroke to outline in a single undoable batch on `store`. */
export function applyStrokeToOutline(
  store: DocumentStore,
  sketchId: NodeId,
  pickedChainIds: readonly string[],
  options: StrokeOutlineOptions,
  nextId: IdGenerator,
): {
  readonly ok: boolean;
  readonly loopCount: number;
  readonly segmentCount: number;
  readonly exceededCap: boolean;
} {
  const built = buildStrokeOutlineApplyCommands(
    store.getDocument(),
    sketchId,
    pickedChainIds,
    options,
    nextId,
  );
  if (built.exceededCap || built.commands.length === 0) {
    return {
      ok: false,
      loopCount: 0,
      segmentCount: built.segmentCount,
      exceededCap: built.exceededCap,
    };
  }
  const ok = store.dispatchBatch('Stroke to outline', built.commands);
  return { ok, loopCount: built.loopCount, segmentCount: built.segmentCount, exceededCap: false };
}
