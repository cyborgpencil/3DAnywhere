import { useEffect, useRef, useState, type RefObject } from 'react';
import {
  STORAGE_CRITICAL_THRESHOLD,
  checkStorageQuotaWarning,
  formatStorageQuotaSummary,
  getAppDiagnosticsLogger,
} from '@3da/io';
import type { AppRuntime } from '../runtime';

export const STORAGE_QUOTA_CHECK_EVENT = '3da:check-storage-quota';
const STORAGE_QUOTA_POLL_MS = 60_000;
const STORAGE_QUOTA_STORE_THROTTLE_MS = 15_000;

export type StorageQuotaWarningUiState = {
  readonly visible: boolean;
  readonly percentUsed: number;
  readonly usageSummary: string;
  readonly critical: boolean;
  readonly dismiss: () => void;
};

type DismissedBand = 'warning' | 'critical' | null;

type QuotaState = {
  readonly active: boolean;
  readonly percentUsed: number;
  readonly usageSummary: string;
  readonly critical: boolean;
};

function resolveBand(ratio: number | null): DismissedBand {
  if (ratio === null) return null;
  return ratio >= STORAGE_CRITICAL_THRESHOLD ? 'critical' : 'warning';
}

function shouldShowForBand(
  active: boolean,
  band: DismissedBand,
  dismissed: DismissedBand,
): boolean {
  if (!active || band === null || dismissed === 'critical') return false;
  return dismissed !== band;
}

function useEscapeDismissQuota(visible: boolean, onDismiss: () => void): void {
  useEffect(() => {
    if (!visible) return undefined;
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') onDismiss();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [onDismiss, visible]);
}

function useStorageQuotaSubscription(
  runtime: AppRuntime,
  refs: {
    readonly activeBandRef: RefObject<DismissedBand>;
    readonly loggedBandRef: RefObject<DismissedBand>;
    readonly lastCheckAtRef: RefObject<number>;
  },
  setState: React.Dispatch<React.SetStateAction<QuotaState>>,
  setDismissedBand: React.Dispatch<React.SetStateAction<DismissedBand>>,
): void {
  useEffect(() => {
    let cancelled = false;
    const runCheck = (force: boolean): void => {
      const now = Date.now();
      if (!force && now - refs.lastCheckAtRef.current < STORAGE_QUOTA_STORE_THROTTLE_MS) return;
      refs.lastCheckAtRef.current = now;
      void checkStorageQuotaWarning(runtime.storage).then((status) => {
        if (cancelled) return;
        if (status.level !== 'warning') {
          refs.activeBandRef.current = null;
          refs.loggedBandRef.current = null;
          setState((prev) => (prev.active ? { ...prev, active: false } : prev));
          setDismissedBand(null);
          return;
        }
        const band = resolveBand(status.ratio);
        const summary = formatStorageQuotaSummary(status);
        refs.activeBandRef.current = band;
        setState({
          active: true,
          percentUsed: status.percentUsed ?? 80,
          usageSummary: summary,
          critical: band === 'critical',
        });
        if (refs.loggedBandRef.current !== band) {
          refs.loggedBandRef.current = band;
          getAppDiagnosticsLogger().log(
            'warn',
            'storage',
            `Browser storage at ${String(status.percentUsed ?? 80)}% (${summary})`,
          );
        }
      });
    };

    runCheck(true);
    const interval = setInterval(() => {
      if (typeof document === 'undefined' || !document.hidden) runCheck(true);
    }, STORAGE_QUOTA_POLL_MS);
    const onCheckEvent = (): void => {
      runCheck(true);
    };
    const onVisibility = (): void => {
      if (!document.hidden) runCheck(true);
    };
    const unsubStore = runtime.store.subscribe(() => {
      runCheck(false);
    });
    window.addEventListener(STORAGE_QUOTA_CHECK_EVENT, onCheckEvent);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      cancelled = true;
      clearInterval(interval);
      unsubStore();
      window.removeEventListener(STORAGE_QUOTA_CHECK_EVENT, onCheckEvent);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [refs, runtime, setDismissedBand, setState]);
}

/** Monitors `runtime.storage.estimate()` and exposes non-blocking 80%/95% warning state. */
export function useStorageQuotaWarning(
  runtime: AppRuntime,
  suppressedByFullModal: boolean,
): StorageQuotaWarningUiState {
  const [state, setState] = useState<QuotaState>({
    active: false,
    percentUsed: 0,
    usageSummary: '',
    critical: false,
  });
  const [dismissedBand, setDismissedBand] = useState<DismissedBand>(null);
  const activeBandRef = useRef<DismissedBand>(null);
  const loggedBandRef = useRef<DismissedBand>(null);
  const lastCheckAtRef = useRef(0);
  const refs = useRef({ activeBandRef, loggedBandRef, lastCheckAtRef }).current;

  useStorageQuotaSubscription(runtime, refs, setState, setDismissedBand);

  const dismiss = (): void => {
    setDismissedBand(activeBandRef.current ?? 'warning');
  };
  const visible =
    !suppressedByFullModal && shouldShowForBand(state.active, activeBandRef.current, dismissedBand);
  useEscapeDismissQuota(visible, dismiss);

  return {
    visible,
    percentUsed: state.percentUsed,
    usageSummary: state.usageSummary,
    critical: state.critical,
    dismiss,
  };
}
