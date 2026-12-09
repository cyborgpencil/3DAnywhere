export type SettingsUiState = {
  readonly storageDiagnosticsOpen: boolean;
  readonly simulatedUpdateAvailable: boolean;
};

const listeners = new Set<() => void>();

let state: SettingsUiState = {
  storageDiagnosticsOpen: false,
  simulatedUpdateAvailable: false,
};

function setState(patch: Partial<SettingsUiState>): void {
  state = { ...state, ...patch };
  for (const listener of [...listeners]) {
    listener();
  }
}

export function getSettingsUiState(): SettingsUiState {
  return state;
}

export function subscribeSettingsUi(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function openStorageDiagnosticsModal(): void {
  setState({ storageDiagnosticsOpen: true });
}

export function closeStorageDiagnosticsModal(): void {
  setState({ storageDiagnosticsOpen: false });
}

export function setSimulatedUpdateAvailable(visible: boolean): void {
  setState({ simulatedUpdateAvailable: visible });
}
