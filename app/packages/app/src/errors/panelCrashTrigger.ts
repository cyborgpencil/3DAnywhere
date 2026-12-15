const listeners = new Set<() => void>();
const forcedCrashes = new Map<string, string>();

function notify(): void {
  for (const listener of [...listeners]) {
    listener();
  }
}

export function triggerPanelCrash(boundaryId: string, message?: string): void {
  forcedCrashes.set(boundaryId, message ?? `Simulated render crash in ${boundaryId}`);
  notify();
}

export function clearForcedPanelCrash(boundaryId: string): void {
  if (forcedCrashes.delete(boundaryId)) {
    notify();
  }
}

export function clearAllForcedPanelCrashes(): void {
  if (forcedCrashes.size > 0) {
    forcedCrashes.clear();
    notify();
  }
}

export function getForcedPanelCrash(boundaryId: string): string | null {
  return forcedCrashes.get(boundaryId) ?? null;
}

export function subscribePanelCrashTriggers(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
