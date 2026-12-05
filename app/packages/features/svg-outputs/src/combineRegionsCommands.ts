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
  type SketchLayer,
} from '@3da/core';
import { buildProfileRegions, detectSketchProfiles, type ProfileRegion } from '@3da/sketch';
import { buildClosedLoopEntities, nextUniqueLayerName } from './artworkShared';
import { combineProfileRegions } from './combineRegionsMath';
import {
  COMBINE_NEW_LAYER_COLOR,
  COMBINE_NEW_LAYER_NAME,
  type CombineRegionsOptions,
} from './combineRegionsTypes';
import { collectRemovableOutlineEntityIds } from './hatchCommands';
import { resolveRegionOutlineLayer } from './hatchMath';

export type CombineRegionsBuildResult = {
  readonly commands: readonly Command[];
  readonly loopCount: number;
  readonly segmentCount: number;
  readonly exceededCap: boolean;
  readonly isEmpty: boolean;
  readonly targetLayerId: NodeId | null;
};

/** Builds the single-undo command batch for Combine regions in pick order. */
export function buildCombineRegionsApplyCommands(
  doc: ProjectDocument,
  sketchId: NodeId,
  pickedRegionIds: readonly NodeId[],
  options: CombineRegionsOptions,
  nextId: IdGenerator,
): CombineRegionsBuildResult {
  const empty: CombineRegionsBuildResult = {
    commands: [],
    loopCount: 0,
    segmentCount: 0,
    exceededCap: false,
    isEmpty: false,
    targetLayerId: null,
  };
  const sketch = getSketchNode(doc, sketchId);
  if (!sketch || pickedRegionIds.length < 2) return empty;
  const analysis = detectSketchProfiles(sketch);
  const allRegions = buildProfileRegions(analysis.profiles);
  const byId = new Map(allRegions.map((region) => [region.outer.id, region]));
  const pickedRegions = pickedRegionIds
    .map((id) => byId.get(id))
    .filter((region): region is ProfileRegion => region !== undefined);
  if (pickedRegions.length < 2) return empty;

  const generated = combineProfileRegions(sketch, pickedRegions, options.operation);
  if (generated.exceededCap || generated.isEmpty || generated.loops.length === 0) {
    return {
      commands: [],
      loopCount: 0,
      segmentCount: generated.segmentCount,
      exceededCap: generated.exceededCap,
      isEmpty: generated.isEmpty,
      targetLayerId: null,
    };
  }

  const commands: Command[] = [];
  let targetLayerId: NodeId;
  if (options.putOn === 'new') {
    const newLayerId = nextId();
    const newLayer: SketchLayer = {
      id: newLayerId,
      name: nextUniqueLayerName(getSketchLayers(sketch), COMBINE_NEW_LAYER_NAME),
      color: COMBINE_NEW_LAYER_COLOR,
      intent: 'cut',
    };
    commands.push(addSketchLayerCommand(sketchId, newLayer, false));
    targetLayerId = newLayerId;
  } else {
    const firstPicked = pickedRegions[0];
    if (!firstPicked) return empty;
    targetLayerId = resolveRegionOutlineLayer(sketch, firstPicked).id;
  }

  const entities = buildClosedLoopEntities(generated.loops, targetLayerId, nextId);
  commands.push(addSketchEntitiesCommand(sketchId, entities));
  if (options.original === 'remove') {
    const removable = collectRemovableOutlineEntityIds(sketch, analysis.profiles, pickedRegions);
    if (removable.length > 0) {
      commands.push(...buildDeleteSketchEntitiesCommands(doc, sketchId, removable));
    }
  }

  return {
    commands,
    loopCount: generated.loops.length,
    segmentCount: generated.segmentCount,
    exceededCap: false,
    isEmpty: false,
    targetLayerId,
  };
}

/** Dispatches Combine regions in a single undoable batch on `store`. */
export function applyCombineRegions(
  store: DocumentStore,
  sketchId: NodeId,
  pickedRegionIds: readonly NodeId[],
  options: CombineRegionsOptions,
  nextId: IdGenerator,
): {
  readonly ok: boolean;
  readonly loopCount: number;
  readonly segmentCount: number;
  readonly exceededCap: boolean;
  readonly isEmpty: boolean;
} {
  const built = buildCombineRegionsApplyCommands(
    store.getDocument(),
    sketchId,
    pickedRegionIds,
    options,
    nextId,
  );
  if (built.exceededCap || built.isEmpty || built.commands.length === 0) {
    return {
      ok: false,
      loopCount: 0,
      segmentCount: built.segmentCount,
      exceededCap: built.exceededCap,
      isEmpty: built.isEmpty,
    };
  }
  const ok = store.dispatchBatch('Combine regions', built.commands);
  return {
    ok,
    loopCount: built.loopCount,
    segmentCount: built.segmentCount,
    exceededCap: false,
    isEmpty: false,
  };
}
