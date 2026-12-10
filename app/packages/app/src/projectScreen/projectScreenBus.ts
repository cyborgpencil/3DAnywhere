/** Open/closed state of the Project Screen overlay (a tiny external store, like the settings bus). */
type ProjectScreenUiState = { readonly open: boolean };

const listeners = new Set<() => void>();

let state: ProjectScreenUiState = { open: false };

function setState(next: ProjectScreenUiState): void {
  if (next.open === state.open) return;
  state = next;
  for (const listener of [...listeners]) {
    listener();
  }
}

export function getProjectScreenUiState(): ProjectScreenUiState {
  return state;
}

export function subscribeProjectScreenUi(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function openProjectScreen(): void {
  setState({ open: true });
}

export function closeProjectScreen(): void {
  setState({ open: false });
}
