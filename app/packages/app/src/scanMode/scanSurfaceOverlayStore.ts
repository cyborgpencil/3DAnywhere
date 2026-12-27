import type { Vec3, Vec3Mm } from '@3da/core';
import type { ScanSurfaceOverlayPin } from '../../../features/scan-mode/src/scanSurfaceTypes';

export type ScanSurfaceQuadEdgeOverlay = {
  readonly a: Vec3Mm;
  readonly b: Vec3Mm;
  readonly crease: boolean;
};

export type ScanSurfaceOverlayState = {
  readonly active: boolean;
  readonly pickingActive: boolean;
  readonly curvePoints3D: readonly Vec3Mm[];
  readonly curveClosed: boolean;
  readonly boundaryLoops3D: readonly (readonly Vec3Mm[])[];
  readonly quadEdges?: readonly ScanSurfaceQuadEdgeOverlay[] | undefined;
  readonly pins: readonly ScanSurfaceOverlayPin[];
  readonly statusBadge: {
    readonly positionMm: Vec3Mm;
    readonly label: string;
    readonly pass: boolean;
  } | null;
  readonly onPickRay?: ((origin: Vec3, dir: Vec3) => void) | undefined;
};

const EMPTY_STATE: ScanSurfaceOverlayState = {
  active: false,
  pickingActive: false,
  curvePoints3D: [],
  curveClosed: false,
  boundaryLoops3D: [],
  pins: [],
  statusBadge: null,
};

let currentState: ScanSurfaceOverlayState = EMPTY_STATE;
const listeners = new Set<() => void>();

function notify(): void {
  for (const l of [...listeners]) l();
}

export function subscribeScanSurfaceOverlay(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function getScanSurfaceOverlayState(): ScanSurfaceOverlayState {
  return currentState;
}

export function setScanSurfaceOverlayState(next: ScanSurfaceOverlayState | null): void {
  const resolved = next ?? EMPTY_STATE;
  if (!resolved.active && !currentState.active) return;
  currentState = resolved;
  notify();
}
