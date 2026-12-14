import { describe, expect, it, vi } from 'vitest';
import { createHarnessTracker } from './runtimeDispatch';

describe('createHarnessTracker', () => {
  it('batches view gesture notifications to once per frame when enabled', () => {
    const frames: Array<() => void> = [];
    const tracker = createHarnessTracker({
      shouldBatchViewEvents: () => true,
      requestFrame: (cb) => {
        frames.push(cb);
        return frames.length;
      },
    });

    const listener = vi.fn();
    tracker.subscribe(listener);

    tracker.recordViewEvent();
    tracker.recordViewEvent();
    tracker.recordViewEvent();

    expect(tracker.getCounts().viewGestureCount).toBe(3);
    expect(frames).toHaveLength(1);
    expect(listener).not.toHaveBeenCalled();

    frames.shift()?.();
    expect(listener).toHaveBeenCalledTimes(1);
  });
});
