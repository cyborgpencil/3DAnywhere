import { scrubDiagnosticsText } from '@3da/io';

export type CorruptFileErrorState = {
  readonly fileName: string;
  readonly message: string;
};

export type SimulatedErrorKind = 'rebuild' | 'kernel' | 'storage-full' | 'corrupt-file';

export type ErrorsUiState = {
  readonly diagnosticsOpen: boolean;
  readonly corruptFile: CorruptFileErrorState | null;
  readonly simulatedRebuildError: {
    readonly featureLabel?: string | undefined;
    readonly message: string;
  } | null;
  readonly simulatedKernelError: string | null;
  readonly simulatedStorageFull: string | null;
  readonly dismissedRebuildKey: string | null;
  readonly dismissedKernelKey: string | null;
};

const listeners = new Set<() => void>();

let state: ErrorsUiState = {
  diagnosticsOpen: false,
  corruptFile: null,
  simulatedRebuildError: null,
  simulatedKernelError: null,
  simulatedStorageFull: null,
  dismissedRebuildKey: null,
  dismissedKernelKey: null,
};

function setState(patch: Partial<ErrorsUiState>): void {
  state = { ...state, ...patch };
  for (const listener of [...listeners]) {
    listener();
  }
}

export function getErrorsUiState(): ErrorsUiState {
  return state;
}

export function subscribeErrorsUi(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function openDiagnosticsModal(): void {
  setState({ diagnosticsOpen: true });
}

export function closeDiagnosticsModal(): void {
  setState({ diagnosticsOpen: false });
}

export function reportCorruptFileError(fileName: string, message: string): void {
  setState({
    corruptFile: {
      fileName: scrubDiagnosticsText(fileName) || 'file',
      message: scrubDiagnosticsText(message) || 'The file could not be opened.',
    },
  });
}

export function clearCorruptFileError(): void {
  setState({ corruptFile: null });
}

export function dismissRebuildBanner(key: string): void {
  setState({ dismissedRebuildKey: key, simulatedRebuildError: null });
}

/**
 * Shows the "Rebuild failed" banner for a failure found when the user pressed OK / Apply (the live
 * preview never shows it, 2026-12-08). Cleared by `clearRebuildFailureReport` or the banner's Dismiss.
 */
export function reportRebuildFailure(message: string, featureLabel?: string): void {
  setState({
    simulatedRebuildError: { message: scrubDiagnosticsText(message) || message, featureLabel },
    dismissedRebuildKey: null,
  });
}

export function clearRebuildFailureReport(): void {
  if (state.simulatedRebuildError !== null) setState({ simulatedRebuildError: null });
}

export function dismissKernelCrash(key: string): void {
  setState({ dismissedKernelKey: key, simulatedKernelError: null });
}

export function dismissSimulatedStorageFull(): void {
  setState({ simulatedStorageFull: null });
}

export function setSimulatedError(
  kind: SimulatedErrorKind | 'clear',
  options?: {
    readonly message?: string | undefined;
    readonly fileName?: string | undefined;
    readonly featureLabel?: string | undefined;
  },
): void {
  if (kind === 'clear') {
    setState({
      corruptFile: null,
      simulatedRebuildError: null,
      simulatedKernelError: null,
      simulatedStorageFull: null,
      dismissedRebuildKey: null,
      dismissedKernelKey: null,
    });
    return;
  }
  const msg = scrubDiagnosticsText(options?.message ?? '') || undefined;
  if (kind === 'rebuild') {
    setState({
      simulatedRebuildError: {
        featureLabel: options?.featureLabel ?? 'Extrude 1',
        message: msg ?? 'The extruded profile self-intersects or is open.',
      },
      dismissedRebuildKey: null,
    });
    return;
  }
  if (kind === 'kernel') {
    setState({
      simulatedKernelError: msg ?? 'The 3D geometry worker stopped responding.',
      dismissedKernelKey: null,
    });
    return;
  }
  if (kind === 'storage-full') {
    setState({
      simulatedStorageFull:
        msg ?? 'Browser storage is full. Export your .3da backup before continuing.',
    });
    return;
  }
  reportCorruptFileError(
    options?.fileName ?? 'broken.3da',
    msg ?? 'This archive is incomplete or not a valid .3da file.',
  );
}
