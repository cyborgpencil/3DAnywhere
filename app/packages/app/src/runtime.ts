import {
  createDefaultCamera,
  createDocument,
  createDocumentStore,
  createDummyPointTool,
  createId,
  createToolManager,
  createToolRegistry,
  getSketchNode,
  type AppActionId,
  type DocumentStore,
  type IdGenerator,
  type NormalizedIntent,
  type PickResult,
  type Point2D,
  type SnapQueryOptions,
  type SnapResult,
  type ToolEvent,
  type ToolManager,
  type ToolRegistry,
  type Unsubscribe,
  applyViewGestureToCamera,
  type Vec2Mm,
} from '@3da/core';
import { createInputNormalizer, type InputNormalizer, type RawPointerDevice } from '@3da/input';
import {
  createDefaultProjectStorage,
  createLaunchController,
  type LaunchController,
  type ProjectStorage,
} from '@3da/io';
import {
  createSnapSettingsStore,
  pickSketchEntity,
  snapPoint,
  type ManagedSketchSolver,
  type SnapSettingsStore,
} from '@3da/sketch';
import { computePanCamera, computeZoomAtCursor } from '@3da/ui';
import {
  panCameraInViewPlane,
  viewModeFromCamera,
  type CubeFace,
} from '../../features/view-cube/src/index';
import {
  createIdleNodeController,
  type IdleNodeController,
} from '../../features/close-gap/src/index';
import { buildAppKeymap, createFeatureTools } from './manifest';
import type { Kernel } from '@3da/kernel';
import { clearDesktopClipboard } from './desktopActions';
import { attachAppModel, type AppModelRuntime } from './model/attachAppModel';
import {
  createInitialSketchDocument,
  deleteSelectedIdleNode,
  seedActiveSketchInStore,
} from './runtimeHelpers';
import { createRuntimeSolverBridge, type RuntimeSolverState } from './runtimeSolver';
import { CANVAS_PX_PER_MM, getActivePlaneFrame, projectCanvasToSketch } from './sketchProjection';
import { createSketchSelection, type SketchSelection } from './sketchSelection';
import { createModeViewStore, type ModeViewStore } from './modeView/modeViewStore';
import { cancelCameraAnimation } from './cameraAnimation';
import { createSequentialIdGenerator } from './sequentialIds';
import { createViewLockStore } from './viewLockStore';

export { CANVAS_PX_PER_MM, projectCanvasToSketch } from './sketchProjection';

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
  readonly sketchSelection: SketchSelection;
  /** Other-mode objects the user ghosted with the Outliner eye (session only). */
  readonly modeView: ModeViewStore;
  readonly solver: ManagedSketchSolver;
  readonly getSolverState: () => RuntimeSolverState;
  readonly subscribeSolverState: (listener: () => void) => Unsubscribe;
  readonly setCanvasSize: (width: number, height: number) => void;
  readonly getCanvasSize: () => CanvasSize;
  readonly subscribeCanvasSize: (listener: () => void) => Unsubscribe;
  readonly setLastInputDevice: (device: RawPointerDevice) => void;
  readonly getLastInputDevice: () => RawPointerDevice;
  readonly subscribeInputDevice: (listener: () => void) => Unsubscribe;
  readonly getLockedFace: () => CubeFace | null;
  readonly setLockedFace: (face: CubeFace | null) => void;
  readonly subscribeLockedFace: (listener: () => void) => Unsubscribe;
  readonly setActionHandler: (handler: ((action: AppActionId) => boolean) | null) => void;
  readonly runAction: (action: AppActionId) => boolean;
  readonly setTapInterceptor: (handler: ((event: ToolEvent) => boolean) | null) => void;
  readonly deleteSelectedIdleNode: () => boolean;
  readonly dispatchIntent: (intent: NormalizedIntent) => boolean;
  readonly projectToSketch: (pt: Point2D) => Vec2Mm;
  readonly getHarnessCounts: () => HarnessCounts;
  readonly subscribeCounts: (listener: () => void) => Unsubscribe;
  readonly resetForTest: (options?: ResetForTestOptions) => void;
  readonly nextId: IdGenerator;
  readonly model: AppModelRuntime;
};

