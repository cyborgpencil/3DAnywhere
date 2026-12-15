import { describe, expect, it, vi } from 'vitest';
import { createFrameScheduler } from './frameScheduler';

describe('createFrameScheduler', () => {
  it('coalesces multiple invalidate() calls into one draw per animation frame', () => {
    const callbacks = new Map<number, (nowMs: number) => void>();
    let nextId = 1;
    const draw = vi.fn();

    const scheduler = createFrameScheduler({
      draw,
      requestFrame: (cb) => {
        const id = nextId++;
        callbacks.set(id, cb);
        return id;
      },
      cancelFrame: (id) => {
        callbacks.delete(id);
      },
    });

    scheduler.invalidate();
    scheduler.invalidate();
    scheduler.invalidate();

    expect(scheduler.isPending()).toBe(true);
    expect(callbacks.size).toBe(1);
    expect(draw).not.toHaveBeenCalled();

    const first = callbacks.get(1);
    callbacks.delete(1);
    first?.(16.7);

    expect(draw).toHaveBeenCalledTimes(1);
    expect(scheduler.isPending()).toBe(false);
    expect(scheduler.getStats()).toEqual({
      drawCount: 1,
      rafDraws: 1,
      maxDrawsPerFrame: 1,
      skippedHiddenDraws: 0,
    });

    // Second frame burst
    scheduler.invalidate();
    scheduler.invalidate();
    expect(callbacks.size).toBe(1);
    const second = callbacks.get(2);
    callbacks.delete(2);
    second?.(33.4);

    expect(draw).toHaveBeenCalledTimes(2);
    expect(scheduler.getStats()).toEqual({
      drawCount: 2,
      rafDraws: 2,
      maxDrawsPerFrame: 1,
      skippedHiddenDraws: 0,
    });
  });

  it('flush() cancels pending rAF and draws synchronously, and dispose() stops future draws', () => {
    const callbacks = new Map<number, (nowMs: number) => void>();
    let nextId = 1;
    const draw = vi.fn();

    const scheduler = createFrameScheduler({
      draw,
      requestFrame: (cb) => {
        const id = nextId++;
        callbacks.set(id, cb);
        return id;
      },
      cancelFrame: (id) => {
        callbacks.delete(id);
      },
    });

    scheduler.invalidate();
    expect(scheduler.isPending()).toBe(true);
    scheduler.flush();
    expect(scheduler.isPending()).toBe(false);
    expect(callbacks.size).toBe(0);
    expect(draw).toHaveBeenCalledTimes(1);

    scheduler.invalidate();
    expect(scheduler.isPending()).toBe(true);
    scheduler.dispose();
    expect(scheduler.isPending()).toBe(false);
    expect(callbacks.size).toBe(0);

    scheduler.invalidate();
    scheduler.flush();
    expect(draw).toHaveBeenCalledTimes(1);
  });

  it('skips draws while hidden and resumes dirty draw on visibility restore', () => {
    const callbacks = new Map<number, (nowMs: number) => void>();
    let nextId = 1;
    let hidden = true;
    const draw = vi.fn();

    const scheduler = createFrameScheduler({
      draw,
      isHidden: () => hidden,
      requestFrame: (cb) => {
        const id = nextId++;
        callbacks.set(id, cb);
        return id;
      },
      cancelFrame: (id) => {
        callbacks.delete(id);
      },
    });

    scheduler.invalidate();
    scheduler.invalidate();
    expect(callbacks.size).toBe(0);
    expect(scheduler.isDirty()).toBe(true);
    expect(scheduler.getStats().skippedHiddenDraws).toBe(2);
    expect(draw).not.toHaveBeenCalled();

    hidden = false;
    scheduler.resume();
    expect(callbacks.size).toBe(1);
    const resumed = callbacks.get(1);
    callbacks.delete(1);
    resumed?.(16.7);
    expect(draw).toHaveBeenCalledTimes(1);
    expect(scheduler.isDirty()).toBe(false);

    // Hiding between invalidate() and rAF callback skips draw without losing dirty flag
    scheduler.invalidate();
    expect(callbacks.size).toBe(1);
    hidden = true;
    const skippedRaf = callbacks.get(2);
    callbacks.delete(2);
    skippedRaf?.(33.4);
    expect(draw).toHaveBeenCalledTimes(1);
    expect(scheduler.isDirty()).toBe(true);
    expect(scheduler.getStats().skippedHiddenDraws).toBe(3);

    scheduler.resetStats();
    expect(scheduler.getStats()).toEqual({
      drawCount: 0,
      rafDraws: 0,
      maxDrawsPerFrame: 0,
      skippedHiddenDraws: 0,
    });
  });
});
