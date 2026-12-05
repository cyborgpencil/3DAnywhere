import type { NodeId } from '@3da/core';
import type { ModeView, ModeViewMode } from '../../../features/3d-view/src/outliner';

type Unsubscribe = () => void;

/**
 * Session-only record of which other-mode objects the user turned back on with the
 * Outliner eye. It is not part of the document (no undo step, not saved): switching
 * between Part and Sketch clears it, so each mode starts with the other mode's objects
 * auto-hidden (DESIGN.md "Auto-hide the other mode").
 */
export type ModeViewStore = {
  readonly getSnapshot: () => ModeView;
  readonly subscribe: (listener: () => void) => Unsubscribe;
  /** Sets the active work mode; a change clears the shown set. */
  readonly setMode: (mode: ModeViewMode) => void;
  /** Turns an other-mode object's eye on (ghost) or off (auto-hide). */
  readonly setShown: (id: NodeId, shown: boolean) => void;
  readonly reset: () => void;
};

export function createModeViewStore(initialMode: ModeViewMode = 'part'): ModeViewStore {
  let snapshot: ModeView = { mode: initialMode, shown: new Set<NodeId>() };
  const listeners = new Set<() => void>();
  const emit = (next: ModeView): void => {
    snapshot = next;
    for (const listener of [...listeners]) listener();
  };
  return {
    getSnapshot: () => snapshot,
    subscribe: (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    setMode: (mode) => {
      if (mode === snapshot.mode) return;
      emit({ mode, shown: new Set<NodeId>() });
    },
    setShown: (id, shown) => {
      if (snapshot.shown.has(id) === shown) return;
      const next = new Set(snapshot.shown);
      if (shown) next.add(id);
      else next.delete(id);
      emit({ mode: snapshot.mode, shown: next });
    },
    reset: () => {
      if (snapshot.shown.size === 0 && snapshot.mode === initialMode) return;
      emit({ mode: initialMode, shown: new Set<NodeId>() });
    },
  };
}
