import {
  DEFAULT_WORKSPACE_NAVIGATION,
  addNodeCommand,
  createDocument,
  findBasePlaneId,
  getSketchNode,
  isDrawNodeEffectivelyLocked,
  isFeatureEnabled,
  deleteSketchConstraintCommand,
  removeSketchDimensionCommand,
  removeSketchEntityCommand,
  setActiveSketchCommand,
  type Command,
  type DocumentStore,
  type IdGenerator,
  type NodeId,
  type ProjectDocument,
  type SketchNode,
  type Unsubscribe,
  type WorkspaceNavigation,
} from '@3da/core';
import { resolveNavigationConfig, type InputNormalizer, type KeyBinding } from '@3da/input';
import { notifyLockedSketchEdit } from './draw/drawLayersState';

export function createReactiveValue<T>(
  initial: T,
  equals: (a: T, b: T) => boolean = (a, b) => a === b,
) {
  let value = initial;
  const listeners = new Set<() => void>();
  return {
    get: (): T => value,
    set: (next: T): void => {
      if (equals(value, next)) {
        return;
      }
      value = next;
      for (const listener of [...listeners]) {
        listener();
      }
    },
    subscribe: (listener: () => void): Unsubscribe => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}

/** Reactive navigation preset state updating @3da/input normalizer profiles + keymap cleanly. */
export function createNavigationPrefsController(
  normalizer: InputNormalizer,
  baseKeymap: readonly KeyBinding[],
) {
  let prefs: WorkspaceNavigation = DEFAULT_WORKSPACE_NAVIGATION;
  const listeners = new Set<() => void>();
  return {
    get: () => prefs,
    getZoomToCursor: () => prefs.zoomToCursor,
    set: (next: WorkspaceNavigation): void => {
      prefs = next;
      const cfg = resolveNavigationConfig(next);
      normalizer.setConfig({ profiles: cfg.profiles, keymap: [...baseKeymap, ...cfg.extraKeymap] });
      for (const listener of [...listeners]) listener();
    },
    subscribe: (listener: () => void): Unsubscribe => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}

/** Creates an initial project document with Sketch 1 active on the XY base plane. */
export function createInitialSketchDocument(idGenerator?: IdGenerator): ProjectDocument {
  const baseDoc = createDocument({
    name: 'Untitled.3da',
    ...(idGenerator ? { idGenerator } : {}),
  });
  const xyPlaneId = findBasePlaneId(baseDoc, 'XY');
  if (!xyPlaneId) {
    return baseDoc;
  }
  const sketchId = idGenerator ? idGenerator() : `${baseDoc.id}-sk1`;
  const sketch: SketchNode = {
    id: sketchId,
    kind: 'sketch',
    name: 'Sketch 1',
    parentId: baseDoc.activeComponentId,
    visible: true,
    locked: false,
    planeId: xyPlaneId,
    entities: {},
    dimensions: {},
    constraints: {},
  };
  const comp = baseDoc.nodes[baseDoc.activeComponentId];
  if (comp?.kind !== 'component') {
    return baseDoc;
  }
  return {
    ...baseDoc,
    activeSketchId: sketchId,
    nodes: {
      ...baseDoc.nodes,
      [baseDoc.activeComponentId]: {
        ...comp,
        childIds: [...comp.childIds, sketchId],
      },
      [sketchId]: sketch,
    },
  };
}

/** Seeds Sketch 1 into an existing store (used by test reset). */
export function seedActiveSketchInStore(store: DocumentStore, nextId: IdGenerator): void {
  const doc = store.getDocument();
  const xyPlaneId = findBasePlaneId(doc, 'XY');
  if (!xyPlaneId) {
    return;
  }
  const sketchId = nextId();
  store.dispatchBatch('Init Sketch 1', [
    addNodeCommand({
      id: sketchId,
      kind: 'sketch',
      name: 'Sketch 1',
      parentId: doc.activeComponentId,
      visible: true,
      locked: false,
      planeId: xyPlaneId,
      entities: {},
      dimensions: {},
      constraints: {},
    }),
    setActiveSketchCommand(sketchId),
  ]);
  store.replaceDocument(store.getDocument(), 'Test reset');
}

/** Builds undoable commands to remove a sketch point and any dependent entities/dimensions/constraints. */
export function buildDeleteSelectedPointCommands(
  doc: ProjectDocument,
  pointId: NodeId,
): readonly Command[] {
  if (doc.activeSketchId === null) {
    return [];
  }
  const sketch = getSketchNode(doc, doc.activeSketchId);
  if (!sketch || sketch.entities[pointId]?.kind !== 'point') {
    return [];
  }
  if (sketch.entities[pointId].reference === true) {
    return [];
  }

  const removedEntityIds = new Set<NodeId>([pointId]);
  for (const entity of Object.values(sketch.entities)) {
    if (
      (entity.kind === 'line' &&
        (entity.startPointId === pointId || entity.endPointId === pointId)) ||
      (entity.kind === 'circle' && entity.centerPointId === pointId) ||
      (entity.kind === 'arc' &&
        (entity.startPointId === pointId ||
          entity.endPointId === pointId ||
          entity.midPointId === pointId)) ||
      (entity.kind === 'spline' && entity.controlPointIds.includes(pointId))
    ) {
      if (entity.reference === true) {
        return [];
      }
      removedEntityIds.add(entity.id);
    }
  }

  const commands: Command[] = [];
  for (const dim of Object.values(sketch.dimensions)) {
    if (dim.entityIds.some((id) => removedEntityIds.has(id))) {
      commands.push(removeSketchDimensionCommand(sketch.id, dim.id));
    }
  }
  for (const con of Object.values(sketch.constraints)) {
    if (con.entityIds.some((id) => removedEntityIds.has(id))) {
      commands.push(deleteSketchConstraintCommand(sketch.id, con.id));
    }
  }
  for (const entityId of removedEntityIds) {
    if (entityId !== pointId) {
      commands.push(removeSketchEntityCommand(sketch.id, entityId));
    }
  }
  commands.push(removeSketchEntityCommand(sketch.id, pointId));
  return commands;
}

/** Deletes the idle-selected sketch point and the curves that use it. */
export function deleteSelectedIdleNode(
  store: DocumentStore,
  idle: {
    getSnapshot: () => { readonly selectedPointId: string | null };
    clearSelection: () => void;
  },
): boolean {
  const doc = store.getDocument();
  if (
    isFeatureEnabled('drawMode') &&
    doc.activeSketchId !== null &&
    isDrawNodeEffectivelyLocked(doc, doc.activeSketchId)
  ) {
    notifyLockedSketchEdit();
    return false;
  }
  const selectedId = idle.getSnapshot().selectedPointId;
  if (!selectedId) return false;
  const commands = buildDeleteSelectedPointCommands(doc, selectedId);
  const committed = commands.length > 0 && store.dispatchBatch('Delete selected node', commands);
  if (committed) idle.clearSelection();
  return committed;
}

/** Publishes start/end/pulse viewport interaction signals for adaptive render quality. */
export function createInteractionChannel() {
  const listeners = new Set<(event: 'start' | 'end' | 'pulse') => void>();
  const emit = (event: 'start' | 'end' | 'pulse'): void => {
    for (const listener of listeners) listener(event);
  };
  return {
    subscribe: (listener: (event: 'start' | 'end' | 'pulse') => void): Unsubscribe => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    onInteractionChange: (interacting: boolean): void => {
      emit(interacting ? 'start' : 'end');
    },
    onInteractionPulse: (): void => {
      emit('pulse');
    },
  };
}

export function createRenderTracker() {
  let count = 0;
  return {
    recordAppRender: () => {
      count += 1;
    },
    getAppRenderCount: () => count,
    resetAppRenderCount: () => {
      count = 0;
    },
  };
}

export function resetAuxStores(aux: {
  readonly modeView: { readonly reset: () => void };
  readonly modeHost: { readonly reset: () => void };
  readonly featureHostRegistry: { readonly reset: () => void };
  readonly compute: { readonly cancelAll: () => void; readonly clearCache: () => void };
  readonly pickState: { readonly reset: () => void };
  readonly measureTwoPoint: { readonly reset: () => void };
}): void {
  aux.modeView.reset();
  aux.modeHost.reset();
  aux.featureHostRegistry.reset();
  aux.compute.cancelAll();
  aux.compute.clearCache();
  aux.pickState.reset();
  aux.measureTwoPoint.reset();
}
