import type { ModelSelectMode } from '@3da/ui';

/** The small label that follows the pointer (or the held finger) while something is lit. */
export type PickChip = {
  /** Canvas-local position of the label's anchor (px). */
  readonly x: number;
  readonly y: number;
  readonly text: string;
};

export type PickState = {
  /** Ghost sketch under the pointer (Part mode), or null. */
  readonly hoverSketchId: string | null;
  /** Ghost sketches the user picked (turquoise); session only, like the mode view. */
  readonly pickedSketchIds: ReadonlySet<string>;
  readonly chip: PickChip | null;
};

type Unsubscribe = () => void;

/**
 * Session-only hover and pick state for ghosts and the hover label. Ghost sketches are not
 * document objects in the 3D scene, so the pick lives here, next to the mode view, and is
 * never saved or put on the undo stack. Switching Part and Sketch clears it.
 */
export type PickStore = {
  readonly getSnapshot: () => PickState;
  readonly subscribe: (listener: () => void) => Unsubscribe;
  readonly setHoverSketch: (id: string | null) => void;
  /** Picks a ghost sketch: replace, add, or (add / toggle on a picked one) remove. */
  readonly pickSketch: (id: string, mode: ModelSelectMode) => void;
  readonly clearPicked: () => void;
  readonly setChip: (chip: PickChip | null) => void;
  readonly reset: () => void;
};

const NONE: ReadonlySet<string> = new Set();
const EMPTY: PickState = { hoverSketchId: null, pickedSketchIds: NONE, chip: null };

function sameChip(a: PickChip | null, b: PickChip | null): boolean {
  if (a === b) return true;
  return a !== null && b !== null && a.x === b.x && a.y === b.y && a.text === b.text;
}

export function createPickStore(): PickStore {
  let state: PickState = EMPTY;
  const listeners = new Set<() => void>();
  const emit = (next: PickState): void => {
    state = next;
    for (const listener of [...listeners]) listener();
  };
  return {
    getSnapshot: () => state,
    subscribe: (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    setHoverSketch: (id) => {
      if (state.hoverSketchId === id) return;
      emit({ ...state, hoverSketchId: id });
    },
    pickSketch: (id, mode) => {
      const picked = new Set(mode === 'replace' ? [] : state.pickedSketchIds);
      if (mode === 'subtract') picked.delete(id);
      else if (mode !== 'replace' && picked.has(id)) picked.delete(id);
      else picked.add(id);
      emit({ ...state, pickedSketchIds: picked });
    },
    clearPicked: () => {
      if (state.pickedSketchIds.size === 0) return;
      emit({ ...state, pickedSketchIds: NONE });
    },
    setChip: (chip) => {
      if (sameChip(state.chip, chip)) return;
      emit({ ...state, chip });
    },
    reset: () => {
      if (state !== EMPTY) emit(EMPTY);
    },
  };
}