export type CreateAppRuntimeOptions = {
  readonly enableTestHarness?: boolean | undefined;
  readonly storage?: ProjectStorage | undefined;
  readonly autosaveDebounceMs?: number | undefined;
  readonly solver?: ManagedSketchSolver | undefined;
  readonly kernel?: Kernel | undefined;
  readonly useFakeKernel?: boolean | undefined;
};

export const ACTION_TO_TOOL_ID: Readonly<Partial<Record<AppActionId, string>>> = {
  'tool.line': 'sketch.line',
  'tool.rect': 'sketch.rect',
  'tool.circle': 'sketch.circle',
  'tool.arc': 'sketch.arc',
  'tool.node': 'sketch.node',
  'tool.dimension': 'dimensions.dimension',
  'tool.constrain': '3d-view.constrain',
};

function handleDefaultActionIntent(
  toolManager: ToolManager,
  idleNodeController: IdleNodeController,
  deleteSelected: () => boolean,
  action: AppActionId,
): boolean {
  const mappedToolId = ACTION_TO_TOOL_ID[action];
  if (mappedToolId && toolManager.getActiveTool()?.id !== mappedToolId) {
    idleNodeController.clearSelection();
    toolManager.activate(mappedToolId);
    return true;
  }
  switch (action) {
    case 'edit.undo':
      return toolManager.stepBack() !== 'noop';
    case 'edit.redo':
      return toolManager.stepForward() !== 'noop';
    case 'edit.delete':
      return deleteSelected();
    case 'session.apply':
      return toolManager.apply();
    case 'session.cancel':
      if (toolManager.getActiveTool() === null) return false;
      toolManager.cancel();
      return true;
    case 'tool.leave':
      if (toolManager.getActiveTool() === null) return false;
      toolManager.deactivate();
      return true;
    default:
      return false;
  }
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

function createReactiveValue<T>(initial: T, equals: (a: T, b: T) => boolean = (a, b) => a === b) {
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

function applyViewIntent(
  store: DocumentStore,
  event: Extract<NormalizedIntent, { channel: 'view' }>['event'],
  canvasSize: CanvasSize,
): void {
  cancelCameraAnimation();
  const cam = store.getCamera();
  const inSketch =
    viewModeFromCamera(cam, getActivePlaneFrame(store.getDocument()).normal) === 'sketch';
  if (event.kind === 'orbit') {
    store.setCamera(applyViewGestureToCamera(cam, event));
    return;
  }
  if (inSketch && event.kind === 'pan') {
    store.setCamera(computePanCamera(cam, event.delta, CANVAS_PX_PER_MM));
    return;
  }
  if (inSketch && event.kind === 'zoom') {
    store.setCamera(
      computeZoomAtCursor(cam, event.scaleFactor, event.center, canvasSize, CANVAS_PX_PER_MM),
    );
    return;
  }
  if (event.kind === 'pan') {
    store.setCamera(panCameraInViewPlane(cam, event.delta, CANVAS_PX_PER_MM));
    return;
  }
  store.setCamera(applyViewGestureToCamera(cam, event));
}

function createRuntimeDispatcher(deps: {
  readonly store: DocumentStore;
  readonly toolManager: ToolManager;
  readonly idleNodeController: IdleNodeController;
  readonly sketchSelection: SketchSelection;
  readonly projectToSketch: (pt: Point2D) => Vec2Mm;
  readonly getCanvasSize: () => CanvasSize;
  readonly tracker: ReturnType<typeof createHarnessTracker>;
  readonly getActionHandler: () => ((action: AppActionId) => boolean) | null;
  readonly getTapInterceptor: () => ((event: ToolEvent) => boolean) | null;
  readonly deleteSelectedIdleNode: () => boolean;
}): (intent: NormalizedIntent) => boolean {
  return (intent) => {
    if (intent.channel === 'tool') {
      if (intent.event.kind === 'tap' && deps.getTapInterceptor()?.(intent.event)) {
        deps.tracker.recordToolEvent(undefined);
        return true;
      }
      if (deps.toolManager.getActiveTool() !== null) {
        deps.sketchSelection.clear();
        deps.toolManager.handleInput(intent.event);
      } else {
        const consumed = deps.sketchSelection.handle(intent.event);
        if (!consumed) {
          deps.idleNodeController.handleInput(intent.event);
          if (intent.event.kind === 'tap') deps.sketchSelection.syncTap(intent.event.position);
        }
      }
      const nextHover =
        intent.event.kind === 'hover'
          ? deps.projectToSketch(intent.event.position)
          : intent.event.kind === 'hoverEnd'
            ? null
            : undefined;
      deps.tracker.recordToolEvent(nextHover);
      return true;
    }
    if (intent.channel === 'view') {
      applyViewIntent(deps.store, intent.event, deps.getCanvasSize());
      deps.tracker.recordViewEvent();
      return true;
    }
    const handler = deps.getActionHandler();
    if (handler) {
      return handler(intent.action);
    }
    return handleDefaultActionIntent(
      deps.toolManager,
      deps.idleNodeController,
      deps.deleteSelectedIdleNode,
      intent.action,
    );
  };
}

function createPickAdapter(
  store: DocumentStore,
  projectToSketch: (pt: Point2D) => Vec2Mm,
  getViewScale: () => number,
): (point: Point2D) => PickResult {
  return (point) => {
    const doc = store.getDocument();
    const activeSketch =
      doc.activeSketchId !== null ? (getSketchNode(doc, doc.activeSketchId) ?? null) : null;
    return pickSketchEntity(activeSketch, projectToSketch(point), getViewScale());
  };
}

function createRuntimeServices(
  options: CreateAppRuntimeOptions | undefined,
  idGenRef: { current: IdGenerator },
  canvasSizeState: ReturnType<typeof createReactiveValue<CanvasSize>>,
) {
  const store = createDocumentStore(createInitialSketchDocument());
  const storage = options?.storage ?? createDefaultProjectStorage();
  const launch = createLaunchController({
    store,
    storage,
    debounceMs: options?.autosaveDebounceMs,
  });
  const snapSettings = createSnapSettingsStore();
  const solverBridge = createRuntimeSolverBridge(store, options?.solver);
  const projectToSketch = (pt: Point2D): Vec2Mm =>
    projectCanvasToSketch(
      pt,
      canvasSizeState.get(),
      store.getCamera(),
      getActivePlaneFrame(store.getDocument()),
    );
  const getViewScale = (): number => CANVAS_PX_PER_MM * store.getCamera().zoom;
  const registry = createToolRegistry([
    ...createFeatureTools(),
    ...(HARNESS_BUILD && options?.enableTestHarness ? [createDummyPointTool()] : []),
  ]);
  const snap = createSnapAdapter(store, snapSettings, getViewScale);
  const pick = createPickAdapter(store, projectToSketch, getViewScale);
  const toolManager = createToolManager({
    store,
    registry,
    nextId: () => idGenRef.current(),
    projectToSketch,
    snap,
    pick,
    solver: solverBridge.toolSolverFacade,
  });
  const idleNodeController = createIdleNodeController({
    store,
    projectToSketch,
    snap,
    getViewScalePxPerMm: getViewScale,
    solver: solverBridge.solver,
  });
  const viewLock = createViewLockStore(store);
  const normalizer = createInputNormalizer({
    keymap: buildAppKeymap(),
    hasActiveTool: () => toolManager.getActiveTool() !== null,
    isViewLocked: () => viewLock.getLockedFace() !== null,
    canDragSelectionAt: (pt) => idleNodeController.canDragSelectionAt(pt),
  });
  return {
    store,
    storage,
    launch,
    snapSettings,
    solverBridge,
    projectToSketch,
    registry,
    toolManager,
    idleNodeController,
    normalizer,
    viewLock,
  };
}

function resetRuntimeForTest(
  svc: ReturnType<typeof createRuntimeServices>,
  sketchSelection: SketchSelection,
  idGenRef: { current: IdGenerator },
  tracker: ReturnType<typeof createHarnessTracker>,
  resetOptions: ResetForTestOptions | undefined,
): void {
  svc.idleNodeController.clearSelection();
  sketchSelection.clear();
  clearDesktopClipboard(svc.store);
  svc.toolManager.deactivate({ force: 'discard' });
  svc.normalizer.reset();
  idGenRef.current = resetOptions?.deterministicIds ? createSequentialIdGenerator() : createId;
  svc.store.replaceDocument(createDocument({ idGenerator: idGenRef.current }), 'Test reset');
  if (resetOptions?.withActiveSketch !== false)
    seedActiveSketchInStore(svc.store, idGenRef.current);
  svc.store.setCamera(createDefaultCamera());
  svc.viewLock.clearAll();
  svc.solverBridge.recompute();
  tracker.reset();
}

/** Test-only tools exist in dev, `--mode test` and Vitest builds only (dropped from production). */
const HARNESS_BUILD =
  import.meta.env.DEV || import.meta.env.MODE === 'test' || Boolean(import.meta.env.VITEST);

export function createAppRuntime(options?: CreateAppRuntimeOptions): AppRuntime {
  const idGenRef: { current: IdGenerator } = { current: createId };
  const canvasSizeState = createReactiveValue<CanvasSize>(
    { width: 752, height: 835 },
    (a, b) => a.width === b.width && a.height === b.height,
  );
  const deviceState = createReactiveValue<RawPointerDevice>('mouse');
  const tracker = createHarnessTracker();
  const svc = createRuntimeServices(options, idGenRef, canvasSizeState);
  let actionHandler: ((action: AppActionId) => boolean) | null = null;
  let tapInterceptor: ((event: ToolEvent) => boolean) | null = null;
  const sketchSelection = createSketchSelection({
    getDocument: () => svc.store.getDocument(),
    getCamera: () => svc.store.getCamera(),
    getCanvasSize: canvasSizeState.get,
    getDevice: deviceState.get,
    getIdlePointId: () => svc.idleNodeController.getSnapshot().selectedPointId,
    projectToSketch: svc.projectToSketch,
  });
  const deleteIdle = (): boolean => deleteSelectedIdleNode(svc.store, svc.idleNodeController);
  const dispatchIntent = createRuntimeDispatcher({
    store: svc.store,
    toolManager: svc.toolManager,
    idleNodeController: svc.idleNodeController,
    sketchSelection,
    projectToSketch: svc.projectToSketch,
    getCanvasSize: canvasSizeState.get,
    tracker,
    getActionHandler: () => actionHandler,
    getTapInterceptor: () => tapInterceptor,
    deleteSelectedIdleNode: deleteIdle,
  });
  const model = attachAppModel(svc.store, options);
  const modeView = createModeViewStore();
  return {
    store: svc.store,
    registry: svc.registry,
    toolManager: svc.toolManager,
    normalizer: svc.normalizer,
    storage: svc.storage,
    launch: svc.launch,
    snapSettings: svc.snapSettings,
    idleNodeController: svc.idleNodeController,
    sketchSelection,
    modeView,
    solver: svc.solverBridge.solver,
    getSolverState: svc.solverBridge.getState,
    subscribeSolverState: svc.solverBridge.subscribe,
    setCanvasSize: (width, height) => {
      canvasSizeState.set({ width, height });
    },
    getCanvasSize: canvasSizeState.get,
    subscribeCanvasSize: canvasSizeState.subscribe,
    setLastInputDevice: deviceState.set,
    getLastInputDevice: deviceState.get,
    subscribeInputDevice: deviceState.subscribe,
    getLockedFace: svc.viewLock.getLockedFace,
    setLockedFace: svc.viewLock.setLockedFace,
    subscribeLockedFace: svc.viewLock.subscribe,
    setActionHandler: (handler) => {
      actionHandler = handler;
    },
    runAction: (action) => actionHandler?.(action) ?? false,
    setTapInterceptor: (handler) => {
      tapInterceptor = handler;
    },
    deleteSelectedIdleNode: deleteIdle,
    dispatchIntent,
    projectToSketch: svc.projectToSketch,
    getHarnessCounts: tracker.getCounts,
    subscribeCounts: tracker.subscribe,
    nextId: () => idGenRef.current(),
    model,
    resetForTest: (resetOptions) => {
      modeView.reset();
      resetRuntimeForTest(svc, sketchSelection, idGenRef, tracker, resetOptions);
    },
  };
}
