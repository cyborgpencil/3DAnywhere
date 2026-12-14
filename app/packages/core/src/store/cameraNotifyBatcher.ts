import type { CameraState } from '../document/types';

export type CameraNotifyBatcherOptions = {
  readonly batchCameraNotify?: boolean | undefined;
  readonly shouldBatchCameraNotify?: (() => boolean) | undefined;
  readonly requestCameraFrame?: ((callback: () => void) => number) | undefined;
  readonly cancelCameraFrame?: ((handle: number) => void) | undefined;
  readonly onNotify: (nextCamera: CameraState, previousCamera: CameraState) => void;
};

export type CameraNotifyBatcher = {
  readonly notifyOrSchedule: (
    nextCamera: CameraState,
    previousCamera: CameraState,
    batchRequested?: boolean,
  ) => void;
  readonly flush: () => void;
  readonly dispose: () => void;
};

function resolveRequestFrame(
  custom: ((callback: () => void) => number) | undefined,
): ((callback: () => void) => number) | null {
  if (custom) return custom;
  if (typeof globalThis.requestAnimationFrame === 'function') {
    return (cb) =>
      globalThis.requestAnimationFrame(() => {
        cb();
      });
  }
  return null;
}

function resolveCancelFrame(
  custom: ((handle: number) => void) | undefined,
): (handle: number) => void {
  if (custom) return custom;
  return (handle) => {
    if (typeof globalThis.cancelAnimationFrame === 'function') {
      globalThis.cancelAnimationFrame(handle);
    }
  };
}

/**
 * Coalesces rapid `setCamera` notifications to at most one listener/event pass per frame,
 * while leaving `store.getCamera()` synchronously up to date on every call.
 */
export function createCameraNotifyBatcher(
  options: CameraNotifyBatcherOptions,
): CameraNotifyBatcher {
  const requestFrame = resolveRequestFrame(options.requestCameraFrame);
  const cancelFrame = resolveCancelFrame(options.cancelCameraFrame);
  let rafHandle: number | null = null;
  let pendingPrev: CameraState | null = null;
  let pendingNext: CameraState | null = null;

  const cancelPending = (): void => {
    if (rafHandle !== null) {
      cancelFrame(rafHandle);
      rafHandle = null;
    }
  };

  const flush = (): void => {
    cancelPending();
    if (pendingPrev === null || pendingNext === null) return;
    const prev = pendingPrev;
    const next = pendingNext;
    pendingPrev = null;
    pendingNext = null;
    options.onNotify(next, prev);
  };

  return {
    notifyOrSchedule: (nextCamera, previousCamera, batchRequested) => {
      const batch = Boolean(
        options.batchCameraNotify || (batchRequested && options.shouldBatchCameraNotify?.()),
      );
      if (!batch || !requestFrame) {
        cancelPending();
        const prev = pendingPrev ?? previousCamera;
        pendingPrev = null;
        pendingNext = null;
        options.onNotify(nextCamera, prev);
        return;
      }
      if (pendingPrev === null) {
        pendingPrev = previousCamera;
      }
      pendingNext = nextCamera;
      if (rafHandle === null) {
        rafHandle = requestFrame(flush);
      }
    },
    flush,
    dispose: () => {
      cancelPending();
      pendingPrev = null;
      pendingNext = null;
    },
  };
}
