import {
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type ComponentType,
  type ReactElement,
  type RefObject,
} from 'react';
import { isGizmoCameraLocked } from '@3da/core';
import { attachCanvasInput, type LongPressEvent, type LongPressFeedback } from '@3da/input';
import { attachSvgCanvasDrop } from './files/svgSession';
import { attachImageCanvasDrop } from './images/imageDrop';
import { triggerImageFileDrop } from './images/imageUiBridge';
import { scheduleProjectImagesPreload } from './images/projectImagesLoader';
import { SketchScreen, type RecoveryPromptProps } from '@3da/ui';
import { scheduleHoleFeaturePreload } from './hole/holeFeatureLoader';
import { scheduleModelEnginePreload } from './model/modelEngineLoader';
import { scheduleBooleanFeaturePreload } from './boolean/booleanFeatureLoader';
import { scheduleFilletFeaturePreload } from './fillet/filletLoader';
import { scheduleSketchToolsPreload } from './sketch/lazySketchTools';
import { scheduleMoveFeaturePreload } from './move/moveFeatureLoader';
import { schedulePatternFeaturePreload } from './pattern/patternFeatureLoader';
import { scheduleSplitFeaturePreload } from './split/splitFeatureLoader';
import { scheduleRevolveFeaturePreload } from './revolve/revolveLoader';
import { schedulePanelsPreload } from './panels/panelsLoader';
import { SketchScreenPanels } from './panels/SketchScreenPanels';
import { AppErrorsOverlay } from './errors/AppErrorsOverlay';
import {
  attachGlobalCrashListeners,
  flushRuntimeAutosave,
  registerCrashAutosaveHandler,
  registerModeResetHandler,
} from './errors/crashLogService';
import { PanelErrorBoundary } from './errors/PanelErrorBoundary';
import {
  dismissSimulatedStorageFull,
  getErrorsUiState,
  openDiagnosticsModal,
  subscribeErrorsUi,
} from './errors/errorsBus';
import { AppProjectScreenOverlay } from './projectScreen/AppProjectScreenOverlay';
import { AppDrawLayersOverlay } from './draw/AppDrawLayersOverlay';
import { DrawPhotoTraceHost } from './draw/LazyPhotoTraceChrome';
import { ScanCleanupOverlay } from './scanMode/ScanCleanupOverlay';
import { ScanSurfaceOverlay } from './scanMode/ScanSurfaceOverlay';
import { useProjectThumbnailAutosave } from './projectScreen/useProjectThumbnailAutosave';
import { AppSettingsOverlay } from './settings/AppSettingsOverlay';
import {
  getSettingsUiState,
  setSimulatedUpdateAvailable,
  subscribeSettingsUi,
} from './settings/settingsBus';
import type { PwaUpdateController } from './pwaUpdate';
import { ImperativeCameraProvider } from './camera/useCameraSelectors';
import { ViewportOverlayLayer } from './camera/ViewportOverlayLayer';
import { createAppRuntime, type AppRuntime } from './runtime';
import { useSketchAppController } from './useSketchAppController';

export type AppProps = {
  readonly controller: PwaUpdateController;
  readonly runtime?: AppRuntime | undefined;
  readonly enableTestHarness?: boolean | undefined;
};

