import { describe, expect, it, vi } from 'vitest';
import { createExternalToolPreviewStore } from './externalToolPreviewStore';

describe('externalToolPreviewStore', () => {
  it('notifies only when the session really changes and stops after unsubscribe', () => {
    const store = createExternalToolPreviewStore();
    const listener = vi.fn();
    const off = store.subscribe(listener);
    expect(store.get()).toBeNull();
    store.set(null);
    expect(listener).not.toHaveBeenCalled();
    store.set({ editingFeatureId: null, tone: 'add' });
    store.set({ editingFeatureId: null, tone: 'add' });
    expect(listener).toHaveBeenCalledTimes(1);
    store.set({ editingFeatureId: 'split-1', tone: 'add' });
    expect(listener).toHaveBeenCalledTimes(2);
    expect(store.get()).toEqual({ editingFeatureId: 'split-1', tone: 'add' });
    off();
    store.set(null);
    expect(listener).toHaveBeenCalledTimes(2);
    expect(store.get()).toBeNull();
  });
});
