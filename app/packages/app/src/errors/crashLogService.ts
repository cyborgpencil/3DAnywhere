import { isFeatureEnabled } from '@3da/core';
import {
  getAppCrashLog,
  getAppDiagnosticsLogger,
  scrubCrashText,
  type CrashErrorSource,
  type CrashLogEntry,
} from '@3da/io';
import type { AppRuntime } from '../runtime';

type FlushHandler = () => Promise<void>;
type ModeResetHandler = (modeId: string) => void;

let activeFlushHandler: FlushHandler | null = null;
let activeModeResetHandler: ModeResetHandler | null = null;
let lastAutosaveFlushAt: number | null = null;
let lastCopiedReport: string | null = null;
let listenerAttachCount = 0;
let detachListeners: (() => void) | null = null;

function messageFromUnknown(error: unknown, fallback: string): string {
  if (error instanceof Error) {
    return error.message || error.name || fallback;
  }
  if (typeof error === 'string' && error.trim().length > 0) {
    return error;
  }
  return fallback;
}

function stackFromUnknown(error: unknown): string | undefined {
  return error instanceof Error ? error.stack : undefined;
}

export function registerCrashAutosaveHandler(handler: FlushHandler | null): void {
  activeFlushHandler = handler;
}

export function registerModeResetHandler(handler: ModeResetHandler | null): void {
  activeModeResetHandler = handler;
}

export function resetRegisteredMode(modeId: string): void {
  activeModeResetHandler?.(modeId);
}

export async function flushRuntimeAutosave(runtime: AppRuntime): Promise<void> {
  await Promise.resolve(runtime.workspace.flush()).catch(() => undefined);
  await Promise.resolve(runtime.launch.saveBeforeReload()).catch(() => undefined);
  lastAutosaveFlushAt = Date.now();
}

export async function flushRegisteredAutosave(
  customFlush?: () => Promise<void> | void,
): Promise<void> {
  if (customFlush) {
    await Promise.resolve(customFlush()).catch(() => undefined);
  } else if (activeFlushHandler) {
    await Promise.resolve(activeFlushHandler()).catch(() => undefined);
  }
  lastAutosaveFlushAt = Date.now();
}

export async function recordCrashEvent(args: {
  readonly source: CrashErrorSource;
  readonly boundary: string;
  readonly message: string;
  readonly stack?: string | undefined;
}): Promise<CrashLogEntry | null> {
  if (!isFeatureEnabled('crashContainment')) {
    return null;
  }
  const scrubbedMessage = scrubCrashText(args.message) || 'Unexpected error';
  getAppDiagnosticsLogger().log('error', args.boundary || args.source, scrubbedMessage);
  return getAppCrashLog().record({
    source: args.source,
    boundary: args.boundary,
    message: scrubbedMessage,
    stack: args.stack,
  });
}

export async function recordBoundaryCrash(args: {
  readonly boundaryId: string;
  readonly error: unknown;
  readonly componentStack?: string | undefined;
}): Promise<void> {
  const stack = [stackFromUnknown(args.error), args.componentStack].filter(Boolean).join('\n');
  await recordCrashEvent({
    source: 'boundary',
    boundary: args.boundaryId,
    message: messageFromUnknown(args.error, 'Panel render error'),
    stack: stack || undefined,
  });
}

/** Formats the scrubbed local crash log and copies it to clipboard (zero personal data). */
export async function copyCrashErrorReport(options?: {
  readonly appVersion?: string | undefined;
  readonly mode?: string | undefined;
  readonly showToast?: ((text: string, tone?: 'success' | 'warn') => void) | undefined;
}): Promise<{ readonly report: string; readonly copied: boolean }> {
  const report = await getAppCrashLog().formatReport({
    appVersion: options?.appVersion ?? '0.0.0',
    mode: options?.mode ?? 'workspace',
  });
  lastCopiedReport = report;
  let copied = false;
  const nav =
    typeof navigator !== 'undefined'
      ? (navigator as Navigator & { readonly clipboard?: Clipboard | undefined })
      : undefined;
  if (nav?.clipboard && typeof nav.clipboard.writeText === 'function') {
    try {
      await nav.clipboard.writeText(report);
      copied = true;
    } catch {
      copied = false;
    }
  }
  options?.showToast?.(
    copied ? 'Error report copied' : 'Copy unavailable',
    copied ? 'success' : 'warn',
  );
  return { report, copied };
}

/** Attaches global `window` error and `unhandledrejection` listeners for the local crash log. */
export function attachGlobalCrashListeners(): () => void {
  if (typeof window === 'undefined') {
    return () => undefined;
  }
  listenerAttachCount += 1;
  if (!detachListeners) {
    const onWindowError = (event: ErrorEvent): void => {
      const msg =
        event.error instanceof Error
          ? event.error.message || event.message
          : event.message || 'Uncaught window error';
      void recordCrashEvent({
        source: 'window-error',
        boundary: 'window',
        message: msg,
        stack: stackFromUnknown(event.error),
      });
    };
    const onUnhandledRejection = (event: PromiseRejectionEvent): void => {
      void recordCrashEvent({
        source: 'unhandledrejection',
        boundary: 'promise',
        message: messageFromUnknown(event.reason, 'Unhandled promise rejection'),
        stack: stackFromUnknown(event.reason),
      });
    };
    window.addEventListener('error', onWindowError);
    window.addEventListener('unhandledrejection', onUnhandledRejection);
    detachListeners = () => {
      window.removeEventListener('error', onWindowError);
      window.removeEventListener('unhandledrejection', onUnhandledRejection);
      detachListeners = null;
    };
  }
  return () => {
    listenerAttachCount = Math.max(0, listenerAttachCount - 1);
    if (listenerAttachCount === 0 && detachListeners) {
      detachListeners();
    }
  };
}

export async function getCrashDiagnosticsState(): Promise<{
  readonly count: number;
  readonly lastAutosaveFlushAt: number | null;
  readonly lastCopiedReport: string | null;
  readonly entries: readonly CrashLogEntry[];
}> {
  const entries = await getAppCrashLog().list();
  return {
    count: entries.length,
    lastAutosaveFlushAt,
    lastCopiedReport,
    entries,
  };
}

export function resetCrashDiagnosticsStateForTest(): void {
  lastAutosaveFlushAt = null;
  lastCopiedReport = null;
}
