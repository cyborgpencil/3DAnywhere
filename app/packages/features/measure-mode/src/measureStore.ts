import type { PhotoCalibration, Point2 } from '../../photo-calibration/src/index';
import type { SavedMeasureSet } from './hostPorts';
import {
  CALIBRATION_PICKS,
  type MeasureEntry,
  type MeasurePhoto,
  type MeasureState,
  type MeasureToolId,
} from './measureTypes';
import { canFinishTool, getMeasureToolSpec } from './measureTools';

/** A fresh Measure Mode state with no photo, scale or measurements. */
export function initialMeasureState(): MeasureState {
  return {
    cameraOn: false,
    photo: null,
    step: 'calibrate',
    calMethod: 'two-point',
    presetId: 'credit-card',
    presetSide: 'length',
    knownMm: 100,
    paper: 'a4',
    calPoints: [],
    calibration: null,
    tool: null,
    pending: [],
    entries: [],
    unit: 'mm',
    snap: 'off',
    edgeSnap: true,
    noteText: '',
    parallaxZMm: 0,
    cameraHeightMm: 300,
    lensProfile: null,
    lensEnabled: true,
    activeSetId: null,
    activeSetName: '',
    scaleCheckRef: null,
    floorHeightPicking: false,
    floorHeightPoints: [],
    floorRefHeightMm: 100,
    floorUsePerspective: true,
    status: 'Open a photo or start the camera.',
    nextId: 1,
  };
}

/** Replaces the photo and clears the scale, picks and measurements (units, lens, and scale-check ref are kept). */
export function withPhoto(state: MeasureState, photo: MeasurePhoto): MeasureState {
  const baseName = photo.label.replace(/\.[^.]+$/, '') || 'Measurement set';
  return {
    ...state,
    cameraOn: false,
    photo,
    step: 'calibrate',
    calPoints: [],
    calibration: null,
    tool: null,
    pending: [],
    entries: [],
    floorHeightPicking: false,
    floorHeightPoints: [],
    activeSetId: null,
    activeSetName: baseName,
    status: `${photo.label}: set the scale to start measuring.`,
  };
}

/** Stores a new calibration and advances to measuring. */
export function withCalibration(
  state: MeasureState,
  calibration: PhotoCalibration,
  photo?: MeasurePhoto,
): MeasureState {
  return {
    ...state,
    photo: photo ?? state.photo,
    calibration,
    calPoints: [],
    step: 'measure',
    tool: state.tool ?? 'p2p',
    pending: [],
    entries: photo ? [] : state.entries,
    status: `Scale set: ${calibration.label}`,
  };
}

/** Restores a previously saved measurement set and its photo into the session state. */
export function withLoadedMeasureSet(
  state: MeasureState,
  photo: MeasurePhoto,
  set: SavedMeasureSet,
): MeasureState {
  const maxId = set.entries.reduce((acc, e) => Math.max(acc, e.id), 0);
  const calibration: PhotoCalibration | null = set.calibration
    ? {
        kind: set.calibration.kind,
        mmPerPx: set.calibration.mmPerPx,
        imageToPlane: set.calibration.imageToPlane,
        confidenceMm: set.calibration.confidenceMm,
        label: set.calibration.label,
      }
    : null;
  return {
    ...state,
    cameraOn: false,
    photo,
    calibration,
    calPoints: [],
    step: calibration ? 'measure' : 'calibrate',
    tool: calibration ? (state.tool ?? 'p2p') : null,
    pending: [],
    entries: set.entries,
    unit: set.unit,
    snap: set.snap,
    floorHeightPicking: false,
    floorHeightPoints: [],
    activeSetId: set.id,
    activeSetName: set.name,
    nextId: maxId + 1,
    status: `Loaded set "${set.name}".`,
  };
}

/** Picks a tool for the measure step and drops any half-finished picks. */
export function withTool(state: MeasureState, tool: MeasureToolId): MeasureState {
  return { ...state, step: 'measure', tool, pending: [], status: getMeasureToolSpec(tool).hint };
}

/** Switches back to the calibrate step, keeping the saved measurements. */
export function withCalibrateStep(state: MeasureState): MeasureState {
  return {
    ...state,
    step: 'calibrate',
    calPoints: [],
    pending: [],
    status: 'Set the photo scale.',
  };
}

