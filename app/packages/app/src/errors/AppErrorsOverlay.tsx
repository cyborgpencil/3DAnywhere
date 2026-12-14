import {
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactElement,
  type RefObject,
} from 'react';
import {
  DIAGNOSTICS_MAX_BYTES,
  downloadFile,
  getAppDiagnosticsLogger,
  isAbortError,
  scrubDiagnosticsText,
} from '@3da/io';
import type { FileActionsMenuProps } from '@3da/ui';
import type { AppRuntime } from '../runtime';
import type { CanvasScreenshotResult } from '../../../features/errors/src/index';
import {
  clearCorruptFileError,
  closeDiagnosticsModal,
  dismissKernelCrash,
  dismissRebuildBanner,
  getErrorsUiState,
  openDiagnosticsModal,
  subscribeErrorsUi,
} from './errorsBus';
import {
  getLoadedErrorsFeature,
  loadErrorsFeature,
  type ErrorsFeatureModule,
} from './errorsFeatureLoader';

export type AppErrorsOverlayProps = {
  readonly runtime: AppRuntime;
  readonly fileMenu: FileActionsMenuProps | undefined;
  readonly canvasContainerRef?: RefObject<HTMLDivElement | null> | undefined;
  readonly onOpenSnapshots: () => void;
  readonly onEditFeature?: (() => void) | undefined;
};

function useGlobalErrorLogging(): void {
  useEffect(() => {
    const logger = getAppDiagnosticsLogger();
    const onError = (event: ErrorEvent): void => {
      logger.log('error', 'window', event.message || 'Uncaught script error');
    };
    const onRejection = (event: PromiseRejectionEvent): void => {
      const reason =
        event.reason instanceof Error ? event.reason.message : String(event.reason ?? 'Rejection');
      logger.log('error', 'promise', reason);
    };
    window.addEventListener('error', onError);
    window.addEventListener('unhandledrejection', onRejection);
    return () => {
      window.removeEventListener('error', onError);
      window.removeEventListener('unhandledrejection', onRejection);
    };
  }, []);
}

function useModelFailureLogging(
  rebuildError: string | null,
  kernelStatus: string,
  kernelError: string | null,
): void {
  const logger = getAppDiagnosticsLogger();
  const prevRebuild = useRef<string | null>(null);
  const prevKernel = useRef<string | null>(null);

  useEffect(() => {
    if (rebuildError && rebuildError !== prevRebuild.current) {
      logger.log('warn', 'rebuild', rebuildError);
    }
    prevRebuild.current = rebuildError;
  }, [logger, rebuildError]);

  useEffect(() => {
    const key = kernelStatus === 'error' ? (kernelError ?? 'Kernel stopped') : null;
    if (key && key !== prevKernel.current) {
      logger.log('error', 'kernel', key);
    }
    prevKernel.current = key;
  }, [kernelError, kernelStatus, logger]);
}

function createDiagnosticsActions(
  mod: ErrorsFeatureModule,
  canvasContainerRef: RefObject<HTMLDivElement | null> | undefined,
  setScreenshot: (shot: CanvasScreenshotResult | null) => void,
  setStatus: (msg: string | null) => void,
) {
  const logger = getAppDiagnosticsLogger();
  const nav =
    typeof navigator !== 'undefined'
      ? (navigator as Navigator & {
          readonly clipboard?: Clipboard | undefined;
          readonly share?: ((data: ShareData) => Promise<void>) | undefined;
        })
      : undefined;
  const shareFn = typeof nav?.share === 'function' ? nav.share.bind(nav) : null;
  const shareSupported = shareFn !== null;
  return {
    shareSupported,
    onRefreshScreenshot: () => {
      setScreenshot(mod.captureCanvasOnlyPng(canvasContainerRef?.current));
    },
    onCopyLog: () => {
      const text = logger.formatText() || 'No diagnostic events recorded in this session.';
      if (nav?.clipboard && typeof nav.clipboard.writeText === 'function') {
        void nav.clipboard.writeText(text).then(
          () => {
            setStatus('Copied');
          },
          () => {
            setStatus('Copy unavailable');
          },
        );
      } else {
        setStatus('Copy unavailable');
      }
    },
    onDownloadLog: () => {
      const text = logger.formatText() || 'No diagnostic events recorded in this session.';
      downloadFile(new File([text], '3danywhere-diagnostics.txt', { type: 'text/plain' }));
      setStatus('Downloaded');
    },
    onShareLog: shareFn
      ? () => {
          const text = logger.formatText() || 'No diagnostic events recorded in this session.';
          void shareFn({ title: '3DAnywhere diagnostics', text }).then(
            () => {
              setStatus('Shared');
            },
            (error: unknown) => {
              if (isAbortError(error)) return;
              downloadFile(new File([text], '3danywhere-diagnostics.txt', { type: 'text/plain' }));
              setStatus('Downloaded');
            },
          );
        }
      : undefined,
    onClearLog: () => {
      logger.clear();
      setStatus('Cleared');
    },
  };
}

