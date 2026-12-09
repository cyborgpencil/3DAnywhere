import {
  addSketchConstraintCommand,
  addSketchEntitiesCommand,
  addSketchLayerCommand,
  getActiveSketchLayerId,
  getSketchLayers,
  getSketchNode,
  type Command,
  type DocumentStore,
  type IdGenerator,
  type NodeId,
  type ProjectDocument,
  type SketchEntity,
  type SketchLayer,
  type Vec2Mm,
} from '@3da/core';
import {
  TRACE_MAX_NODES,
  TRACE_NEW_LAYER_COLOR,
  TRACE_NEW_LAYER_NAME,
  type TraceLayerTarget,
  type TraceResult,
} from './traceTypes';

export type TraceApplyBuildResult = {
  readonly commands: readonly Command[];
  readonly entityCount: number;
  readonly constraintCount: number;
  readonly targetLayerId: NodeId | null;
  readonly exceededCap: boolean;
};

function pointKey(pt: Vec2Mm): string {
  return `${pt.x.toFixed(3)},${pt.y.toFixed(3)}`;
}

function nextUniqueTraceLayerName(existing: readonly SketchLayer[]): string {
  const names = new Set(existing.map((l) => l.name.toLowerCase()));
  if (!names.has(TRACE_NEW_LAYER_NAME.toLowerCase())) return TRACE_NEW_LAYER_NAME;
  for (let i = 2; i < 100; i += 1) {
    const cand = `${TRACE_NEW_LAYER_NAME} ${String(i)}`;
    if (!names.has(cand.toLowerCase())) return cand;
  }
  return `${TRACE_NEW_LAYER_NAME} ${String(Date.now())}`;
}

function appendPrimitiveEntities(
  prim: TraceResult['primitives'][number],
  sketchId: NodeId,
  targetLayerId: NodeId,
  nextId: IdGenerator,
  ensurePoint: (pt: Vec2Mm) => NodeId,
  entities: SketchEntity[],
  constraintCommands: Command[],
): void {
  if (prim.kind === 'line') {
    const startPointId = ensurePoint(prim.start);
    const endPointId = ensurePoint(prim.end);
    if (startPointId === endPointId) return;
    const lineId = nextId();
    entities.push({
      id: lineId,
      kind: 'line',
      startPointId,
      endPointId,
      construction: false,
      layerId: targetLayerId,
    });
    if (prim.straightenConstraint) {
      constraintCommands.push(
        addSketchConstraintCommand(sketchId, {
          id: nextId(),
          kind: prim.straightenConstraint,
          entityIds: [lineId],
        }),
      );
    }
    return;
  }
  if (prim.kind === 'arc') {
    entities.push({
      id: nextId(),
      kind: 'arc',
      startPointId: ensurePoint(prim.start),
      midPointId: ensurePoint(prim.mid),
      endPointId: ensurePoint(prim.end),
      construction: false,
      layerId: targetLayerId,
    });
    return;
  }
  if (prim.kind === 'circle') {
    entities.push({
      id: nextId(),
      kind: 'circle',
      centerPointId: ensurePoint(prim.center),
      diameterMm: prim.radiusMm * 2,
      construction: false,
      layerId: targetLayerId,
    });
    return;
  }
  const firstCtrl = prim.controlPoints[0];
  const pts = prim.closed && firstCtrl ? [...prim.controlPoints, firstCtrl] : prim.controlPoints;
  const controlPointIds = pts.map((pt) => ensurePoint(pt));
  if (controlPointIds.length >= 2) {
    entities.push({
      id: nextId(),
      kind: 'spline',
      controlPointIds,
      construction: false,
      curveMode: 'through',
      layerId: targetLayerId,
    });
  }
}

