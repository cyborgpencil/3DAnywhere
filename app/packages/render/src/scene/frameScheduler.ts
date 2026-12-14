export type FrameSchedulerOptions = {
  readonly draw: () => void;
  readonly requestFrame?: ((callback: (nowMs: number) => void) => number) | undefined;
  readonly cancelFrame?: ((handle: number) => void) | undefined;
};

export type FrameSchedulerStats = {
  readonly drawCount: number;
  readonly rafDraws: number;
  readonly maxDrawsPerFrame: number;
};

export type FrameScheduler = {
  readonly invalidate: () => void;
  readonly flush: () => void;
  readonly recordUnscheduledDraw: () => void;
  readonly isPending: () => boolean;
  readonly getStats: () => FrameSchedulerStats;
  readonly resetStats: () => void;
  readonly dispose: () => void;
};

/**
 * Coalesces repeated `invalidate()` calls into at most one `draw()` per animation frame,
 * while supporting synchronous `flush()` for capture and WebGL context restore.
 */
export function createFrameScheduler(options: FrameSchedulerOptions): FrameScheduler {
  const { draw } = options;
  const requestFrame =
    options.requestFrame ?? ((cb: (nowMs: number) => void) => globalThis.requestAnimationFrame(cb));
  const cancelFrame =
    options.cancelFrame ??
    ((handle: number) => {
      globalThis.cancelAnimationFrame(handle);
    });

  let dirty = false;
  let disposed = false;
  let rafHandle: number | null = null;
  let drawCount = 0;
  let rafDraws = 0;
  let maxDrawsPerFrame = 0;
  let lastFrameToken: number | null = null;
  let drawsInFrame = 0;

  const trackDraw = (frameToken: number | null, fromRaf: boolean): void => {
    drawCount += 1;
    if (fromRaf) rafDraws += 1;
    if (frameToken !== null && frameToken === lastFrameToken) {
      drawsInFrame += 1;
    } else {
      lastFrameToken = frameToken;
      drawsInFrame = 1;
    }
    if (drawsInFrame > maxDrawsPerFrame) {
      maxDrawsPerFrame = drawsInFrame;
    }
  };

  const onFrame = (nowMs: number): void => {
    rafHandle = null;
    if (disposed || !dirty) return;
    dirty = false;
    trackDraw(nowMs, true);
    draw();
  };

  return {
    invalidate: () => {
      if (disposed) return;
      dirty = true;
      if (rafHandle === null) {
        rafHandle = requestFrame(onFrame);
      }
    },
    flush: () => {
      if (disposed) return;
      if (rafHandle !== null) {
        cancelFrame(rafHandle);
        rafHandle = null;
      }
      dirty = false;
      trackDraw(null, false);
      draw();
    },
    recordUnscheduledDraw: () => {
      if (disposed) return;
      trackDraw(null, false);
    },
    isPending: () => rafHandle !== null,
    getStats: () => ({ drawCount, rafDraws, maxDrawsPerFrame }),
    resetStats: () => {
      drawCount = 0;
      rafDraws = 0;
      maxDrawsPerFrame = 0;
      lastFrameToken = null;
      drawsInFrame = 0;
    },
    dispose: () => {
      disposed = true;
      dirty = false;
      if (rafHandle !== null) {
        cancelFrame(rafHandle);
        rafHandle = null;
      }
    },
  };
}
