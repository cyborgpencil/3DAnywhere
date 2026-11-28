import {
  addNodeCommand,
  applyViewGestureToCamera,
  createDefaultCamera,
  createDocument,
  createDocumentStore,
  createDummyPointTool,
  createId,
  createToolManager,
  createToolRegistry,
  setActiveSketchCommand,
  type AppActionId,
  type DocumentStore,
  type IdGenerator,
  type NormalizedIntent,
  type Point2D,
  type ToolManager,
  type ToolRegistry,
  type Unsubscribe,
  type Vec2Mm,
} from '@3da/core';
import { createInputNormalizer, type InputNormalizer } from '@3da/input';
import {
  createDefaultProjectStorage,
  createLaunchController,
  type LaunchController,
  type ProjectStorage,
} from '@3da/io';

export const CANVAS_PX_PER_MM = 4;

export type CanvasSize = {
  readonly width: number;
  readonly height: number;
};

export type HarnessCounts = {
  readonly toolEventCount: number;
  readonly viewGestureCount: number;
  readonly lastHoverMm: Vec2Mm | null;
};

export type ResetForTestOptions = {
  readonly deterministicIds?: boolean | undefined;
  readonly withActiveSketch?: boolean | undefined;
};

export type AppRuntime = {
  readonly store: DocumentStore;
  readonly registry: ToolRegistry;
  readonly toolManager: ToolManager;
  readonly normalizer: InputNormalizer;
  readonly storage: ProjectStorage;
  readonly launch: LaunchController;
  readonly setCanvasSize: (width: number, height: number) => void;
  readonly dispatchIntent: (intent: NormalizedIntent) => void;
  readonly getHarnessCounts: () => HarnessCounts;
  readonly subscribeCounts: (listener: () => void) => Unsubscribe;
  readonly resetForTest: (options?: ResetForTestOptions) => void;
};

export type CreateAppRuntimeOptions = {
  readonly enableTestHarness?: boolean | undefined;
  readonly storage?: ProjectStorage | undefined;
  readonly autosaveDebounceMs?: number | undefined;
};

function roundMm(value: number): number {
  return Math.round(value * 100) / 100;
}

/** Converts CSS-pixel canvas coordinates to 2D sketch millimetres (Y-up, integer center origin). */
export function projectCanvasToSketch(point: Point2D, size: CanvasSize): Vec2Mm {
  const originX = Math.floor(size.width / 2);
  const originY = Math.floor(size.height / 2);
  return {
    x: roundMm((point.x - originX) / CANVAS_PX_PER_MM),
    y: roundMm((originY - point.y) / CANVAS_PX_PER_MM),
  };
}

function createSequentialIdGenerator(): IdGenerator {
  let counter = 0;
  return () => {
    counter += 1;
    return `id-${String(counter)}`;
  };
}

function handleActionIntent(toolManager: ToolManager, action: AppActionId): void {
  switch (action) {
    case 'edit.undo':
      toolManager.stepBack();
      break;
    case 'edit.redo':
      toolManager.stepForward();
      break;
    case 'session.apply':
      toolManager.apply();
      break;
    case 'session.cancel':
      toolManager.cancel();
      break;
    case 'tool.leave':
      toolManager.deactivate();
      break;
    default:
      break;
  }
}

function resetRuntimeDocument(
  store: DocumentStore,
  idGenRef: { current: IdGenerator },
  resetOptions: ResetForTestOptions | undefined,
): void {
  idGenRef.current = resetOptions?.deterministicIds ? createSequentialIdGenerator() : createId;
  const baseDoc = createDocument({ idGenerator: idGenRef.current });
  store.replaceDocument(baseDoc, 'Test reset');
  if (resetOptions?.withActiveSketch !== false) {
    const xyPlane = Object.values(baseDoc.nodes).find(
      (n) => n.kind === 'plane' && n.source.kind === 'base' && n.source.plane === 'XY',
    );
    if (xyPlane) {
      const sketchId = idGenRef.current();
      store.dispatchBatch('Init Sketch 1', [
        addNodeCommand({
          id: sketchId,
          kind: 'sketch',
          name: 'Sketch 1',
          parentId: baseDoc.activeComponentId,
          visible: true,
          locked: false,
          planeId: xyPlane.id,
          entities: {},
          dimensions: {},
          constraints: {},
        }),
        setActiveSketchCommand(sketchId),
      ]);
      store.replaceDocument(store.getDocument(), 'Test reset');
    }
  }
  store.setCamera(createDefaultCamera());
}

/** Creates the app-level document store, tool manager, storage, and input normalizer wiring. */
export function createAppRuntime(options?: CreateAppRuntimeOptions): AppRuntime {
  const idGenRef: { current: IdGenerator } = { current: createId };
  let canvasSize: CanvasSize = { width: 752, height: 835 };
  let counts: HarnessCounts = { toolEventCount: 0, viewGestureCount: 0, lastHoverMm: null };
  const countListeners = new Set<() => void>();

  const notifyCounts = (): void => {
    for (const listener of [...countListeners]) {
      listener();
    }
  };

  const store = createDocumentStore();
  const storage = options?.storage ?? createDefaultProjectStorage();
  const launch = createLaunchController({
    store,
    storage,
    debounceMs: options?.autosaveDebounceMs,
  });
  const registry = createToolRegistry(options?.enableTestHarness ? [createDummyPointTool()] : []);
  const toolManager = createToolManager({
    store,
    registry,
    nextId: () => idGenRef.current(),
    projectToSketch: (pt) => projectCanvasToSketch(pt, canvasSize),
  });
  const normalizer = createInputNormalizer({
    hasActiveTool: () => toolManager.getActiveTool() !== null,
  });

  return {
    store,
    registry,
    toolManager,
    normalizer,
    storage,
    launch,
    setCanvasSize: (width, height) => {
      canvasSize = { width, height };
    },
    dispatchIntent: (intent) => {
      if (intent.channel === 'tool') {
        toolManager.handleInput(intent.event);
        const lastHoverMm =
          intent.event.kind === 'hover'
            ? projectCanvasToSketch(intent.event.position, canvasSize)
            : intent.event.kind === 'hoverEnd'
              ? null
              : counts.lastHoverMm;
        counts = { ...counts, toolEventCount: counts.toolEventCount + 1, lastHoverMm };
        notifyCounts();
        return;
      }
      if (intent.channel === 'view') {
        store.setCamera(applyViewGestureToCamera(store.getCamera(), intent.event));
        counts = { ...counts, viewGestureCount: counts.viewGestureCount + 1 };
        notifyCounts();
        return;
      }
      handleActionIntent(toolManager, intent.action);
    },
    getHarnessCounts: () => counts,
    subscribeCounts: (listener) => {
      countListeners.add(listener);
      return () => {
        countListeners.delete(listener);
      };
    },
    resetForTest: (resetOptions) => {
      toolManager.deactivate({ force: 'discard' });
      normalizer.reset();
      resetRuntimeDocument(store, idGenRef, resetOptions);
      counts = { toolEventCount: 0, viewGestureCount: 0, lastHoverMm: null };
      notifyCounts();
    },
  };
}
