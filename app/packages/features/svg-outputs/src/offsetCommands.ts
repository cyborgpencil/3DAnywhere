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
import { collectRemovableOutlineEntityIds } from './hatchCommands';
import { resolveRegionOutlineLayer } from './hatchMath';
import { offsetProfileRegions } from './offsetMath';
import { OFFSET_NEW_LAYER_COLOR, OFFSET_NEW_LAYER_NAME, type OffsetOptions } from './offsetTypes';

export type OffsetBuildResult = {
  readonly commands: readonly Command[];
  readonly loopCount: number;
  readonly segmentCount: number;
  readonly exceededCap: boolean;
  readonly isEmpty: boolean;
  readonly targetLayerId: NodeId | null;
};

/** Builds the single-undo command batch for Offset on picked closed regions. */
export function buildOffsetApplyCommands(
  doc: ProjectDocument,
  sketchId: NodeId,
  pickedRegionIds: readonly NodeId[],
  options: OffsetOptions,
  nextId: IdGenerator,
): OffsetBuildResult {
  const empty: OffsetBuildResult = {
    commands: [],
    loopCount: 0,
    segmentCount: 0,
    exceededCap: false,
    isEmpty: false,
    targetLayerId: null,
  };
  const sketch = getSketchNode(doc, sketchId);
  if (!sketch || pickedRegionIds.length === 0) return empty;
  const analysis = detectSketchProfiles(sketch);
  const allRegions = buildProfileRegions(analysis.profiles);
  const byId = new Map(allRegions.map((region) => [region.outer.id, region]));
  const pickedRegions = pickedRegionIds
    .map((id) => byId.get(id))
    .filter((region): region is ProfileRegion => region !== undefined);
  if (pickedRegions.length === 0) return empty;

  const generated = offsetProfileRegions(sketch, pickedRegions, options);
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
      name: nextUniqueLayerName(getSketchLayers(sketch), OFFSET_NEW_LAYER_NAME),
      color: OFFSET_NEW_LAYER_COLOR,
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

/** Dispatches Offset in a single undoable batch on `store`. */
export function applyOffsetRegions(
  store: DocumentStore,
  sketchId: NodeId,
  pickedRegionIds: readonly NodeId[],
  options: OffsetOptions,
  nextId: IdGenerator,
): {
  readonly ok: boolean;
  readonly loopCount: number;
  readonly segmentCount: number;
  readonly exceededCap: boolean;
  readonly isEmpty: boolean;
} {
  const built = buildOffsetApplyCommands(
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
  const ok = store.dispatchBatch('Offset', built.commands);
  return {
    ok,
    loopCount: built.loopCount,
    segmentCount: built.segmentCount,
    exceededCap: false,
    isEmpty: false,
  };
}
