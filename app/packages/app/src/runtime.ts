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
  getSketchNode,
  setActiveSketchCommand,
  type AppActionId,
  type DocumentStore,
  type IdGenerator,
  type NormalizedIntent,
  type Point2D,
  type SnapQueryOptions,
  type SnapResult,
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
import { createSnapSettingsStore, snapPoint, type SnapSettingsStore } from '@3da/sketch';
import {
  createIdleNodeController,
  type IdleNodeController,
} from '../../features/close-gap/src/index';
import { createFeatureTools } from './manifest';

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
  readonly snapSettings: SnapSettingsStore;
  readonly idleNodeController: IdleNodeController;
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

const ACTION_TO_TOOL_ID: Readonly<Partial<Record<AppActionId, string>>> = {
  'tool.line': 'sketch.line',
  'tool.rect': 'sketch.rect',
  'tool.circle': 'sketch.circle',
  'tool.arc': 'sketch.arc',
  'tool.node': 'sketch.node',
};

function handleActionIntent(
  toolManager: ToolManager,
  idleNodeController: IdleNodeController,
  action: AppActionId,
): void {
  const mappedToolId = ACTION_TO_TOOL_ID[action];
  if (mappedToolId && toolManager.getActiveTool()?.id !== mappedToolId) {
    idleNodeController.clearSelection();
    toolManager.activate(mappedToolId);
    return;
  }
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

function createSnapAdapter(
  store: DocumentStore,
  snapSettings: SnapSettingsStore,
  getViewScale: () => number,
): (pointMm: Vec2Mm, snapOptions?: SnapQueryOptions) => SnapResult {
  return (pointMm, snapOptions) => {
    const doc = store.getDocument();
    const activeSketch =
      doc.activeSketchId !== null ? (getSketchNode(doc, doc.activeSketchId) ?? null) : null;
    return snapPoint({
      pointMm,
      sketch: activeSketch,
      settings: snapSettings.getSettings(),
      viewScalePxPerMm: getViewScale(),
      options: snapOptions,
    });
  };
}

function createIntentDispatcher(deps: {
  readonly store: DocumentStore;
  readonly toolManager: ToolManager;
  readonly idleNodeController: IdleNodeController;
  readonly projectToSketch: (pt: Point2D) => Vec2Mm;
  readonly onToolEvent: (lastHoverMm: Vec2Mm | null | undefined) => void;
  readonly onViewEvent: () => void;
}): (intent: NormalizedIntent) => void {
  return (intent) => {
    if (intent.channel === 'tool') {
      if (deps.toolManager.getActiveTool() !== null) {
        deps.toolManager.handleInput(intent.event);
      } else {
        deps.idleNodeController.handleInput(intent.event);
      }
      const nextHover =
        intent.event.kind === 'hover'
          ? deps.projectToSketch(intent.event.position)
          : intent.event.kind === 'hoverEnd'
            ? null
            : undefined;
      deps.onToolEvent(nextHover);
      return;
    }
    if (intent.channel === 'view') {
      deps.store.setCamera(applyViewGestureToCamera(deps.store.getCamera(), intent.event));
      deps.onViewEvent();
      return;
    }
    handleActionIntent(deps.toolManager, deps.idleNodeController, intent.action);
  };
}

function createHarnessTracker() {
  let counts: HarnessCounts = { toolEventCount: 0, viewGestureCount: 0, lastHoverMm: null };
  const listeners = new Set<() => void>();
  const notify = (): void => {
    for (const listener of [...listeners]) {
      listener();
    }
  };
  return {
    getCounts: (): HarnessCounts => counts,
    subscribe: (listener: () => void): Unsubscribe => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    recordToolEvent: (nextHover: Vec2Mm | null | undefined): void => {
      counts = {
        ...counts,
        toolEventCount: counts.toolEventCount + 1,
        lastHoverMm: nextHover === undefined ? counts.lastHoverMm : nextHover,
      };
      notify();
    },
    recordViewEvent: (): void => {
      counts = { ...counts, viewGestureCount: counts.viewGestureCount + 1 };
      notify();
    },
    reset: (): void => {
      counts = { toolEventCount: 0, viewGestureCount: 0, lastHoverMm: null };
      notify();
    },
  };
}

/** Creates the app-level document store, tool manager, storage, and input normalizer wiring. */
export function createAppRuntime(options?: CreateAppRuntimeOptions): AppRuntime {
  const idGenRef: { current: IdGenerator } = { current: createId };
  let canvasSize: CanvasSize = { width: 752, height: 835 };
  const tracker = createHarnessTracker();
  const store = createDocumentStore();
  const storage = options?.storage ?? createDefaultProjectStorage();
  const launch = createLaunchController({
    store,
    storage,
    debounceMs: options?.autosaveDebounceMs,
  });
  const snapSettings = createSnapSettingsStore();
  const projectToSketch = (pt: Point2D): Vec2Mm => projectCanvasToSketch(pt, canvasSize);
  const getViewScale = (): number => CANVAS_PX_PER_MM * store.getCamera().zoom;
  const snap = createSnapAdapter(store, snapSettings, getViewScale);
  const registry = createToolRegistry([
    ...createFeatureTools(),
    ...(options?.enableTestHarness ? [createDummyPointTool()] : []),
  ]);
  const toolManager = createToolManager({
    store,
    registry,
    nextId: () => idGenRef.current(),
    projectToSketch,
    snap,
  });
  const idleNodeController = createIdleNodeController({
    store,
    projectToSketch,
    snap,
    getViewScalePxPerMm: getViewScale,
  });
  const normalizer = createInputNormalizer({
    hasActiveTool: () => toolManager.getActiveTool() !== null,
    canDragSelectionAt: (pt) => idleNodeController.canDragSelectionAt(pt),
  });
  const dispatchIntent = createIntentDispatcher({
    store,
    toolManager,
    idleNodeController,
    projectToSketch,
    onToolEvent: tracker.recordToolEvent,
    onViewEvent: tracker.recordViewEvent,
  });

  return {
    store,
    registry,
    toolManager,
    normalizer,
    storage,
    launch,
    snapSettings,
    idleNodeController,
    setCanvasSize: (width, height) => {
      canvasSize = { width, height };
    },
    dispatchIntent,
    getHarnessCounts: tracker.getCounts,
    subscribeCounts: tracker.subscribe,
    resetForTest: (resetOptions) => {
      idleNodeController.clearSelection();
      toolManager.deactivate({ force: 'discard' });
      normalizer.reset();
      resetRuntimeDocument(store, idGenRef, resetOptions);
      tracker.reset();
    },
  };
}