function buildEntitiesForTracePrimitives(
  sketchId: NodeId,
  result: TraceResult,
  targetLayerId: NodeId,
  nextId: IdGenerator,
): { readonly entities: readonly SketchEntity[]; readonly constraintCommands: readonly Command[] } {
  const pointMap = new Map<string, NodeId>();
  const entities: SketchEntity[] = [];
  const constraintCommands: Command[] = [];
  const ensurePoint = (pt: Vec2Mm): NodeId => {
    const k = pointKey(pt);
    const existingId = pointMap.get(k);
    if (existingId) return existingId;
    const id = nextId();
    pointMap.set(k, id);
    entities.push({
      id,
      kind: 'point',
      xMm: pt.x,
      yMm: pt.y,
      construction: false,
      layerId: targetLayerId,
    });
    return id;
  };
  for (const prim of result.primitives) {
    appendPrimitiveEntities(
      prim,
      sketchId,
      targetLayerId,
      nextId,
      ensurePoint,
      entities,
      constraintCommands,
    );
  }
  return { entities, constraintCommands };
}

/** Builds a single-undo command batch adding traced entities and optional H/V constraints. */
export function buildTraceApplyCommands(
  doc: ProjectDocument,
  sketchId: NodeId,
  result: TraceResult,
  options: {
    readonly putOn: TraceLayerTarget;
    readonly selectedLayerId?: NodeId | undefined;
    readonly allowOverCap?: boolean | undefined;
  },
  nextId: IdGenerator,
): TraceApplyBuildResult {
  const empty: TraceApplyBuildResult = {
    commands: [],
    entityCount: 0,
    constraintCount: 0,
    targetLayerId: null,
    exceededCap: false,
  };
  const sketch = getSketchNode(doc, sketchId);
  if (!sketch || result.primitives.length === 0) return empty;
  if (result.nodeCount > TRACE_MAX_NODES && !options.allowOverCap) {
    return { ...empty, exceededCap: true };
  }

  const commands: Command[] = [];
  let targetLayerId: NodeId;
  if (options.putOn === 'new') {
    const newId = nextId();
    const layer: SketchLayer = {
      id: newId,
      name: nextUniqueTraceLayerName(getSketchLayers(sketch)),
      color: TRACE_NEW_LAYER_COLOR,
      intent: 'cut',
    };
    commands.push(addSketchLayerCommand(sketchId, layer, false));
    targetLayerId = newId;
  } else {
    targetLayerId = options.selectedLayerId ?? getActiveSketchLayerId(sketch);
  }

  const { entities, constraintCommands } = buildEntitiesForTracePrimitives(
    sketchId,
    result,
    targetLayerId,
    nextId,
  );
  if (entities.length === 0) return empty;
  commands.push(addSketchEntitiesCommand(sketchId, entities), ...constraintCommands);
  return {
    commands,
    entityCount: entities.length,
    constraintCount: constraintCommands.length,
    targetLayerId,
    exceededCap: false,
  };
}

/** Dispatches traced geometry + H/V constraints as one undoable document batch. */
export function applyTraceResult(
  store: DocumentStore,
  sketchId: NodeId,
  result: TraceResult,
  options: {
    readonly putOn: TraceLayerTarget;
    readonly selectedLayerId?: NodeId | undefined;
    readonly allowOverCap?: boolean | undefined;
  },
  nextId: IdGenerator,
): {
  readonly ok: boolean;
  readonly entityCount: number;
  readonly constraintCount: number;
  readonly exceededCap: boolean;
} {
  const built = buildTraceApplyCommands(store.getDocument(), sketchId, result, options, nextId);
  if (built.exceededCap) {
    return { ok: false, entityCount: 0, constraintCount: 0, exceededCap: true };
  }
  if (built.commands.length === 0) {
    return { ok: false, entityCount: 0, constraintCount: 0, exceededCap: false };
  }
  const ok = store.dispatchBatch('Trace image', built.commands);
  return {
    ok,
    entityCount: ok ? built.entityCount : 0,
    constraintCount: ok ? built.constraintCount : 0,
    exceededCap: false,
  };
}
