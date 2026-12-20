import {
  downloadFile,
  formatShareExportToast,
  isAbortError,
  isFileShareSupported,
  shareExportFile,
  type ShareExportResult,
} from '@3da/io';
import type { FileActionsMenuProps, ShareSheetTarget } from '@3da/ui';
import type { AppRuntime } from '../runtime';
import { getLoadedFileTransfer, requireFileTransfer } from './fileTransferLoader';
import { openGoogleDriveTab } from './googleDriveUrl';
import type { ShowToast } from './projectFileActions';
import {
  isMeshShareFormat,
  prepareShareSheetPayload,
  resolveSyncPreparedShare,
  type PreparedShareEntry,
  type PreparedShareRef,
  type SvgShareBridge,
} from './shareSheetPrep';

export {
  prepareShareSheetPayload,
  type PreparedShareEntry,
  type PreparedShareRef,
  type SvgShareBridge,
};

export const SHARE_SHEET_UNAVAILABLE_MSG =
  'Could not open the device share sheet — use Google Drive or Download';

type TransferModule = Awaited<ReturnType<typeof requireFileTransfer>>;

function invokeTransferSyncOrAsync<T>(
  work: (mod: TransferModule) => Promise<T>,
  fallback: string,
  showToast: ShowToast,
): Promise<T | undefined> {
  const loaded = getLoadedFileTransfer();
  const promise = loaded ? work(loaded) : requireFileTransfer().then(work);
  return promise.catch((error: unknown) => {
    showToast(error instanceof Error ? error.message : fallback, 'warn');
    return undefined;
  });
}

function markProjectExportedIfArchive(runtime: AppRuntime, target: ShareSheetTarget): void {
  if (target !== '3da' && target !== 'project') return;
  const docId = runtime.store.getDocument().id;
  void runtime.storage.markExported(docId).catch(() => undefined);
  runtime.workspace.dismissSchemaMigrationNotice(docId);
}

function finishPreparedDriveSave(
  runtime: AppRuntime,
  prepared: PreparedShareEntry,
  showToast: ShowToast,
): void {
  downloadFile(prepared.file);
  openGoogleDriveTab();
  const suffix = prepared.laidFlat ? ' (laid flat)' : '';
  showToast(`Saved ${prepared.file.name}${suffix} — upload it in Google Drive`);
  markProjectExportedIfArchive(runtime, prepared.target);
}

function invokeDriveSaveFallback(args: {
  readonly target: ShareSheetTarget;
  readonly layFlatExport: boolean;
  readonly preserveAssemblyExport: boolean;
  readonly svgShareBridgeRef?: { readonly current: SvgShareBridge | undefined } | undefined;
  readonly runtime: AppRuntime;
  readonly showToast: ShowToast;
}): Promise<boolean | undefined> {
  const { target, runtime, showToast, layFlatExport, preserveAssemblyExport } = args;
  if (target === 'svg') {
    const bridge = args.svgShareBridgeRef?.current;
    if (!bridge) {
      showToast('Open a sketch before exporting SVG.', 'warn');
      return Promise.resolve(false);
    }
    return bridge.saveQuickSvgToDrive();
  }
  if (isMeshShareFormat(target)) {
    return invokeTransferSyncOrAsync(
      (mod) =>
        Promise.resolve(
          mod.saveMeshToGoogleDrive(runtime, showToast, target, {
            layFlat: layFlatExport,
            preserveAssembly: preserveAssemblyExport,
          }),
        ),
      `${target.toUpperCase()} export failed.`,
      showToast,
    );
  }
  if (target === 'step') {
    return invokeTransferSyncOrAsync(
      (mod) => mod.saveStepToGoogleDrive(runtime, showToast),
      'STEP export failed.',
      showToast,
    );
  }
  return invokeTransferSyncOrAsync(
    (mod) => mod.saveProjectToGoogleDrive(runtime, showToast),
    'Export failed.',
    showToast,
  );
}

