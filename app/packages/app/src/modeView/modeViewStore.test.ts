import { describe, expect, it, vi } from 'vitest';
import { createModeViewStore } from './modeViewStore';

describe('createModeViewStore', () => {
  it('starts in Part with nothing ghosted', () => {
    const store = createModeViewStore();
    expect(store.getSnapshot().mode).toBe('part');
    expect(store.getSnapshot().shown.size).toBe(0);
  });

  it('turns an eye on and off and notifies only on a change', () => {
    const store = createModeViewStore();
    const listener = vi.fn();
    store.subscribe(listener);
    store.setShown('a', true);
    store.setShown('a', true);
    expect(store.getSnapshot().shown.has('a')).toBe(true);
    expect(listener).toHaveBeenCalledTimes(1);
    store.setShown('a', false);
    expect(store.getSnapshot().shown.size).toBe(0);
    expect(listener).toHaveBeenCalledTimes(2);
  });

  it('clears every ghost when the mode changes, and ignores the same mode', () => {
    const store = createModeViewStore();
    store.setShown('a', true);
    store.setMode('part');
    expect(store.getSnapshot().shown.has('a')).toBe(true);
    store.setMode('sketch');
    expect(store.getSnapshot()).toMatchObject({ mode: 'sketch' });
    expect(store.getSnapshot().shown.size).toBe(0);
  });

  it('stops notifying after unsubscribe and resets to Part', () => {
    const store = createModeViewStore();
    const listener = vi.fn();
    const off = store.subscribe(listener);
    off();
    store.setMode('sketch');
    expect(listener).not.toHaveBeenCalled();
    store.setShown('a', true);
    store.reset();
    expect(store.getSnapshot().mode).toBe('part');
    expect(store.getSnapshot().shown.size).toBe(0);
  });
});
