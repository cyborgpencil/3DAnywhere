import type { ScanSolidsOverlayPayload } from '../../../features/scan-mode/src/scanSolidTypes';

const EMPTY_SOLIDS_OVERLAY: ScanSolidsOverlayPayload = {
  active: false,
  bridgeStart: null,
  bridgeEnd: null,
  mountAxis: null,
  hybridBadge: null,
};

let currentState: ScanSolidsOverlayPayload = EMPTY_SOLIDS_OVERLAY;
const listeners = new Set<() => void>();

function notify(): void {
  for (const l of [...listeners]) l();
}

export function subscribeScanSolidsOverlay(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function getScanSolidsOverlayState(): ScanSolidsOverlayPayload {
  return currentState;
}

export function setScanSolidsOverlayState(next: ScanSolidsOverlayPayload | null): void {
  const resolved = next ?? EMPTY_SOLIDS_OVERLAY;
  if (!resolved.active && !currentState.active) return;
  currentState = resolved;
  notify();
}