function renderDiagnosticsOverlay(
  mod: ErrorsFeatureModule,
  diagActions: ReturnType<typeof createDiagnosticsActions>,
  screenshot: CanvasScreenshotResult | null,
  statusMessage: string | null,
): ReactElement {
  const logger = getAppDiagnosticsLogger();
  const logEntries = logger.getEntries();
  return (
    <mod.DiagnosticsModal
      visible
      logText={logger.formatText()}
      entryCount={logEntries.length}
      byteLength={logger.byteLength()}
      maxBytes={DIAGNOSTICS_MAX_BYTES}
      screenshot={screenshot}
      shareSupported={diagActions.shareSupported}
      statusMessage={statusMessage}
      onRefreshScreenshot={diagActions.onRefreshScreenshot}
      onCopyLog={diagActions.onCopyLog}
      onDownloadLog={diagActions.onDownloadLog}
      onShareLog={diagActions.onShareLog}
      onClearLog={diagActions.onClearLog}
      onClose={closeDiagnosticsModal}
    />
  );
}

function renderOverlayModals(args: {
  readonly mod: ErrorsFeatureModule;
  readonly runtime: AppRuntime;
  readonly fileMenu: FileActionsMenuProps | undefined;
  readonly onOpenSnapshots: () => void;
  readonly onEditFeature?: (() => void) | undefined;
  readonly ui: ReturnType<typeof getErrorsUiState>;
  readonly showRebuildBanner: boolean;
  readonly rawRebuildMessage: string | null;
  readonly activeRebuildKey: string | null;
  readonly showKernelModal: boolean;
  readonly rawKernelMessage: string | null;
  readonly activeKernelKey: string | null;
  readonly showCorruptModal: boolean;
  readonly diagActions: ReturnType<typeof createDiagnosticsActions>;
  readonly screenshot: CanvasScreenshotResult | null;
  readonly statusMessage: string | null;
}): ReactElement {
  const { mod, runtime, fileMenu, onOpenSnapshots, onEditFeature, ui } = args;
  if (ui.diagnosticsOpen) {
    return renderDiagnosticsOverlay(mod, args.diagActions, args.screenshot, args.statusMessage);
  }
  return (
    <>
      <mod.RebuildFailedBanner
        visible={args.showRebuildBanner}
        featureLabel={ui.simulatedRebuildError?.featureLabel}
        message={scrubDiagnosticsText(args.rawRebuildMessage ?? '')}
        onRetry={() => {
          dismissRebuildBanner(args.activeRebuildKey ?? '');
          void runtime.model.rebuild.rebuild();
        }}
        onEditFeature={onEditFeature}
        onDiagnostics={openDiagnosticsModal}
        onDismiss={() => {
          dismissRebuildBanner(args.activeRebuildKey ?? '');
        }}
      />
      <mod.KernelCrashModal
        visible={args.showKernelModal}
        message={scrubDiagnosticsText(args.rawKernelMessage ?? '')}
        onRetry={() => {
          dismissKernelCrash(args.activeKernelKey ?? '');
          void runtime.model.kernelHandle.init();
        }}
        onExportProject={fileMenu?.onExportProject}
        onOpenSnapshots={() => {
          dismissKernelCrash(args.activeKernelKey ?? '');
          onOpenSnapshots();
        }}
        onDiagnostics={openDiagnosticsModal}
        onDismiss={() => {
          dismissKernelCrash(args.activeKernelKey ?? '');
        }}
      />
      <mod.CorruptFileModal
        visible={args.showCorruptModal}
        fileName={ui.corruptFile?.fileName ?? 'file'}
        message={ui.corruptFile?.message ?? 'Could not open file.'}
        onTryAnotherFile={() => {
          clearCorruptFileError();
          fileMenu?.onOpenImport?.();
        }}
        onOpenSnapshots={() => {
          clearCorruptFileError();
          onOpenSnapshots();
        }}
        onDiagnostics={openDiagnosticsModal}
        onClose={clearCorruptFileError}
      />
    </>
  );
}

