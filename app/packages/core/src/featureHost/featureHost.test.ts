import { describe, expect, it, vi } from 'vitest';
import { createFeatureHostRegistry } from './hostRegistry';

describe('FeatureHostRegistry', () => {
  it('tracks registered, active, and lazy feature sessions with clean unsubscribe', () => {
    const registry = createFeatureHostRegistry(true);
    let booleanActive = false;
    let materialsActive = true;
    const listener = vi.fn();
    const unsubListener = registry.subscribe(listener);

    expect(registry.getStats()).toEqual({
      enabled: true,
      registeredSessions: [],
      activeSessions: [],
      lazySessions: [],
    });

    const unsubBool = registry.register({
      id: 'boolean-session',
      featureId: 'boolean',
      modeId: 'part',
      lazy: false,
      isActive: () => booleanActive,
    });
    const unsubMat = registry.register({
      id: 'materials-session',
      featureId: 'materials',
      modeId: 'materials',
      lazy: true,
      isActive: () => materialsActive,
    });

    expect(listener).toHaveBeenCalledTimes(2);
    expect(registry.has('boolean-session')).toBe(true);
    expect(registry.has('materials-session')).toBe(true);
    expect(registry.list()).toHaveLength(2);
    expect(registry.getStats()).toEqual({
      enabled: true,
      registeredSessions: ['boolean-session', 'materials-session'],
      activeSessions: ['materials-session'],
      lazySessions: ['materials-session'],
    });

    booleanActive = true;
    materialsActive = false;
    expect(registry.getStats()).toEqual({
      enabled: true,
      registeredSessions: ['boolean-session', 'materials-session'],
      activeSessions: ['boolean-session'],
      lazySessions: ['materials-session'],
    });

    unsubBool();
    expect(registry.has('boolean-session')).toBe(false);
    expect(registry.getStats().registeredSessions).toEqual(['materials-session']);
    expect(listener).toHaveBeenCalledTimes(3);

    unsubListener();
    unsubMat();
    expect(registry.list()).toHaveLength(0);
    expect(listener).toHaveBeenCalledTimes(3);

    registry.register({
      id: 'fillet-session',
      featureId: 'fillet',
      modeId: 'part',
      lazy: false,
      isActive: () => false,
    });
    expect(registry.list()).toHaveLength(1);
    registry.reset();
    expect(registry.list()).toHaveLength(0);
  });
});
