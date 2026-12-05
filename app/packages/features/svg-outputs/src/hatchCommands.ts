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
  type SketchLineEntity,
  type SketchNode,
  type SketchPointEntity,
} from '@3da/core';
import {
  buildProfileRegions,
  detectSketchProfiles,
  type ClosedProfile,
  type ProfileRegion,
} from '@3da/sketch';
import { generateHatchForRegions, resolveRegionOutlineLayer } from './hatchMath';
import {
  HATCH_NEW_LAYER_COLOR,
  HATCH_NEW_LAYER_NAME,
  type HatchOptions,
  type HatchSegmentMm,
} from './hatchTypes';

function entityPointIds(entity: SketchEntity): readonly NodeId[] {
  if (entity.kind === 'line') return [entity.startPointId, entity.endPointId];
  if (entity.kind === 'circle') return [entity.centerPointId];
  if (entity.kind === 'arc') return [entity.startPointId, entity.endPointId, entity.midPointId];
  if (entity.kind === 'spline') return entity.controlPointIds;
  return [];
}

/**
 * Collects picked regions' outer and hole boundary curves (and newly orphaned endpoints)
 * excluding any curve referenced by an unpicked profile or marked `reference: true`.
 */
export function collectRemovableOutlineEntityIds(
  sketch: SketchNode,
  allProfiles: readonly ClosedProfile[],
  pickedRegions: readonly ProfileRegion[],
): readonly NodeId[] {
  const pickedProfileIds = new Set<string>();
  for (const region of pickedRegions) {
    pickedProfileIds.add(region.outer.id);
    for (const hole of region.holes) pickedProfileIds.add(hole.id);
  }
  const protectedByOtherProfile = new Set<NodeId>();
  for (const profile of allProfiles) {
    if (pickedProfileIds.has(profile.id)) continue;
    for (const eid of profile.entityIds) protectedByOtherProfile.add(eid);
  }
  const removableCurves = new Set<NodeId>();
  for (const region of pickedRegions) {
    const profiles = [region.outer, ...region.holes];
    for (const prof of profiles) {
      for (const eid of prof.entityIds) {
        const ent = sketch.entities[eid];
        if (!ent || ent.reference === true || protectedByOtherProfile.has(eid)) continue;
        removableCurves.add(eid);
      }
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

function nextHatchLayerName(existing: readonly SketchLayer[]): string {
  const used = new Set(existing.map((layer) => layer.name.trim().toLowerCase()));
  if (!used.has(HATCH_NEW_LAYER_NAME.toLowerCase())) return HATCH_NEW_LAYER_NAME;
  let idx = 2;
  while (used.has(`${HATCH_NEW_LAYER_NAME.toLowerCase()} ${String(idx)}`)) {
    idx += 1;
  }
  return `${HATCH_NEW_LAYER_NAME} ${String(idx)}`;
}

function buildHatchSegmentEntities(
  segments: readonly HatchSegmentMm[],
  layerId: NodeId,
  nextId: IdGenerator,
): SketchEntity[] {
  const entities: SketchEntity[] = [];
  for (const seg of segments) {
    const startId = nextId();
    const endId = nextId();
    const lineId = nextId();
    const startPt: SketchPointEntity = {
      id: startId,
      kind: 'point',
      xMm: seg.startMm.x,
      yMm: seg.startMm.y,
      construction: false,
      layerId,
    };
    const endPt: SketchPointEntity = {
      id: endId,
      kind: 'point',
      xMm: seg.endMm.x,
      yMm: seg.endMm.y,
      construction: false,
      layerId,
    };
    const line: SketchLineEntity = {
      id: lineId,
      kind: 'line',
      startPointId: startId,
      endPointId: endId,
      construction: false,
      layerId,
    };
    entities.push(startPt, endPt, line);
  }
  return entities;
}

export type HatchBuildResult = {
  readonly commands: readonly Command[];
  readonly segmentCount: number;
  readonly exceededCap: boolean;
  readonly targetLayerId: NodeId | null;
};

/** Builds the single-undo command batch for applying Hatch fill to picked closed regions. */
export function buildHatchApplyCommands(
  doc: ProjectDocument,
  sketchId: NodeId,
  pickedRegionIds: readonly NodeId[],
  options: HatchOptions,
  nextId: IdGenerator,
): HatchBuildResult {
  const sketch = getSketchNode(doc, sketchId);
  if (!sketch || pickedRegionIds.length === 0) {
    return { commands: [], segmentCount: 0, exceededCap: false, targetLayerId: null };
  }
  const analysis = detectSketchProfiles(sketch);
  const allRegions = buildProfileRegions(analysis.profiles);
  const pickedSet = new Set(pickedRegionIds);
  const pickedRegions = allRegions.filter((region) => pickedSet.has(region.outer.id));
  if (pickedRegions.length === 0) {
    return { commands: [], segmentCount: 0, exceededCap: false, targetLayerId: null };
  }
  const generated = generateHatchForRegions(sketch, pickedRegions, options);
  if (generated.exceededCap || generated.segments.length === 0) {
    return {
      commands: [],
      segmentCount: generated.totalCount,
      exceededCap: generated.exceededCap,
      targetLayerId: null,
    };
  }
  const commands: Command[] = [];
  let targetLayerId: NodeId;
  if (options.putOn === 'new') {
    const newLayerId = nextId();
    const newLayer: SketchLayer = {
      id: newLayerId,
      name: nextHatchLayerName(getSketchLayers(sketch)),
      color: HATCH_NEW_LAYER_COLOR,
      intent: 'engrave',
    };
    commands.push(addSketchLayerCommand(sketchId, newLayer, false));
    targetLayerId = newLayerId;
  } else {
    const firstPicked = pickedRegions[0];
    if (!firstPicked) {
      return { commands: [], segmentCount: 0, exceededCap: false, targetLayerId: null };
    }
    targetLayerId = resolveRegionOutlineLayer(sketch, firstPicked).id;
  }
  const entities = buildHatchSegmentEntities(generated.segments, targetLayerId, nextId);
  commands.push(addSketchEntitiesCommand(sketchId, entities));
  if (options.outline === 'remove') {
    const removable = collectRemovableOutlineEntityIds(sketch, analysis.profiles, pickedRegions);
    if (removable.length > 0) {
      commands.push(...buildDeleteSketchEntitiesCommands(doc, sketchId, removable));
    }
  }
  return {
    commands,
    segmentCount: generated.segments.length,
    exceededCap: false,
    targetLayerId,
  };
}

/** Dispatches Hatch fill in a single undoable batch on `store`. */
export function applyHatchFill(
  store: DocumentStore,
  sketchId: NodeId,
  pickedRegionIds: readonly NodeId[],
  options: HatchOptions,
  nextId: IdGenerator,
): { readonly ok: boolean; readonly segmentCount: number; readonly exceededCap: boolean } {
  const built = buildHatchApplyCommands(
    store.getDocument(),
    sketchId,
    pickedRegionIds,
    options,
    nextId,
  );
  if (built.exceededCap || built.commands.length === 0) {
    return { ok: false, segmentCount: built.segmentCount, exceededCap: built.exceededCap };
  }
  const ok = store.dispatchBatch('Hatch fill', built.commands);
  return { ok, segmentCount: built.segmentCount, exceededCap: false };
}
