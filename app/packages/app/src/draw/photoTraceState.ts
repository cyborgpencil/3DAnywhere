import type { ShowToast } from '../files/projectFileActions';

export type PhotoTraceUiCallbacks = {
  readonly ensureSketchReady?: (() => void) | undefined;
  readonly showToast?: ShowToast | undefined;
};

export type PhotoTraceUiSnapshot = {
  readonly open: boolean;
  readonly ensureSketchReady: (() => void) | null;
  readonly showToast: ShowToast | null;
};

let snapshot: PhotoTraceUiSnapshot = { open: false, ensureSketchReady: null, showToast: null };
const listeners = new Set<() => void>();

function emit(): void {
  for (const listener of listeners) listener();
}

export function getPhotoTraceUiSnapshot(): PhotoTraceUiSnapshot {
  return snapshot;
}

export function subscribePhotoTraceUi(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function openPhotoTrace(callbacks?: PhotoTraceUiCallbacks): void {
  const nextEnsure = callbacks?.ensureSketchReady ?? snapshot.ensureSketchReady;
  const nextToast = callbacks?.showToast ?? snapshot.showToast;
  if (
    snapshot.open &&
    snapshot.ensureSketchReady === nextEnsure &&
    snapshot.showToast === nextToast
  ) {
    return;
  }
  snapshot = { open: true, ensureSketchReady: nextEnsure, showToast: nextToast };
  emit();
}

export function closePhotoTrace(): void {
  if (!snapshot.open) return;
  snapshot = { open: false, ensureSketchReady: null, showToast: null };
  emit();
}

export function resetPhotoTraceUi(): void {
  if (!snapshot.open && snapshot.ensureSketchReady === null && snapshot.showToast === null) return;
  snapshot = { open: false, ensureSketchReady: null, showToast: null };
  emit();
}