function invokeNativeShareForTarget(args: {
  readonly target: ShareSheetTarget;
  readonly layFlatExport: boolean;
  readonly preserveAssemblyExport: boolean;
  readonly svgShareBridgeRef?: { readonly current: SvgShareBridge | undefined } | undefined;
  readonly runtime: AppRuntime;
  readonly showToast: ShowToast;
  readonly preferProjectLinkFallback: boolean;
  readonly suppressUnavailableToast?: boolean | undefined;
}): Promise<ShareExportResult | 'empty' | undefined> {
  const { target, runtime, showToast, layFlatExport, preserveAssemblyExport } = args;
  const suppressUnavailableToast = args.suppressUnavailableToast ?? false;
  if (target === 'svg') {
    const bridge = args.svgShareBridgeRef?.current;
    if (!bridge) {
      showToast('Open a sketch before exporting SVG.', 'warn');
      return Promise.resolve('empty');
    }
    return bridge.shareQuickSvg({ suppressUnavailableToast });
  }
  if (isMeshShareFormat(target)) {
    return invokeTransferSyncOrAsync(
      (mod) =>
        mod.exportMeshFile(runtime, showToast, target, {
          layFlat: layFlatExport,
          preserveAssembly: preserveAssemblyExport,
          share: true,
          suppressUnavailableToast,
        }),
      `${target.toUpperCase()} share failed.`,
      showToast,
    ).then((res) => (res === 'exported' ? 'unavailable' : res));
  }
  if (target === 'step') {
    return invokeTransferSyncOrAsync(
      (mod) => mod.exportStepFile(runtime, showToast, { share: true, suppressUnavailableToast }),
      'STEP share failed.',
      showToast,
    ).then((res) => (res === 'exported' ? 'unavailable' : res));
  }
  if (target === '3da' || !args.preferProjectLinkFallback) {
    return invokeTransferSyncOrAsync(
      (mod) => mod.exportProjectArchive(runtime, showToast, true, { suppressUnavailableToast }),
      'Share failed.',
      showToast,
    ).then((res) => (res === 'exported' ? 'unavailable' : res));
  }
  return invokeTransferSyncOrAsync(
    (mod) => mod.shareProjectOrLink(runtime, showToast),
    'Share failed.',
    showToast,
  );
}

function getFallbackShareUrl(): string {
  try {
    const parsed = new URL(window.location.href);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return `${parsed.origin}${parsed.pathname === '/' ? '' : parsed.pathname}`;
    }
  } catch {
    // Fallback to production URL.
  }
  return 'https://3danywhere.vercel.app';
}

function shareProjectLinkSync(
  runtime: AppRuntime,
  showToast: ShowToast,
  setShareSheetTarget?: (next: ShareSheetTarget | null) => void,
): void {
  const nav = navigator as Navigator & {
    readonly share?: ((data: ShareData) => Promise<void>) | undefined;
  };
  if (typeof nav.share !== 'function') {
    showToast(SHARE_SHEET_UNAVAILABLE_MSG, 'warn');
    return;
  }
  const doc = runtime.store.getDocument();
  void nav
    .share({
      title: `3DAnywhere — ${doc.name}`,
      text: `Check out "${doc.name}" in 3DAnywhere`,
      url: getFallbackShareUrl(),
    })
    .then(
      () => {
        showToast(`Shared ${doc.name}`);
        setShareSheetTarget?.(null);
      },
      (error: unknown) => {
        if (!isAbortError(error)) {
          showToast(SHARE_SHEET_UNAVAILABLE_MSG, 'warn');
        }
      },
    );
}

function runPreparedDriveShare(args: {
  readonly runtime: AppRuntime;
  readonly target: ShareSheetTarget;
  readonly prepared: PreparedShareEntry;
  readonly showToast: ShowToast;
  readonly setShareSheetTarget: (next: ShareSheetTarget | null) => void;
}): void {
  const { runtime, target, prepared, showToast, setShareSheetTarget } = args;
  void shareExportFile(prepared.file, {
    prewrappedTxtFile: prepared.txtFile ?? undefined,
  }).then((result) => {
    if (result === 'shared' || result === 'shared-txt') {
      markProjectExportedIfArchive(runtime, target);
      const msg = formatShareExportToast(prepared.file.name, result, prepared.laidFlat);
      if (msg) showToast(msg);
      setShareSheetTarget(null);
      return;
    }
    if (result === 'aborted') return;
    finishPreparedDriveSave(runtime, prepared, showToast);
    setShareSheetTarget(null);
  });
}

/** Creates the synchronous `More` callback for the Share choices sheet. */
export function createShareSheetMoreHandler(args: {
  readonly target: ShareSheetTarget | null;
  readonly layFlatExport?: boolean | undefined;
  readonly preserveAssemblyExport?: boolean | undefined;
  readonly fileMenu?: Pick<
    FileActionsMenuProps,
    'onShareStl' | 'onShare3mf' | 'onShareStep' | 'onShareObj' | 'onShareGlb'
  >;
  readonly svgShareBridgeRef?: { readonly current: SvgShareBridge | undefined } | undefined;
  readonly preparedShareRef?: PreparedShareRef | undefined;
  readonly setShareSheetTarget?: ((next: ShareSheetTarget | null) => void) | undefined;
  readonly runtime: AppRuntime;
  readonly showToast: ShowToast;
  readonly run: (work: () => Promise<void>, fallback: string) => void;
}): () => void {
  return () => {
    const target = args.target ?? 'project';
    if (target === 'project' && !isFileShareSupported()) {
      shareProjectLinkSync(args.runtime, args.showToast, args.setShareSheetTarget);
      return;
    }
    const layFlatExport = args.layFlatExport ?? true;
    const preserveAssemblyExport = args.preserveAssemblyExport ?? false;
    const prepared = resolveSyncPreparedShare({
      runtime: args.runtime,
      target,
      layFlatExport,
      preserveAssemblyExport,
      svgShareBridgeRef: args.svgShareBridgeRef,
      preparedShareRef: args.preparedShareRef,
    });
    if (prepared) {
      void shareExportFile(prepared.file, {
        prewrappedTxtFile: prepared.txtFile ?? undefined,
      }).then((result) => {
        if (result === 'shared' || result === 'shared-txt') {
          markProjectExportedIfArchive(args.runtime, target);
          const msg = formatShareExportToast(prepared.file.name, result, prepared.laidFlat);
          if (msg) args.showToast(msg);
          args.setShareSheetTarget?.(null);
          return;
        }
        if (result === 'unavailable') {
          args.showToast(SHARE_SHEET_UNAVAILABLE_MSG, 'warn');
        }
      });
      return;
    }
    void invokeNativeShareForTarget({
      target,
      layFlatExport,
      preserveAssemblyExport,
      svgShareBridgeRef: args.svgShareBridgeRef,
      runtime: args.runtime,
      showToast: args.showToast,
      preferProjectLinkFallback: target === 'project',
    }).then((result) => {
      if (result === 'shared' || result === 'shared-txt') {
        args.setShareSheetTarget?.(null);
      }
    });
  };
}

