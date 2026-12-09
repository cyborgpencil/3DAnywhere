import { describe, expect, it, vi } from 'vitest';
import { createCommand } from '../commands/createCommand';
import { createDocumentStore } from './documentStore';
import {
  createTimeCursorStore,
  DEFAULT_TIME_CURSOR_DURATION_SEC,
  DEFAULT_TIME_CURSOR_SPEED,
  MAX_TIME_CURSOR_SPEED,
  MIN_TIME_CURSOR_SPEED,
} from './timeCursor';

describe('createTimeCursorStore', () => {
  it('initializes with default values and sanitizes custom options', () => {
    const def = createTimeCursorStore();
    expect(def.getState()).toEqual({
      timeSec: 0,
      durationSec: DEFAULT_TIME_CURSOR_DURATION_SEC,
      playing: false,
      loop: false,
      speed: DEFAULT_TIME_CURSOR_SPEED,
    });
    expect(def.getSnapshot()).toBe(def.getState());

    const custom = createTimeCursorStore({
      timeSec: 12,
      durationSec: 4,
      playing: true,
      loop: true,
      speed: 999,
    });
    expect(custom.getState()).toEqual({
      timeSec: 4,
      durationSec: 4,
      playing: true,
      loop: true,
      speed: MAX_TIME_CURSOR_SPEED,
    });

    const zeroDur = createTimeCursorStore({ durationSec: -2, timeSec: 1, speed: 0.0001 });
    expect(zeroDur.getState()).toEqual({
      timeSec: 0,
      durationSec: 0,
      playing: false,
      loop: false,
      speed: MIN_TIME_CURSOR_SPEED,
    });
  });

  it('clamps setTime and deduplicates no-op updates without notifying listeners', () => {
    const cursor = createTimeCursorStore({ durationSec: 10 });
    const listener = vi.fn();
    const unsub = cursor.subscribe(listener);

    const snap0 = cursor.getSnapshot();
    cursor.setTime(0);
    cursor.setTime(Number.NaN);
    expect(listener).not.toHaveBeenCalled();
    expect(cursor.getSnapshot()).toBe(snap0);

    cursor.setTime(-5);
    expect(cursor.getState().timeSec).toBe(0);
    expect(listener).not.toHaveBeenCalled();

    cursor.setTime(3.25);
    expect(cursor.getState().timeSec).toBe(3.25);
    expect(listener).toHaveBeenCalledTimes(1);

    cursor.setTime(3.25);
    expect(listener).toHaveBeenCalledTimes(1);

    cursor.setTime(99);
    expect(cursor.getState().timeSec).toBe(10);
    expect(listener).toHaveBeenCalledTimes(2);

    unsub();
    cursor.setTime(1);
    expect(listener).toHaveBeenCalledTimes(2);
  });

  it('handles play, pause, togglePlay, loop, speed, duration, and reset', () => {
    const cursor = createTimeCursorStore({ durationSec: 4 });
    const listener = vi.fn();
    cursor.subscribe(listener);

    cursor.play();
    expect(cursor.getState().playing).toBe(true);
    cursor.play(); // no-op
    expect(listener).toHaveBeenCalledTimes(1);

    cursor.pause();
    expect(cursor.getState().playing).toBe(false);
    cursor.pause(); // no-op
    expect(listener).toHaveBeenCalledTimes(2);

    cursor.togglePlay();
    expect(cursor.getState().playing).toBe(true);
    cursor.togglePlay();
    expect(cursor.getState().playing).toBe(false);

    cursor.setLoop(true);
    cursor.setSpeed(2);
    expect(cursor.getState().loop).toBe(true);
    expect(cursor.getState().speed).toBe(2);

    cursor.setSpeed(Number.POSITIVE_INFINITY);
    expect(cursor.getState().speed).toBe(2);

    cursor.setTime(3.5);
    cursor.setDuration(2);
    expect(cursor.getState().durationSec).toBe(2);
    expect(cursor.getState().timeSec).toBe(2);

    cursor.play();
    cursor.reset();
    expect(cursor.getState().timeSec).toBe(0);
    expect(cursor.getState().playing).toBe(false);
  });

  it('steps playback with speed, auto-pauses at end when non-looping, and wraps when looping', () => {
    const cursor = createTimeCursorStore({ durationSec: 4, speed: 2 });
    expect(cursor.step(0.5)).toBe(false); // paused

    cursor.play();
    expect(cursor.step(0)).toBe(false);
    expect(cursor.step(-1)).toBe(false);
    expect(cursor.step(1)).toBe(true);
    expect(cursor.getState().timeSec).toBe(2);

    expect(cursor.step(1.5)).toBe(true);
    expect(cursor.getState().timeSec).toBe(4);
    expect(cursor.getState().playing).toBe(false);

    // Calling play() at end of non-looping timeline restarts at 0
    cursor.play();
    expect(cursor.getState().playing).toBe(true);
    expect(cursor.getState().timeSec).toBe(0);

    // Looping wraps past duration
    cursor.setLoop(true);
    cursor.step(2.5); // 2.5 * 2 = 5.0 -> 5.0 % 4 = 1.0
    expect(cursor.getState().playing).toBe(true);
    expect(cursor.getState().timeSec).toBe(1);

    // Zero duration stops cleanly
    cursor.setDuration(0);
    expect(cursor.step(0.1)).toBe(true);
    expect(cursor.getState().timeSec).toBe(0);
    expect(cursor.getState().playing).toBe(false);
  });

  it('writes zero undo entries and zero document/autosave change events across scrubs and playback', () => {
    const docStore = createDocumentStore();
    const onDocChange = vi.fn();
    const onHistoryChange = vi.fn();
    docStore.on('change', onDocChange);
    docStore.on('history', onHistoryChange);

    // Verify normal docStore baseline is clean
    const cursor = createTimeCursorStore({ durationSec: 10 });
    for (let i = 1; i <= 100; i += 1) {
      cursor.setTime(i * 0.1);
    }
    cursor.play();
    for (let i = 0; i < 20; i += 1) {
      cursor.step(0.016);
    }
    cursor.pause();
    cursor.reset();

    expect(onDocChange).not.toHaveBeenCalled();
    expect(onHistoryChange).not.toHaveBeenCalled();
    expect(docStore.canUndo()).toBe(false);
    expect(docStore.getHistorySnapshot().undoDepth).toBe(0);

    // Even after a real document command exists, cursor scrubs do not touch undo stack
    const rename = createCommand('rename-test', 'Rename test', (draft) => {
      draft.name = 'Updated';
    });
    expect(docStore.dispatch(rename)).toBe(true);
    expect(docStore.getHistorySnapshot().undoDepth).toBe(1);
    onDocChange.mockClear();
    onHistoryChange.mockClear();

    cursor.setTime(4.2);
    cursor.play();
    cursor.step(0.5);
    expect(onDocChange).not.toHaveBeenCalled();
    expect(onHistoryChange).not.toHaveBeenCalled();
    expect(docStore.getHistorySnapshot().undoDepth).toBe(1);
  });
});