/** Lazily loads and renders err-01..err-05 banners/modals when triggered. */
export function AppErrorsOverlay({
  runtime,
  fileMenu,
  canvasContainerRef,
  onOpenSnapshots,
  onEditFeature,
}: AppErrorsOverlayProps): ReactElement | null {
  const ui = useSyncExternalStore(subscribeErrorsUi, getErrorsUiState);
  const kernelStatus = useSyncExternalStore(
    runtime.model.kernelHandle.subscribe,
    runtime.model.kernelHandle.getStatus,
  );
  const kernelError = useSyncExternalStore(
    runtime.model.kernelHandle.subscribe,
    runtime.model.kernelHandle.getErrorMessage,
  );
  const rebuildError = useSyncExternalStore(
    runtime.model.rebuild.subscribe,
    runtime.model.rebuild.getErrorMessage,
  );
  const logger = getAppDiagnosticsLogger();
  useSyncExternalStore(logger.subscribe, logger.formatText);

  useGlobalErrorLogging();
  useModelFailureLogging(rebuildError, kernelStatus, kernelError);

  const rawRebuildMessage = ui.simulatedRebuildError?.message ?? rebuildError;
  const activeRebuildKey = rawRebuildMessage ? `rebuild:${rawRebuildMessage}` : null;
  const showRebuildBanner =
    activeRebuildKey !== null && activeRebuildKey !== ui.dismissedRebuildKey;

  const rawKernelMessage =
    ui.simulatedKernelError ?? (kernelStatus === 'error' ? (kernelError ?? 'Worker failed') : null);
  const activeKernelKey = rawKernelMessage ? `kernel:${rawKernelMessage}` : null;
  const showKernelModal = activeKernelKey !== null && activeKernelKey !== ui.dismissedKernelKey;

  const showCorruptModal = ui.corruptFile !== null;
  const anyVisible = ui.diagnosticsOpen || showRebuildBanner || showKernelModal || showCorruptModal;

  const [mod, setMod] = useState<ErrorsFeatureModule | null>(() => getLoadedErrorsFeature());
  const [screenshot, setScreenshot] = useState<CanvasScreenshotResult | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  useEffect(() => {
    if (!anyVisible || mod) {
      return;
    }
    let cancelled = false;
    void loadErrorsFeature().then((loaded) => {
      if (!cancelled) {
        setMod(() => loaded);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [anyVisible, mod]);

  useEffect(() => {
    if (!ui.diagnosticsOpen || !mod) {
      return;
    }
    setStatusMessage(null);
    setScreenshot(mod.captureCanvasOnlyPng(canvasContainerRef?.current));
  }, [canvasContainerRef, mod, ui.diagnosticsOpen]);

  if (!anyVisible || !mod) {
    return null;
  }

  return renderOverlayModals({
    mod,
    runtime,
    fileMenu,
    onOpenSnapshots,
    onEditFeature,
    ui,
    showRebuildBanner,
    rawRebuildMessage,
    activeRebuildKey,
    showKernelModal,
    rawKernelMessage,
    activeKernelKey,
    showCorruptModal,
    diagActions: createDiagnosticsActions(mod, canvasContainerRef, setScreenshot, setStatusMessage),
    screenshot,
    statusMessage,
  });
}
