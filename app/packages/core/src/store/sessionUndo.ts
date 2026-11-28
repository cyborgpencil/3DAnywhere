import {
  applyStatePatches,
  produceStatePatches,
  type Draft,
  type Objectish,
  type Patch,
} from '../commands/immer';
import type { Unsubscribe } from '../events/emitter';

export type SessionUndoOutcome = 'undone' | 'cancelled' | 'pass-through';

export type SessionUndoHandler = {
  readonly canUndo: () => boolean;
  readonly canRedo: () => boolean;
  readonly undo: () => SessionUndoOutcome;
  readonly redo: () => boolean;
  readonly subscribe?: (listener: () => void) => Unsubscribe;
};

export type SessionUndoStackOptions = {
  readonly onExhausted?: () => void;
};

export type SessionUndoStack<TState extends Objectish> = {
  readonly getState: () => TState;
  readonly push: (label: string, recipe: (draft: Draft<TState>) => void) => boolean;
  readonly undo: () => SessionUndoOutcome;
  readonly redo: () => boolean;
  readonly canUndo: () => boolean;
  readonly canRedo: () => boolean;
  readonly getUndoDepth: () => number;
  readonly getRedoDepth: () => number;
  readonly reset: (nextState: TState) => void;
  readonly subscribe: (listener: () => void) => Unsubscribe;
  readonly asHandler: () => SessionUndoHandler;
};

type SessionEntry = {
  readonly label: string;
  readonly patches: readonly Patch[];
  readonly inversePatches: readonly Patch[];
};

type SessionRuntime<TState extends Objectish> = {
  state: TState;
  readonly undoStack: SessionEntry[];
  readonly redoStack: SessionEntry[];
  readonly listeners: Set<() => void>;
  readonly onExhausted: (() => void) | undefined;
};

function notifySessionListeners<TState extends Objectish>(rt: SessionRuntime<TState>): void {
  for (const listener of [...rt.listeners]) {
    listener();
  }
}

function undoSessionStep<TState extends Objectish>(rt: SessionRuntime<TState>): SessionUndoOutcome {
  const entry = rt.undoStack.pop();
  if (!entry) {
    if (rt.onExhausted) {
      rt.onExhausted();
      return 'cancelled';
    }
    return 'pass-through';
  }
  rt.state = applyStatePatches(rt.state, entry.inversePatches);
  rt.redoStack.push(entry);
  notifySessionListeners(rt);
  return 'undone';
}

function redoSessionStep<TState extends Objectish>(rt: SessionRuntime<TState>): boolean {
  const entry = rt.redoStack.pop();
  if (!entry) {
    return false;
  }
  rt.state = applyStatePatches(rt.state, entry.patches);
  rt.undoStack.push(entry);
  notifySessionListeners(rt);
  return true;
}

/** Creates a session-scoped undo/redo stack for stepping back inside an active tool session. */
export function createSessionUndoStack<TState extends Objectish>(
  initialState: TState,
  options?: SessionUndoStackOptions,
): SessionUndoStack<TState> {
  const rt: SessionRuntime<TState> = {
    state: initialState,
    undoStack: [],
    redoStack: [],
    listeners: new Set<() => void>(),
    onExhausted: options?.onExhausted,
  };

  const subscribe = (listener: () => void): Unsubscribe => {
    rt.listeners.add(listener);
    return () => {
      rt.listeners.delete(listener);
    };
  };

  const api: SessionUndoStack<TState> = {
    getState: () => rt.state,
    push: (label, recipe) => {
      const [nextState, patches, inversePatches] = produceStatePatches(rt.state, recipe);
      if (patches.length === 0) {
        return false;
      }
      rt.state = nextState;
      rt.undoStack.push({ label, patches, inversePatches });
      rt.redoStack.length = 0;
      notifySessionListeners(rt);
      return true;
    },
    undo: () => undoSessionStep(rt),
    redo: () => redoSessionStep(rt),
    canUndo: () => rt.undoStack.length > 0,
    canRedo: () => rt.redoStack.length > 0,
    getUndoDepth: () => rt.undoStack.length,
    getRedoDepth: () => rt.redoStack.length,
    reset: (nextState) => {
      rt.state = nextState;
      rt.undoStack.length = 0;
      rt.redoStack.length = 0;
      notifySessionListeners(rt);
    },
    subscribe,
    asHandler: () => ({
      canUndo: () => rt.undoStack.length > 0,
      canRedo: () => rt.redoStack.length > 0,
      undo: () => undoSessionStep(rt),
      redo: () => redoSessionStep(rt),
      subscribe,
    }),
  };

  return api;
}
