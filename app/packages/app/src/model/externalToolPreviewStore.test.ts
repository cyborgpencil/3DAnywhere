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
    const meshes = [
      {
        mesh: {
          positionsMm: new Float32Array(0),
          normals: new Float32Array(0),
          indices: new Uint32Array(0),
          triangleCount: 0,
        },
      },
    ];
    store.set({ editingFeatureId: null, tone: 'add', meshes, offsetMm: { x: 10, y: 0, z: 0 } });
    expect(listener).toHaveBeenCalledTimes(3);
    store.set({ editingFeatureId: null, tone: 'add', meshes, offsetMm: { x: 10, y: 0, z: 0 } });
    expect(listener).toHaveBeenCalledTimes(3);
    store.set({ editingFeatureId: null, tone: 'add', meshes, offsetMm: { x: 12, y: 0, z: 0 } });
    expect(listener).toHaveBeenCalledTimes(4);
    off();
    store.set(null);
    expect(listener).toHaveBeenCalledTimes(4);
    expect(store.get()).toBeNull();
  });
});
