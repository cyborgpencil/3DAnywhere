export type PhotoTraceUiSnapshot = {
  readonly open: boolean;
};

let snapshot: PhotoTraceUiSnapshot = { open: false };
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

export function openPhotoTrace(): void {
  if (snapshot.open) return;
  snapshot = { open: true };
  emit();
}

export function closePhotoTrace(): void {
  if (!snapshot.open) return;
  snapshot = { open: false };
  emit();
}

export function resetPhotoTraceUi(): void {
  if (!snapshot.open) return;
  snapshot = { open: false };
  emit();
}
