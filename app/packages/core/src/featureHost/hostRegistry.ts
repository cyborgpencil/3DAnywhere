import type { Unsubscribe } from '../events/emitter';
import type { ModeId } from '../tools/modes';

export type FeatureSessionDescriptor = {
  readonly id: string;
  readonly featureId: string;
  readonly modeId: ModeId;
  readonly lazy: boolean;
  readonly isActive: () => boolean;
};

export type FeatureHostStats = {
  readonly enabled: boolean;
  readonly registeredSessions: readonly string[];
  readonly activeSessions: readonly string[];
  readonly lazySessions: readonly string[];
};

export type FeatureHostRegistry = {
  readonly register: (descriptor: FeatureSessionDescriptor) => Unsubscribe;
  readonly list: () => readonly FeatureSessionDescriptor[];
  readonly has: (id: string) => boolean;
  readonly getStats: () => FeatureHostStats;
  readonly subscribe: (listener: () => void) => Unsubscribe;
  readonly reset: () => void;
};

/**
 * Tracks feature-owned sessions wired through `FeatureHostContext` so mode loading,
 * active-session diagnostics, and the `?flag-featureHostApi` rollout stay inspectable.
 */
export function createFeatureHostRegistry(enabled: boolean): FeatureHostRegistry {
  const entries = new Map<string, FeatureSessionDescriptor>();
  const listeners = new Set<() => void>();

  const emit = (): void => {
    for (const listener of [...listeners]) listener();
  };

  return {
    register: (descriptor) => {
      entries.set(descriptor.id, descriptor);
      emit();
      return () => {
        if (entries.delete(descriptor.id)) emit();
      };
    },
    list: () => [...entries.values()],
    has: (id) => entries.has(id),
    getStats: () => {
      const registeredSessions: string[] = [];
      const activeSessions: string[] = [];
      const lazySessions: string[] = [];
      for (const item of entries.values()) {
        registeredSessions.push(item.id);
        if (item.isActive()) activeSessions.push(item.id);
        if (item.lazy) lazySessions.push(item.id);
      }
      registeredSessions.sort();
      activeSessions.sort();
      lazySessions.sort();
      return { enabled, registeredSessions, activeSessions, lazySessions };
    },
    subscribe: (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    reset: () => {
      if (entries.size === 0) return;
      entries.clear();
      emit();
    },
  };
}
