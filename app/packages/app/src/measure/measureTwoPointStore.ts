import type { Vec3, WorkspaceMeasurement } from '@3da/core';
import {
  DEFAULT_MEASURE_SNAP,
  EMPTY_PENDING,
  EMPTY_SAVED,
  addMeasurement,
  clearMeasurements,
  clickPendingPoint,
  deleteMeasurement,
  restoreMeasurements,
  toggleMeasurementVisible,
  type MeasureMode,
  type MeasureSnapChip,
  type MeasureSnapState,
  type PendingPair,
  type SavedMeasurements,
} from './measureTwoPoint';

/** Everything the Part-mode Measure card and 2-point overlay show. Immutable; replaced on change. */
export type TwoPointState = {
  readonly mode: MeasureMode;
  readonly snap: MeasureSnapState;
  readonly pending: PendingPair;
  readonly saved: SavedMeasurements;
};

export type TwoPointStore = {
  readonly subscribe: (listener: () => void) => () => void;
  readonly getState: () => TwoPointState;
  /** The saved list alone (same array until it changes), for workspace autosave. */
  readonly getSavedItems: () => readonly WorkspaceMeasurement[];
  readonly setMode: (mode: MeasureMode) => void;
  readonly toggleSnapEnabled: () => void;
  readonly toggleSnapChip: (chip: MeasureSnapChip) => void;
  /** Adds a picked point: A first, then B, then a new pair. */
  readonly clickPoint: (point: Vec3) => void;
  /** Drops the pending pair; true when there was one. */
  readonly clearPending: () => boolean;
  /** Saves the pending pair as the next `M<n>`; true when it saved. */
  readonly save: () => boolean;
  readonly toggleVisible: (id: string) => void;
  readonly remove: (id: string) => void;
  readonly clearAll: () => void;
  /** Replaces the saved list from a restored workspace and drops the pending pair. */
  readonly restore: (saved: readonly WorkspaceMeasurement[] | undefined) => void;
  /** Back to defaults, including an empty list (project change, test reset). */
  readonly reset: () => void;
};

const INITIAL: TwoPointState = {
  mode: 'auto',
  snap: DEFAULT_MEASURE_SNAP,
  pending: EMPTY_PENDING,
  saved: EMPTY_SAVED,
};

/** A small external store (subscribe / getState) kept outside React state and the document. */
export function createTwoPointStore(): TwoPointStore {
  let state = INITIAL;
  const listeners = new Set<() => void>();
  const set = (next: TwoPointState): void => {
    if (next === state) return;
    state = next;
    for (const listener of [...listeners]) listener();
  };
  return {
    subscribe: (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    getState: () => state,
    getSavedItems: () => state.saved.items,
    setMode: (mode) => {
      if (mode === state.mode) return;
      set({ ...state, mode, pending: EMPTY_PENDING });
    },
    toggleSnapEnabled: () => {
      set({ ...state, snap: { ...state.snap, enabled: !state.snap.enabled } });
    },
    toggleSnapChip: (chip) => {
      set({ ...state, snap: { ...state.snap, [chip]: !state.snap[chip] } });
    },
    clickPoint: (point) => {
      set({ ...state, pending: clickPendingPoint(state.pending, point) });
    },
    clearPending: () => {
      if (state.pending.a === null && state.pending.b === null) return false;
      set({ ...state, pending: EMPTY_PENDING });
      return true;
    },
    save: () => {
      const { a, b } = state.pending;
      if (a === null || b === null) return false;
      const saved = addMeasurement(state.saved, a, b);
      if (saved === state.saved) return false;
      set({ ...state, saved, pending: EMPTY_PENDING });
      return true;
    },
    toggleVisible: (id) => {
      set({ ...state, saved: toggleMeasurementVisible(state.saved, id) });
    },
    remove: (id) => {
      set({ ...state, saved: deleteMeasurement(state.saved, id) });
    },
    clearAll: () => {
      set({ ...state, saved: clearMeasurements(state.saved) });
    },
    restore: (saved) => {
      set({ ...state, saved: restoreMeasurements(saved), pending: EMPTY_PENDING });
    },
    reset: () => {
      set(INITIAL);
    },
  };
}
