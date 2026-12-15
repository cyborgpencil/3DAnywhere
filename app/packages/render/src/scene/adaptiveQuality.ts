export const ADAPTIVE_RESTORE_DELAY_MS = 120;

export type AdaptiveQualityOptions = {
  readonly isEnabled: () => boolean;
  readonly restoreDelayMs?: number | undefined;
  readonly onInteractiveChange: (interactive: boolean) => void;
  readonly setTimeoutFn?:
    ((cb: () => void, ms: number) => ReturnType<typeof setTimeout>) | undefined;
  readonly clearTimeoutFn?: ((handle: ReturnType<typeof setTimeout>) => void) | undefined;
};

export type AdaptiveQualityController = {
  readonly setPointerActive: (active: boolean) => void;
  readonly setGizmoActive: (active: boolean) => void;
  readonly pulse: () => void;
  readonly restoreImmediate: () => void;
  readonly isInteractive: () => boolean;
  readonly dispose: () => void;
};

/**
 * Coordinates interactive quality scaling (lowering DPR while orbiting/dragging/zooming and
 * restoring crisp full DPR once still or before capture/context restore).
 */
export function createAdaptiveQualityController(
  options: AdaptiveQualityOptions,
): AdaptiveQualityController {
  const restoreDelayMs = options.restoreDelayMs ?? ADAPTIVE_RESTORE_DELAY_MS;
  const setTimer =
    options.setTimeoutFn ?? ((cb: () => void, ms: number) => globalThis.setTimeout(cb, ms));
  const clearTimer =
    options.clearTimeoutFn ??
    ((h: ReturnType<typeof setTimeout>) => {
      globalThis.clearTimeout(h);
    });

  let pointerActive = false;
  let gizmoActive = false;
  let interactive = false;
  let disposed = false;
  let settleTimer: ReturnType<typeof setTimeout> | null = null;

  const clearSettle = (): void => {
    if (settleTimer !== null) {
      clearTimer(settleTimer);
      settleTimer = null;
    }
  };
  const setInteractive = (next: boolean): void => {
    if (disposed || next === interactive) return;
    interactive = next;
    options.onInteractiveChange(next);
  };
  const scheduleSettle = (): void => {
    clearSettle();
    if (pointerActive || gizmoActive || !interactive || disposed) return;
    settleTimer = setTimer(() => {
      settleTimer = null;
      if (!pointerActive && !gizmoActive && !disposed) setInteractive(false);
    }, restoreDelayMs);
  };
  const enterInteractive = (): void => {
    if (disposed || !options.isEnabled()) return;
    clearSettle();
    setInteractive(true);
  };
  const setHold = (active: boolean, isPointer: boolean): void => {
    if (disposed) return;
    if (isPointer) pointerActive = active;
    else gizmoActive = active;
    if (active) enterInteractive();
    else scheduleSettle();
  };

  return {
    setPointerActive: (active) => {
      setHold(active, true);
    },
    setGizmoActive: (active) => {
      setHold(active, false);
    },
    pulse: () => {
      if (disposed || !options.isEnabled()) return;
      enterInteractive();
      if (!pointerActive && !gizmoActive) scheduleSettle();
    },
    restoreImmediate: () => {
      if (disposed) return;
      clearSettle();
      setInteractive(false);
    },
    isInteractive: () => interactive,
    dispose: () => {
      disposed = true;
      pointerActive = false;
      gizmoActive = false;
      clearSettle();
    },
  };
}
