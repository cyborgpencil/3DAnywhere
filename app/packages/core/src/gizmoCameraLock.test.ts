import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  acquireGizmoCameraLock,
  isGizmoCameraLocked,
  resetGizmoCameraLocks,
  subscribeGizmoCameraLock,
} from './gizmoCameraLock';

describe('gizmoCameraLock', () => {
  afterEach(() => {
    resetGizmoCameraLocks();
  });

  it('starts unlocked and acquires/releases symmetrically with idempotent release', () => {
    expect(isGizmoCameraLocked()).toBe(false);
    const release = acquireGizmoCameraLock();
    expect(isGizmoCameraLocked()).toBe(true);
    release();
    expect(isGizmoCameraLocked()).toBe(false);
    // Repeated calls to the same release handle are safe no-ops.
    release();
    expect(isGizmoCameraLocked()).toBe(false);
  });

  it('keeps the camera locked across overlapping acquisitions until the last token releases', () => {
    const releaseA = acquireGizmoCameraLock();
    const releaseB = acquireGizmoCameraLock();
    expect(isGizmoCameraLocked()).toBe(true);
    releaseA();
    expect(isGizmoCameraLocked()).toBe(true);
    releaseA();
    expect(isGizmoCameraLocked()).toBe(true);
    releaseB();
    expect(isGizmoCameraLocked()).toBe(false);
  });

  it('notifies subscribers only on locked/unlocked transitions and supports reset', () => {
    const onTransition = vi.fn();
    const unsub = subscribeGizmoCameraLock(onTransition);

    const release1 = acquireGizmoCameraLock();
    const release2 = acquireGizmoCameraLock();
    expect(onTransition).toHaveBeenCalledTimes(1);

    release1();
    expect(onTransition).toHaveBeenCalledTimes(1);

    resetGizmoCameraLocks();
    expect(isGizmoCameraLocked()).toBe(false);
    expect(onTransition).toHaveBeenCalledTimes(2);

    // Calling stale release2 after reset does not emit extra notifications.
    release2();
    expect(onTransition).toHaveBeenCalledTimes(2);

    unsub();
    const release3 = acquireGizmoCameraLock();
    release3();
    expect(onTransition).toHaveBeenCalledTimes(2);
  });
});