function commitEntry(
  state: MeasureState,
  tool: MeasureToolId,
  points: readonly Point2[],
): MeasureState {
  const noteText = state.noteText.trim();
  const entry: MeasureEntry =
    tool === 'note'
      ? { id: state.nextId, tool, points, text: noteText || 'Note' }
      : noteText !== ''
        ? { id: state.nextId, tool, points, text: noteText }
        : { id: state.nextId, tool, points };
  return {
    ...state,
    entries: [...state.entries, entry],
    nextId: state.nextId + 1,
    pending: [],
    status: `${getMeasureToolSpec(tool).label} added.`,
  };
}

/** Commits an auto-detected rectangle or contour polygon as a measurement entry. */
export function commitAutoEntry(
  state: MeasureState,
  tool: 'box' | 'area',
  points: readonly Point2[],
  label: string,
): MeasureState {
  const entry: MeasureEntry = { id: state.nextId, tool, points, text: label };
  return {
    ...state,
    entries: [...state.entries, entry],
    nextId: state.nextId + 1,
    pending: [],
    status: `${label} added.`,
  };
}

/** Handles one tap or click on the photo (floor height, calibration pick, or measuring pick). */
export function pickMeasurePoint(state: MeasureState, p: Point2): MeasureState {
  if (!state.photo) return state;
  if (state.floorHeightPicking) {
    const next = state.floorHeightPoints.length >= 4 ? [p] : [...state.floorHeightPoints, p];
    const done = next.length >= 4;
    const prompts = [
      'Pick reference top (2/4).',
      'Pick target floor base (3/4).',
      'Pick target top (4/4).',
    ];
    return {
      ...state,
      floorHeightPoints: next,
      floorHeightPicking: !done,
      status: done ? 'Floor height computed.' : (prompts[next.length - 1] ?? 'Pick floor points.'),
    };
  }
  if (state.step === 'calibrate') {
    if (CALIBRATION_PICKS[state.calMethod] === 0) return state;
    const picks = state.calPoints.length >= 2 ? [p] : [...state.calPoints, p];
    return { ...state, calPoints: picks };
  }
  if (!state.tool || !state.calibration) return state;
  const spec = getMeasureToolSpec(state.tool);
  const pending = [...state.pending, p];
  if (spec.fixed !== null && pending.length >= spec.fixed)
    return commitEntry(state, state.tool, pending);
  return { ...state, pending };
}

/** Finishes a variable tool (polyline, bolt circle, area, box, count) once it has enough picks. */
export function finishMeasureTool(state: MeasureState): MeasureState {
  if (!state.tool || !canFinishTool(state.tool, state.pending.length)) return state;
  return commitEntry(state, state.tool, state.pending);
}

/** Removes the most recent pick of the active tool, floor height, or calibration. */
export function undoMeasurePick(state: MeasureState): MeasureState {
  if (state.floorHeightPicking) {
    return { ...state, floorHeightPoints: state.floorHeightPoints.slice(0, -1) };
  }
  if (state.step === 'calibrate') return { ...state, calPoints: state.calPoints.slice(0, -1) };
  return { ...state, pending: state.pending.slice(0, -1) };
}

/** Deletes one saved measurement. */
export function deleteMeasureEntry(state: MeasureState, id: number): MeasureState {
  return { ...state, entries: state.entries.filter((entry) => entry.id !== id) };
}

/** One-shot requests the eager rail sends to the lazy chrome (they need the chrome's DOM). */
export type MeasureCommand = 'camera' | 'openPhoto' | 'freeze';

/** Minimal external store (subscribe / getState) so the lazy chrome and the eager rail share one state. */
export type MeasureStore = {
  readonly getState: () => MeasureState;
  readonly subscribe: (listener: () => void) => () => void;
  readonly update: (fn: (state: MeasureState) => MeasureState) => void;
  readonly reset: () => void;
  /** Sends a command to the mounted chrome; returns false when no chrome is listening. */
  readonly command: (name: MeasureCommand) => boolean;
  readonly onCommand: (listener: (name: MeasureCommand) => void) => () => void;
};

/** Creates the Measure Mode session store. */
export function createMeasureStore(): MeasureStore {
  let state = initialMeasureState();
  const listeners = new Set<() => void>();
  const commandListeners = new Set<(name: MeasureCommand) => void>();
  const emit = (): void => {
    for (const listener of listeners) listener();
  };
  return {
    getState: () => state,
    subscribe: (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    update: (fn) => {
      const next = fn(state);
      if (next === state) return;
      state = next;
      emit();
    },
    reset: () => {
      state = initialMeasureState();
      emit();
    },
    command: (name) => {
      if (commandListeners.size === 0) return false;
      for (const listener of commandListeners) listener(name);
      return true;
    },
    onCommand: (listener) => {
      commandListeners.add(listener);
      return () => {
        commandListeners.delete(listener);
      };
    },
  };
}
