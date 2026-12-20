import { setImportedBodies } from './files/importRegistry';
import { syncOpenedProjectAssets } from './files/reloadImportedAttachments';
import { resetDrawLayersUi } from './draw/drawLayersState';
import { createWorkspaceBridge, type WorkspaceBridge } from './workspaceState/workspaceBridge';
import {
  DEFAULT_MAX_UNDO_BYTES,
  DEFAULT_MAX_UNDO_DEPTH,
  createDefaultCamera,
  createDocument,
  createDocumentStore,
  createFeatureHostRegistry,
  createId,
  createImperativeCameraHost,
  isFeatureEnabled,
  isGizmoCameraLocked,
  resetGizmoCameraLocks,
  type AppActionId,
  type CameraState,
  type DocumentStore,
  type FeatureHostRegistry,
  type IdGenerator,
  type ImperativeCameraHost,
  type NodeId,
  type NormalizedIntent,
  type Point2D,
  type ToolEvent,
  type ToolManager,
  type ToolRegistry,
  type Unsubscribe,
  type Vec2Mm,
  type WorkspaceNavigation,
} from '@3da/core';
import { createJobManager, type JobManager } from '@3da/compute';
import { createInputNormalizer, type InputNormalizer, type RawPointerDevice } from '@3da/input';
import {
  createDefaultProjectStorage,
  createLaunchController,
  type LaunchController,
  type ProjectStorage,
} from '@3da/io';
import {
  createSnapSettingsStore,
  type AsyncSketchSolver,
  type ManagedSketchSolver,
  type SnapSettingsStore,
} from '@3da/sketch';
import {
  type CubeFace,
  type NamedView,
  type SnapTempGridState,
} from '../../features/view-cube/src/index';
import { type IdleNodeController } from '../../features/close-gap/src/index';
import { buildAppKeymap } from './manifest';
import type { Kernel } from '@3da/kernel';
import { clearDesktopClipboard } from './desktopActions';
import { attachAppModel, type AppModelRuntime } from './model/attachAppModel';
import {
  createInitialSketchDocument,
  createInteractionChannel,
  createNavigationPrefsController,
  createReactiveValue,
  createRenderTracker,
  deleteSelectedIdleNode,
  resetAuxStores,
  seedActiveSketchInStore,
} from './runtimeHelpers';
import { createRuntimeSolverBridge, type RuntimeSolverState } from './runtimeSolver';
import { createSketchSelection, type SketchSelection } from './sketchSelection';
import { createModeViewStore, type ModeViewStore } from './modeView/modeViewStore';
import { createModeSessionHost, type ModeSessionHost } from './modes/sessionHost';
import {
  createToolPanelRegistry,
  type ToolPanelRegistry,
} from './workspaceState/toolPanelRegistry';
import { createPickStore, type PickStore } from './modeView/pickStore';
import { createTwoPointStore, type TwoPointStore } from './measure/measureTwoPointStore';
import {
  createHarnessTracker,
  createRuntimeDispatcher,
  createRuntimeHooks,
} from './runtimeDispatch';
import { createSequentialIdGenerator } from './sequentialIds';
import { isCameraAnimating } from './cameraAnimation';
import { createViewLockStore } from './viewLockStore';
import { createViewSnapGridStore } from './viewSnapGridStore';