function formatSnapshotTime(createdAt: number): string {
  return new Date(createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

function useCanvasWiring(
  canvasRef: RefObject<HTMLDivElement | null>,
  runtime: AppRuntime,
  longPressHandlers: {
    readonly isToolActiveRef: RefObject<boolean>;
    readonly onFeedbackChange: (feedback: LongPressFeedback | null) => void;
    readonly onLongPressRef: RefObject<(event: LongPressEvent) => void>;
  },
): void {
  const { isToolActiveRef, onFeedbackChange, onLongPressRef } = longPressHandlers;
  useProjectThumbnailAutosave(runtime, canvasRef);
  useEffect(() => {
    const canvasEl = canvasRef.current;
    if (!canvasEl) {
      return undefined;
    }
    const updateSize = (rect: DOMRect): void => {
      if (rect.width > 0 && rect.height > 0) {
        runtime.setCanvasSize(rect.width, rect.height);
      }
    };
    updateSize(canvasEl.getBoundingClientRect());

    const observer =
      typeof ResizeObserver === 'function'
        ? new ResizeObserver(() => {
            updateSize(canvasEl.getBoundingClientRect());
          })
        : null;
    observer?.observe(canvasEl);

    const detach = attachCanvasInput({
      element: canvasEl,
      normalizer: runtime.normalizer,
      onIntent: runtime.dispatchIntent,
      keyTarget: window,
      onPointerFrame: updateSize,
      onDeviceChange: runtime.setLastInputDevice,
      isCameraLocked: isGizmoCameraLocked,
      longPress: {
        isToolActive: () => isToolActiveRef.current,
        onFeedbackChange,
        onLongPress: (event) => {
          onLongPressRef.current(event);
        },
      },
    });
    const detachDrop = attachSvgCanvasDrop(canvasEl);
    const detachImageDrop = attachImageCanvasDrop(canvasEl, triggerImageFileDrop);
    return () => {
      observer?.disconnect();
      detach();
      detachDrop();
      detachImageDrop();
      onFeedbackChange(null);
    };
  }, [canvasRef, runtime, isToolActiveRef, onFeedbackChange, onLongPressRef]);
}

function buildRecoveryPromptProps(runtime: AppRuntime): RecoveryPromptProps {
  const launchState = runtime.launch.getSnapshot();
  return {
    visible: launchState.status === 'recovery-needed' && launchState.recovery !== null,
    projectName: launchState.recovery?.projectName ?? 'Project',
    snapshotTimeLabel: launchState.recovery
      ? formatSnapshotTime(launchState.recovery.snapshot.meta.createdAt)
      : undefined,
    isBusy: launchState.isResolvingRecovery,
    errorMessage: launchState.recoveryError,
    onRestore: () => {
      void runtime.launch.restoreRecovery();
    },
    onDiscard: () => {
      void runtime.launch.discardRecovery();
    },
  };
}

/** Root React component wiring the sketch screen UI, input layer, storage launch, and PWA update controller. */
/**
 * Loads the read-only test hook chunk only when `enableTestHarness` is true
 * (dev, `--mode test`, or `?3da-test=1`), so normal production visitors never fetch it.
 */
function LazyTestHarnessBridge({ runtime }: { readonly runtime: AppRuntime }): ReactElement | null {
  const [Bridge, setBridge] = useState<ComponentType<{ readonly runtime: AppRuntime }> | null>(
    null,
  );
  useEffect(() => {
    let cancelled = false;
    void import('./testHarness').then((mod) => {
      if (!cancelled) {
        setBridge(() => mod.TestHarnessBridge);
      }
    });
    return () => {
      cancelled = true;
    };
  }, []);
  return Bridge ? <Bridge runtime={runtime} /> : null;
}

type SketchUiControllerProps = Omit<ReturnType<typeof useSketchAppController>, 'viewChrome'>;

function isLongPressToolActive(props: SketchUiControllerProps): boolean {
  return (
    props.activeToolId !== null ||
    Boolean(props.extrudeToolActive) ||
    Boolean(props.revolveOpen) ||
    Boolean(props.booleanAction?.active) ||
    Boolean(props.holeOpen) ||
    props.filletMode != null ||
    Boolean(props.splitOpen) ||
    Boolean(props.patternOpen) ||
    Boolean(props.moveUi?.open) ||
    Boolean(props.measureActive) ||
    Boolean(props.constructActive)
  );
}

function useLongPressCanvasHandlers(sketchUiProps: SketchUiControllerProps) {
  const [longPressFeedback, setLongPressFeedback] = useState<LongPressFeedback | null>(null);
  const isToolActiveRef = useRef(false);
  const onLongPressRef = useRef<(event: LongPressEvent) => void>(() => undefined);
  useEffect(() => {
    isToolActiveRef.current = isLongPressToolActive(sketchUiProps);
    onLongPressRef.current = (event) => {
      sketchUiProps.onCanvasContextMenu?.(event.position, true);
    };
  });
  return {
    longPressFeedback,
    handlers: useMemo(
      () => ({
        isToolActiveRef,
        onFeedbackChange: setLongPressFeedback,
        onLongPressRef,
      }),
      [],
    ),
  };
}

function buildUpdatePromptProps(
  controller: PwaUpdateController,
  state: ReturnType<PwaUpdateController['getSnapshot']>,
  simulatedVisible: boolean,
) {
  const realVisible = state.status === 'available' || state.status === 'applying';
  return {
    visible: realVisible || simulatedVisible,
    isApplying: state.status === 'applying',
    errorMessage: state.errorMessage,
    onAccept: () => {
      if (realVisible) {
        void controller.acceptUpdate();
        return;
      }
      setSimulatedUpdateAvailable(false);
    },
    onDismiss: () => {
      controller.dismissUpdate();
      setSimulatedUpdateAvailable(false);
    },
  };
}

function buildStorageFullProps(
  runtime: AppRuntime,
  launchStorageMessage: string | null,
  simulatedStorageMessage: string | null,
  onExportProject: (() => void) | undefined,
  onManageSnapshots: () => void,
) {
  return {
    visible: launchStorageMessage !== null || simulatedStorageMessage !== null,
    message: launchStorageMessage ?? simulatedStorageMessage ?? '',
    onExportProject,
    onManageSnapshots: () => {
      runtime.launch.dismissStorageFull();
      dismissSimulatedStorageFull();
      onManageSnapshots();
    },
    onDiagnostics: openDiagnosticsModal,
    onDismiss: () => {
      runtime.launch.dismissStorageFull();
      dismissSimulatedStorageFull();
    },
  };
}

function useAppPreloads(): void {
  useEffect(() => schedulePanelsPreload(), []);
  useEffect(() => scheduleMoveFeaturePreload(), []);
  useEffect(() => scheduleBooleanFeaturePreload(), []);
  useEffect(() => scheduleRevolveFeaturePreload(), []);
  useEffect(() => scheduleModelEnginePreload(), []);
  useEffect(() => scheduleHoleFeaturePreload(), []);
  useEffect(() => scheduleFilletFeaturePreload(), []);
  useEffect(() => scheduleSketchToolsPreload(), []);
  useEffect(() => scheduleSplitFeaturePreload(), []);
  useEffect(() => schedulePatternFeaturePreload(), []);
  useEffect(() => scheduleProjectImagesPreload(), []);
}

function renderAppExtraChildren(args: {
  readonly viewChrome: ReturnType<typeof useSketchAppController>['viewChrome'];
  readonly activeRuntime: AppRuntime;
  readonly fileMenu: ReturnType<typeof useSketchAppController>['fileMenu'];
  readonly canvasRef: RefObject<HTMLDivElement | null>;
  readonly openSnapshotsMenu: () => void;
  readonly openFeaturesPanel: () => void;
  readonly onFocusDraw?: (() => void) | undefined;
  readonly isDrawMode: boolean;
  readonly flushAutosave: () => Promise<void>;
  readonly enableTestHarness?: boolean | undefined;
}): ReactElement {
  return (
    <>
      <PanelErrorBoundary
        boundaryId="view-chrome"
        panelLabel="Viewport controls"
        placement="overlay"
        onFlushAutosave={args.flushAutosave}
      >
        {args.viewChrome}
      </PanelErrorBoundary>
      <PanelErrorBoundary
        boundaryId="errors-overlay"
        panelLabel="Diagnostics"
        placement="overlay"
        onFlushAutosave={args.flushAutosave}
      >
        <AppErrorsOverlay
          runtime={args.activeRuntime}
          fileMenu={args.fileMenu}
          canvasContainerRef={args.canvasRef}
          onOpenSnapshots={args.openSnapshotsMenu}
          onEditFeature={args.openFeaturesPanel}
        />
      </PanelErrorBoundary>
      <PanelErrorBoundary
        boundaryId="settings-overlay"
        panelLabel="Settings"
        placement="overlay"
        onFlushAutosave={args.flushAutosave}
      >
        <AppSettingsOverlay runtime={args.activeRuntime} onOpenSnapshots={args.openSnapshotsMenu} />
      </PanelErrorBoundary>
      <PanelErrorBoundary
        boundaryId="project-screen"
        panelLabel="Projects"
        placement="overlay"
        onFlushAutosave={args.flushAutosave}
      >
        <AppProjectScreenOverlay runtime={args.activeRuntime} />
      </PanelErrorBoundary>
      <PanelErrorBoundary
        boundaryId="draw-layers"
        panelLabel="2D Layers"
        placement="overlay"
        onFlushAutosave={args.flushAutosave}
      >
        <AppDrawLayersOverlay runtime={args.activeRuntime} onFocusDraw={args.onFocusDraw} />
      </PanelErrorBoundary>
      <DrawPhotoTraceHost runtime={args.activeRuntime} isDrawMode={args.isDrawMode} />
      <ScanCleanupOverlay />
      <ScanSurfaceOverlay />
      {args.enableTestHarness ? <LazyTestHarnessBridge runtime={args.activeRuntime} /> : null}
    </>
  );
}

function useAppLifecycle(controller: PwaUpdateController, activeRuntime: AppRuntime): void {
  useEffect(() => {
    controller.start();
  }, [controller]);
  useAppPreloads();

  useEffect(() => {
    activeRuntime.launch.connect();
    return () => {
      activeRuntime.launch.disconnect();
    };
  }, [activeRuntime]);

  useEffect(() => {
    registerCrashAutosaveHandler(() => flushRuntimeAutosave(activeRuntime));
    registerModeResetHandler((modeId) => {
      activeRuntime.modeHost.resetMode(
        modeId as Parameters<typeof activeRuntime.modeHost.resetMode>[0],
      );
    });
    return attachGlobalCrashListeners();
  }, [activeRuntime]);
}

export function App({ controller, runtime, enableTestHarness }: AppProps): ReactElement {
  const state = useSyncExternalStore(controller.subscribe, controller.getSnapshot);
  const canvasRef = useRef<HTMLDivElement>(null);
  const activeRuntime = useMemo(
    () => runtime ?? createAppRuntime({ enableTestHarness }),
    [runtime, enableTestHarness],
  );
  activeRuntime.recordAppRender();
  const launchState = useSyncExternalStore(
    activeRuntime.launch.subscribe,
    activeRuntime.launch.getSnapshot,
  );
  const errorsUi = useSyncExternalStore(subscribeErrorsUi, getErrorsUiState);
  const settingsUi = useSyncExternalStore(subscribeSettingsUi, getSettingsUiState);
  const { viewChrome, ...sketchUiProps } = useSketchAppController(activeRuntime);
  const { longPressFeedback, handlers: longPressHandlers } =
    useLongPressCanvasHandlers(sketchUiProps);
  const openSnapshotsMenu = (): void => {
    if (sketchUiProps.openMenu !== 'files') sketchUiProps.onToggleFilesMenu();
  };
  const openFeaturesPanel = (): void => {
    if (sketchUiProps.openMenu !== 'features') sketchUiProps.onToggleFeaturesPanel();
  };

  useAppLifecycle(controller, activeRuntime);
  useCanvasWiring(canvasRef, activeRuntime, longPressHandlers);

  const flushAutosave = () => flushRuntimeAutosave(activeRuntime);

  return (
    <ImperativeCameraProvider host={activeRuntime.imperativeCamera}>
      <ViewportOverlayLayer
        fallbackCamera={activeRuntime.store.getCamera()}
        viewport={sketchUiProps.viewport}
      >
        <SketchScreen
          {...sketchUiProps}
          longPressFeedback={longPressFeedback}
          canvasRef={canvasRef}
          storageFullBanner={buildStorageFullProps(
            activeRuntime,
            launchState.storageFull?.message ?? null,
            errorsUi.simulatedStorageFull,
            sketchUiProps.fileMenu?.onExportProject,
            openSnapshotsMenu,
          )}
          recoveryPrompt={buildRecoveryPromptProps(activeRuntime)}
          updatePrompt={buildUpdatePromptProps(
            controller,
            state,
            settingsUi.simulatedUpdateAvailable,
          )}
          panelOverlays={<SketchScreenPanels {...sketchUiProps} onFlushAutosave={flushAutosave} />}
          extraChildren={renderAppExtraChildren({
            viewChrome,
            activeRuntime,
            fileMenu: sketchUiProps.fileMenu,
            canvasRef,
            openSnapshotsMenu,
            openFeaturesPanel,
            onFocusDraw: sketchUiProps.onSelectModeSketch,
            isDrawMode: sketchUiProps.uiMode === 'draw',
            flushAutosave,
            enableTestHarness,
          })}
        />
      </ViewportOverlayLayer>
    </ImperativeCameraProvider>
  );
}
