export type FrameSchedulerOptions = {
  readonly draw: () => void;
  readonly isHidden?: (() => boolean) | undefined;
  readonly requestFrame?: ((callback: (nowMs: number) => void) => number) | undefined;
  readonly cancelFrame?: ((handle: number) => void) | undefined;
};

export type FrameSchedulerStats = {
  readonly drawCount: number;
  readonly rafDraws: number;
  readonly maxDrawsPerFrame: number;
  readonly skippedHiddenDraws: number;
};

export type FrameScheduler = {
  readonly invalidate: () => void;
  readonly flush: () => void;
  readonly resume: () => void;
  readonly recordUnscheduledDraw: () => void;
  readonly recordHiddenSkip: () => void;
  readonly isPending: () => boolean;
  readonly isDirty: () => boolean;
  readonly getStats: () => FrameSchedulerStats;
  readonly resetStats: () => void;
  readonly dispose: () => void;
};

function createStatsTracker() {
  let drawCount = 0;
  let rafDraws = 0;
  let maxDrawsPerFrame = 0;
  let skippedHiddenDraws = 0;
  let lastFrameToken: number | null = null;
  let drawsInFrame = 0;

  return {
    recordDraw: (frameToken: number | null, fromRaf: boolean): void => {
      drawCount += 1;
      if (fromRaf) rafDraws += 1;
      drawsInFrame = frameToken !== null && frameToken === lastFrameToken ? drawsInFrame + 1 : 1;
      lastFrameToken = frameToken;
      if (drawsInFrame > maxDrawsPerFrame) maxDrawsPerFrame = drawsInFrame;
    },
    recordHiddenSkip: (): void => {
      skippedHiddenDraws += 1;
    },
    getStats: (): FrameSchedulerStats => ({
      drawCount,
      rafDraws,
      maxDrawsPerFrame,
      skippedHiddenDraws,
    }),
    reset: (): void => {
      drawCount = 0;
      rafDraws = 0;
      maxDrawsPerFrame = 0;
      skippedHiddenDraws = 0;
      lastFrameToken = null;
      drawsInFrame = 0;
    },
  };
}

/**
 * Coalesces repeated `invalidate()` calls into at most one `draw()` per animation frame,
 * skips draws while the page is hidden, and supports synchronous `flush()` for capture.
 */
export function createFrameScheduler(options: FrameSchedulerOptions): FrameScheduler {
  const { draw, isHidden } = options;
  const reqFrame =
    options.requestFrame ?? ((cb: (nowMs: number) => void) => globalThis.requestAnimationFrame(cb));
  const canFrame =
    options.cancelFrame ??
    ((h: number) => {
      globalThis.cancelAnimationFrame(h);
    });
  const stats = createStatsTracker();
  let dirty = false;
  let disposed = false;
  let rafHandle: number | null = null;

  const cancelPending = (): void => {
    if (rafHandle !== null) {
      canFrame(rafHandle);
      rafHandle = null;
    }
  };
  const onFrame = (nowMs: number): void => {
    rafHandle = null;
    if (disposed || !dirty) return;
    if (isHidden?.()) {
      stats.recordHiddenSkip();
      return;
    }
    dirty = false;
    stats.recordDraw(nowMs, true);
    draw();
  };

  return {
    invalidate: () => {
      if (disposed) return;
      dirty = true;
      if (isHidden?.()) {
        stats.recordHiddenSkip();
        cancelPending();
        return;
      }
      if (rafHandle === null) rafHandle = reqFrame(onFrame);
    },
    flush: () => {
      if (disposed) return;
      cancelPending();
      dirty = false;
      stats.recordDraw(null, false);
      draw();
    },
    resume: () => {
      if (disposed || !dirty || isHidden?.() || rafHandle !== null) return;
      rafHandle = reqFrame(onFrame);
    },
    recordUnscheduledDraw: () => {
      if (!disposed) stats.recordDraw(null, false);
    },
    recordHiddenSkip: () => {
      if (!disposed) {
        dirty = true;
        stats.recordHiddenSkip();
      }
    },
    isPending: () => rafHandle !== null,
    isDirty: () => dirty,
    getStats: stats.getStats,
    resetStats: stats.reset,
    dispose: () => {
      disposed = true;
      dirty = false;
      cancelPending();
    },
  };
}
