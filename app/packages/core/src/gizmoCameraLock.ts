/**
 * Ref-counted lock preventing viewport camera orbit, pan, and zoom while an
 * interactive gizmo handle drag is active. Uses unique per-acquisition tokens
 * so overlapping drags/releases remain balanced and release functions are
 * idempotent.
 */

const activeLocks = new Set<symbol>();
const listeners = new Set<() => void>();

function notifyListeners(): void {
  for (const listener of [...listeners]) {
    listener();
  }
}

/** Acquires a camera lock token and returns an idempotent release callback. */
export function acquireGizmoCameraLock(): () => void {
  const token = Symbol('gizmo-camera-lock');
  const wasLocked = activeLocks.size > 0;
  activeLocks.add(token);
  if (!wasLocked) {
    notifyListeners();
  }
  let released = false;
  return () => {
    if (released) {
      return;
    }
    released = true;
    if (!activeLocks.delete(token)) {
      return;
    }
    if (activeLocks.size === 0) {
      notifyListeners();
    }
  };
}

/** Returns true while any gizmo drag holds an active camera lock. */
export function isGizmoCameraLocked(): boolean {
  return activeLocks.size > 0;
}

/** Clears every active camera lock (for test reset or fatal recovery). */
export function resetGizmoCameraLocks(): void {
  if (activeLocks.size === 0) {
    return;
  }
  activeLocks.clear();
  notifyListeners();
}

/** Subscribes to transitions between locked and unlocked camera states. */
export function subscribeGizmoCameraLock(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