export { CANVAS_PX_PER_MM, projectCanvasToSketch } from './sketchProjection';
export { ACTION_TO_TOOL_ID } from './runtimeDispatch';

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
  /** Schema 2 workspace section: capture, restore on open, and its own autosave. */
  readonly workspace: WorkspaceBridge;
  readonly launch: LaunchController;
  readonly snapSettings: SnapSettingsStore;
  readonly idleNodeController: IdleNodeController;
  readonly sketchSelection: SketchSelection;
  /** Other-mode objects the user ghosted with the Outliner eye (session only). */
  readonly modeView: ModeViewStore;
  /** Shared coordinator for mode sessions and per-mode UI state across switches. */
  readonly modeHost: ModeSessionHost;
  /** Tracks feature-owned sessions registered through the P3-B Feature Host API. */
  readonly featureHostRegistry: FeatureHostRegistry;
  /** Shared multi-lane compute worker job manager and derived-result LRU cache. */
  readonly compute: JobManager;
  /** Dynamic panel-adapter registry contributed by lazily loaded modes. */
  readonly toolPanelRegistry: ToolPanelRegistry;
  /** Session-only ghost hover / pick and the hover label (cleared with the mode view). */
  readonly pickState: PickStore;
  /** Part-mode 2-point Measure: mode, snaps, pending pair and the saved list (autosaved with the workspace). */
  readonly measureTwoPoint: TwoPointStore;
  readonly solver: ManagedSketchSolver;
  readonly asyncSolver: AsyncSketchSolver;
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
  readonly getSnapTempGrid: () => SnapTempGridState | null;
  readonly setSnapTempGrid: (view: NamedView, targetCamera: CameraState) => void;
  readonly clearSnapTempGrid: () => void;
  readonly subscribeSnapTempGrid: (listener: () => void) => Unsubscribe;
  readonly getNavigationPrefs: () => WorkspaceNavigation;
  readonly setNavigationPrefs: (next: WorkspaceNavigation) => void;
  readonly subscribeNavigationPrefs: (listener: () => void) => Unsubscribe;
  readonly setActionHandler: (handler: ((action: AppActionId) => boolean) | null) => void;
  readonly runAction: (action: AppActionId) => boolean;
  readonly setTapInterceptor: (handler: ((event: ToolEvent) => boolean) | null) => void;
  readonly setSketch3DEventInterceptor: (handler: ((event: ToolEvent) => boolean) | null) => void;
  readonly setToolEventInterceptor: (handler: ((event: ToolEvent) => boolean) | null) => void;
  /** Sees idle (no tool) hover and hover-end events after the sketch handlers: lights ghosts in 3D. */
  readonly setHoverObserver: (handler: ((event: ToolEvent) => void) | null) => void;
  readonly deleteSelectedIdleNode: () => boolean;
  readonly dispatchIntent: (intent: NormalizedIntent) => boolean;
  readonly projectToSketch: (pt: Point2D) => Vec2Mm;
  readonly getHarnessCounts: () => HarnessCounts;
  readonly subscribeCounts: (listener: () => void) => Unsubscribe;
  readonly subscribeInteraction: (
    listener: (event: 'start' | 'end' | 'pulse') => void,
  ) => Unsubscribe;
  readonly notifyInteractionPulse: () => void;
  readonly imperativeCamera: ImperativeCameraHost;
  readonly recordAppRender: () => void;
  readonly getAppRenderCount: () => number;
  readonly resetAppRenderCount: () => void;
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

import { createRuntimeToolStack } from './runtimeToolStack';

function createRuntimeLaunch(
  runtimeRef: { current: AppRuntime | null },
  store: DocumentStore,
  storage: ProjectStorage,
  workspace: WorkspaceBridge,
  debounceMs: number | undefined,
): LaunchController {
  return createLaunchController({
    store,
    storage,
    debounceMs,
    onProjectOpened: (event) => {
      workspace.requestRestore(event.document.id, event.workspace);
      if (event.migratedFromSchema !== undefined && event.migratedFromSchema !== null) {
        workspace.setSchemaMigrationNotice(event.document.id, event.migratedFromSchema);
      }
      if (runtimeRef.current) syncOpenedProjectAssets(runtimeRef.current, storage, event.document);
    },
  });
}

type RuntimeServiceDeps = {
  readonly runtimeRef: { current: AppRuntime | null };
  readonly getSelectedSketchEntityIds: () => readonly NodeId[];
  readonly isRegionSelectToolActive: () => boolean;
  readonly onInteractionChange?: ((interacting: boolean) => void) | undefined;
  readonly onInteractionPulse?: (() => void) | undefined;
};