/** Creates the explicit Download callback for the Share choices sheet. */
export function createShareSheetDownloadHandler(args: {
  readonly target: ShareSheetTarget | null;
  readonly layFlatExport: boolean;
  readonly preserveAssemblyExport: boolean;
  readonly svgShareBridgeRef?: { readonly current: SvgShareBridge | undefined } | undefined;
  readonly setShareSheetTarget: (next: ShareSheetTarget | null) => void;
  readonly runtime: AppRuntime;
  readonly showToast: ShowToast;
}): () => void {
  return () => {
    const target = args.target ?? 'project';
    args.setShareSheetTarget(null);
    if (target === 'svg') {
      void args.svgShareBridgeRef?.current?.downloadQuickSvg();
      return;
    }
    if (isMeshShareFormat(target)) {
      void invokeTransferSyncOrAsync(
        (mod) =>
          mod.exportMeshFile(args.runtime, args.showToast, target, {
            layFlat: args.layFlatExport,
            preserveAssembly: args.preserveAssemblyExport,
          }),
        `${target.toUpperCase()} export failed.`,
        args.showToast,
      );
      return;
    }
    if (target === 'step') {
      void invokeTransferSyncOrAsync(
        (mod) => mod.exportStepFile(args.runtime, args.showToast),
        'STEP export failed.',
        args.showToast,
      );
      return;
    }
    void invokeTransferSyncOrAsync(
      (mod) => mod.exportProjectArchive(args.runtime, args.showToast, false),
      'Export failed.',
      args.showToast,
    );
  };
}

/** Creates the Google Drive callback: native share sheet first on Android, save + Drive tab fallback. */
export function createShareSheetDriveHandler(args: {
  readonly target: ShareSheetTarget | null;
  readonly layFlatExport: boolean;
  readonly preserveAssemblyExport: boolean;
  readonly svgShareBridgeRef?: { readonly current: SvgShareBridge | undefined } | undefined;
  readonly preparedShareRef?: PreparedShareRef | undefined;
  readonly setShareSheetTarget: (next: ShareSheetTarget | null) => void;
  readonly runtime: AppRuntime;
  readonly showToast: ShowToast;
}): () => void {
  return () => {
    const target = args.target ?? 'project';
    const fallbackArgs = {
      target,
      layFlatExport: args.layFlatExport,
      preserveAssemblyExport: args.preserveAssemblyExport,
      svgShareBridgeRef: args.svgShareBridgeRef,
      runtime: args.runtime,
      showToast: args.showToast,
    };
    const saveFallback = () => {
      void invokeDriveSaveFallback(fallbackArgs).then((ok) => {
        if (ok) args.setShareSheetTarget(null);
      });
    };
    const prepared = resolveSyncPreparedShare({
      ...fallbackArgs,
      preparedShareRef: args.preparedShareRef,
    });
    if (!isFileShareSupported()) {
      if (prepared) {
        finishPreparedDriveSave(args.runtime, prepared, args.showToast);
        args.setShareSheetTarget(null);
      } else {
        saveFallback();
      }
      return;
    }
    if (prepared) {
      runPreparedDriveShare({
        runtime: args.runtime,
        target,
        prepared,
        showToast: args.showToast,
        setShareSheetTarget: args.setShareSheetTarget,
      });
      return;
    }
    void invokeNativeShareForTarget({
      ...fallbackArgs,
      preferProjectLinkFallback: false,
      suppressUnavailableToast: true,
    }).then((result) => {
      if (result === 'shared' || result === 'shared-txt') {
        args.setShareSheetTarget(null);
      } else if (result === 'unavailable') {
        saveFallback();
      }
    });
  };
}