function createRuntimeServices(
  options: CreateAppRuntimeOptions | undefined,
  idGenRef: { current: IdGenerator },
  canvasSizeState: ReturnType<typeof createReactiveValue<CanvasSize>>,
  deps: RuntimeServiceDeps,
) {
  const store = createDocumentStore(createInitialSketchDocument(), {
    maxUndoDepth: DEFAULT_MAX_UNDO_DEPTH,
    maxUndoBytes: DEFAULT_MAX_UNDO_BYTES,
    shouldBatchCameraNotify: () => true,
  });
  const storage = options?.storage ?? createDefaultProjectStorage();
  const workspace = createWorkspaceBridge(
    storage,
    () => store.getDocument().id,
    options?.autosaveDebounceMs,
  );
  const launch = createRuntimeLaunch(
    deps.runtimeRef,
    store,
    storage,
    workspace,
    options?.autosaveDebounceMs,
  );
  const snapSettings = createSnapSettingsStore();
  const solverBridge = createRuntimeSolverBridge(store, options?.solver);
  const tools = createRuntimeToolStack({
    store,
    snapSettings,
    solverBridge,
    canvasSizeState,
    idGenRef,
    includeDummyPointTool: HARNESS_BUILD && Boolean(options?.enableTestHarness),
    getSelectedSketchEntityIds: deps.getSelectedSketchEntityIds,
  });
  const viewLock = createViewLockStore(store);
  const viewSnapGrid = createViewSnapGridStore(store, isCameraAnimating);
  const normalizer = createInputNormalizer({
    keymap: buildAppKeymap(),
    hasActiveTool: () =>
      tools.toolManager.getActiveTool() !== null || deps.isRegionSelectToolActive(),
    isViewLocked: () => viewLock.getLockedFace() !== null,
    isCameraLocked: isGizmoCameraLocked,
    canDragSelectionAt: (pt) => tools.idleNodeController.canDragSelectionAt(pt),
    onInteractionChange: deps.onInteractionChange,
    onInteractionPulse: deps.onInteractionPulse,
  });
  return {
    store,
    storage,
    workspace,
    launch,
    snapSettings,
    solverBridge,
    ...tools,
    normalizer,
    viewLock,
    viewSnapGrid,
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
  svc.workspace.requestRestore(svc.store.getDocument().id, null);
  svc.normalizer.reset();
  resetGizmoCameraLocks();
  idGenRef.current = resetOptions?.deterministicIds ? createSequentialIdGenerator() : createId;
  const nextDoc = createDocument({ idGenerator: idGenRef.current });
  svc.store.replaceDocument(nextDoc, 'Test reset');
  syncOpenedProjectAssets(null, svc.storage, nextDoc);
  setImportedBodies([]);
  if (resetOptions?.withActiveSketch !== false)
    seedActiveSketchInStore(svc.store, idGenRef.current);
  svc.store.setCamera(createDefaultCamera());
  svc.store.flushCameraNotifications();
  svc.viewLock.clearAll();
  svc.viewSnapGrid.clearSnapTempGrid();
  svc.solverBridge.recompute();
  tracker.reset();
}

/** Test-only tools exist in dev, `--mode test` and Vitest builds only (dropped from production). */
const HARNESS_BUILD =
  import.meta.env.DEV || import.meta.env.MODE === 'test' || Boolean(import.meta.env.VITEST);

function createRuntimeSketchSelection(
  svc: ReturnType<typeof createRuntimeServices>,
  canvasSizeState: ReturnType<typeof createReactiveValue<CanvasSize>>,
  deviceState: ReturnType<typeof createReactiveValue<RawPointerDevice>>,
) {
  return createSketchSelection({
    getDocument: () => svc.store.getDocument(),
    getCamera: () => svc.store.getCamera(),
    getCanvasSize: canvasSizeState.get,
    getDevice: deviceState.get,
    getIdlePointId: () => svc.idleNodeController.getSnapshot().selectedPointId,
    projectToSketch: svc.projectToSketch,
  });
}

function createAuxRuntimeStores() {
  return {
    modeView: createModeViewStore(),
    modeHost: createModeSessionHost(),
    featureHostRegistry: createFeatureHostRegistry(isFeatureEnabled('featureHostApi')),
    compute: createJobManager(),
    toolPanelRegistry: createToolPanelRegistry(),
    pickState: createPickStore(),
    measureTwoPoint: createTwoPointStore(),
  };
}

function buildRuntimeViewAccessors(
  svc: ReturnType<typeof createRuntimeServices>,
  canvasSizeState: ReturnType<typeof createReactiveValue<CanvasSize>>,
  deviceState: ReturnType<typeof createReactiveValue<RawPointerDevice>>,
  nav: ReturnType<typeof createNavigationPrefsController>,
) {
  return {
    setCanvasSize: (width: number, height: number) => {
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
    getSnapTempGrid: svc.viewSnapGrid.getSnapTempGrid,
    setSnapTempGrid: svc.viewSnapGrid.setSnapTempGrid,
    clearSnapTempGrid: svc.viewSnapGrid.clearSnapTempGrid,
    subscribeSnapTempGrid: svc.viewSnapGrid.subscribe,
    getNavigationPrefs: nav.get,
    setNavigationPrefs: nav.set,
    subscribeNavigationPrefs: nav.subscribe,
  };
}

const createCanvasSizeState = () =>
  createReactiveValue<CanvasSize>(
    { width: 752, height: 835 },
    (a, b) => a.width === b.width && a.height === b.height,
  );

function assembleRuntimeDispatch(
  svc: ReturnType<typeof createRuntimeServices>,
  sketchSelection: SketchSelection,
  canvasSizeState: ReturnType<typeof createReactiveValue<CanvasSize>>,
  nav: ReturnType<typeof createNavigationPrefsController>,
  tracker: ReturnType<typeof createHarnessTracker>,
  hooks: ReturnType<typeof createRuntimeHooks>,
) {
  const deleteIdle = (): boolean => deleteSelectedIdleNode(svc.store, svc.idleNodeController);
  const dispatchIntent = createRuntimeDispatcher({
    store: svc.store,
    toolManager: svc.toolManager,
    idleNodeController: svc.idleNodeController,
    sketchSelection,
    projectToSketch: svc.projectToSketch,
    getCanvasSize: canvasSizeState.get,
    getZoomToCursor: nav.getZoomToCursor,
    isCameraLocked: isGizmoCameraLocked,
    isViewLocked: () => svc.viewLock.getLockedFace() !== null,
    onCameraOrbit: svc.viewSnapGrid.clearSnapTempGrid,
    tracker,
    ...hooks,
    deleteSelectedIdleNode: deleteIdle,
  });
  return { deleteIdle, dispatchIntent };
}

function createAppRuntimeReset(
  svc: ReturnType<typeof createRuntimeServices>,
  sketchSelection: SketchSelection,
  idGenRef: { current: IdGenerator },
  tracker: ReturnType<typeof createHarnessTracker>,
  aux: ReturnType<typeof createAuxRuntimeStores>,
  renders: ReturnType<typeof createRenderTracker>,
  imperativeCamera: ImperativeCameraHost,
): (resetOptions?: ResetForTestOptions) => void {
  return (resetOptions) => {
    renders.resetAppRenderCount();
    imperativeCamera.resetStats();
    resetAuxStores(aux);
    resetDrawLayersUi();
    resetRuntimeForTest(svc, sketchSelection, idGenRef, tracker, resetOptions);
    imperativeCamera.flush();
  };
}

export function createAppRuntime(options?: CreateAppRuntimeOptions): AppRuntime {
  const idGenRef: { current: IdGenerator } = { current: createId };
  const canvasSizeState = createCanvasSizeState();
  const deviceState = createReactiveValue<RawPointerDevice>('mouse');
  const tracker = createHarnessTracker({ shouldBatchViewEvents: () => true });
  let readSelectedSketchEntityIds: () => readonly NodeId[] = () => [];
  let isRegionSelectToolActive = (): boolean => false;
  const interaction = createInteractionChannel();
  const runtimeRef: { current: AppRuntime | null } = { current: null };
  const svc = createRuntimeServices(options, idGenRef, canvasSizeState, {
    runtimeRef,
    getSelectedSketchEntityIds: () => readSelectedSketchEntityIds(),
    isRegionSelectToolActive: () => isRegionSelectToolActive(),
    onInteractionChange: interaction.onInteractionChange,
    onInteractionPulse: interaction.onInteractionPulse,
  });
  const nav = createNavigationPrefsController(svc.normalizer, buildAppKeymap());
  const hooks = createRuntimeHooks();
  const sketchSelection = createRuntimeSketchSelection(svc, canvasSizeState, deviceState);
  readSelectedSketchEntityIds = () => sketchSelection.getSnapshot().entityIds;
  isRegionSelectToolActive = () => sketchSelection.getSelectOptions().toolKind !== 'click';
  const { deleteIdle, dispatchIntent } = assembleRuntimeDispatch(
    svc,
    sketchSelection,
    canvasSizeState,
    nav,
    tracker,
    hooks,
  );
  const model = attachAppModel(svc.store, options);
  const aux = createAuxRuntimeStores();
  const imperativeCamera = createImperativeCameraHost(svc.store);
  const renders = createRenderTracker();
  const runtime: AppRuntime = {
    store: svc.store,
    registry: svc.registry,
    toolManager: svc.toolManager,
    normalizer: svc.normalizer,
    storage: svc.storage,
    workspace: svc.workspace,
    launch: svc.launch,
    snapSettings: svc.snapSettings,
    idleNodeController: svc.idleNodeController,
    sketchSelection,
    ...aux,
    solver: svc.solverBridge.solver,
    asyncSolver: svc.solverBridge.asyncSolver,
    getSolverState: svc.solverBridge.getState,
    subscribeSolverState: svc.solverBridge.subscribe,
    ...buildRuntimeViewAccessors(svc, canvasSizeState, deviceState, nav),
    ...hooks,
    deleteSelectedIdleNode: deleteIdle,
    dispatchIntent,
    projectToSketch: svc.projectToSketch,
    getHarnessCounts: tracker.getCounts,
    subscribeCounts: tracker.subscribe,
    subscribeInteraction: interaction.subscribe,
    notifyInteractionPulse: interaction.onInteractionPulse,
    imperativeCamera,
    ...renders,
    nextId: () => idGenRef.current(),
    model,
    resetForTest: createAppRuntimeReset(
      svc,
      sketchSelection,
      idGenRef,
      tracker,
      aux,
      renders,
      imperativeCamera,
    ),
  };
  runtimeRef.current = runtime;
  return runtime;
}
