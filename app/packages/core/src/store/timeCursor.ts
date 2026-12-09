import type { Unsubscribe } from '../events/emitter';

export const DEFAULT_TIME_CURSOR_DURATION_SEC = 5;
export const DEFAULT_TIME_CURSOR_SPEED = 1;
export const MIN_TIME_CURSOR_SPEED = 0.01;
export const MAX_TIME_CURSOR_SPEED = 100;

export type TimeCursorState = {
  readonly timeSec: number;
  readonly durationSec: number;
  readonly playing: boolean;
  readonly loop: boolean;
  readonly speed: number;
};

export type TimeCursorOptions = {
  readonly timeSec?: number | undefined;
  readonly durationSec?: number | undefined;
  readonly playing?: boolean | undefined;
  readonly loop?: boolean | undefined;
  readonly speed?: number | undefined;
};

export type TimeCursorListener = (state: TimeCursorState) => void;

export type TimeCursorStore = {
  readonly getState: () => TimeCursorState;
  readonly getSnapshot: () => TimeCursorState;
  readonly setTime: (timeSec: number) => void;
  readonly step: (deltaSec: number) => boolean;
  readonly play: () => void;
  readonly pause: () => void;
  readonly togglePlay: () => void;
  readonly setLoop: (loop: boolean) => void;
  readonly setSpeed: (speed: number) => void;
  readonly setDuration: (durationSec: number) => void;
  readonly reset: () => void;
  readonly subscribe: (listener: TimeCursorListener) => Unsubscribe;
};

function sanitizeDuration(durationSec: number): number {
  if (!Number.isFinite(durationSec) || durationSec <= 0) {
    return 0;
  }
  return durationSec;
}

function clampTime(timeSec: number, durationSec: number, fallback: number): number {
  if (!Number.isFinite(timeSec)) {
    return fallback;
  }
  if (timeSec <= 0) {
    return 0;
  }
  if (timeSec >= durationSec) {
    return durationSec;
  }
  return timeSec;
}

function sanitizeSpeed(speed: number, fallback: number): number {
  if (!Number.isFinite(speed) || speed <= 0) {
    return fallback;
  }
  if (speed < MIN_TIME_CURSOR_SPEED) {
    return MIN_TIME_CURSOR_SPEED;
  }
  if (speed > MAX_TIME_CURSOR_SPEED) {
    return MAX_TIME_CURSOR_SPEED;
  }
  return speed;
}

function stateEquals(a: TimeCursorState, b: TimeCursorState): boolean {
  return (
    a.timeSec === b.timeSec &&
    a.durationSec === b.durationSec &&
    a.playing === b.playing &&
    a.loop === b.loop &&
    a.speed === b.speed
  );
}

function advanceState(state: TimeCursorState, deltaSec: number): TimeCursorState | null {
  if (!state.playing || !Number.isFinite(deltaSec) || deltaSec <= 0) {
    return null;
  }
  if (state.durationSec <= 0) {
    return { ...state, timeSec: 0, playing: false };
  }
  const next = state.timeSec + deltaSec * state.speed;
  if (next < state.durationSec) {
    return { ...state, timeSec: next };
  }
  if (state.loop) {
    return { ...state, timeSec: next % state.durationSec };
  }
  return { ...state, timeSec: state.durationSec, playing: false };
}

/**
 * Creates an ephemeral time-cursor store for scrubbing and playback.
 * Time cursor state is view state like the camera: zero undo entries and zero autosave writes.
 */
export function createTimeCursorStore(options?: TimeCursorOptions): TimeCursorStore {
  const durationSec = sanitizeDuration(options?.durationSec ?? DEFAULT_TIME_CURSOR_DURATION_SEC);
  let state: TimeCursorState = {
    timeSec: clampTime(options?.timeSec ?? 0, durationSec, 0),
    durationSec,
    playing: Boolean(options?.playing),
    loop: Boolean(options?.loop),
    speed: sanitizeSpeed(options?.speed ?? DEFAULT_TIME_CURSOR_SPEED, DEFAULT_TIME_CURSOR_SPEED),
  };
  const listeners = new Set<TimeCursorListener>();

  const commit = (next: TimeCursorState): boolean => {
    if (stateEquals(state, next)) {
      return false;
    }
    state = next;
    for (const listener of [...listeners]) {
      listener(state);
    }
    return true;
  };

  return {
    getState: () => state,
    getSnapshot: () => state,
    setTime: (timeSec) => {
      const clamped = clampTime(timeSec, state.durationSec, state.timeSec);
      commit({ ...state, timeSec: clamped });
    },
    step: (deltaSec) => {
      const next = advanceState(state, deltaSec);
      if (!next) {
        return false;
      }
      return commit(next);
    },
    play: () => {
      if (state.playing) {
        return;
      }
      const restart = !state.loop && state.durationSec > 0 && state.timeSec >= state.durationSec;
      commit({ ...state, playing: true, timeSec: restart ? 0 : state.timeSec });
    },
    pause: () => {
      if (!state.playing) {
        return;
      }
      commit({ ...state, playing: false });
    },
    togglePlay: () => {
      if (state.playing) {
        commit({ ...state, playing: false });
        return;
      }
      const restart = !state.loop && state.durationSec > 0 && state.timeSec >= state.durationSec;
      commit({ ...state, playing: true, timeSec: restart ? 0 : state.timeSec });
    },
    setLoop: (loop) => {
      commit({ ...state, loop });
    },
    setSpeed: (speed) => {
      commit({ ...state, speed: sanitizeSpeed(speed, state.speed) });
    },
    setDuration: (nextDurationSec) => {
      const nextDuration = sanitizeDuration(nextDurationSec);
      const nextTime = clampTime(state.timeSec, nextDuration, 0);
      commit({ ...state, durationSec: nextDuration, timeSec: nextTime });
    },
    reset: () => {
      commit({ ...state, timeSec: 0, playing: false });
    },
    subscribe: (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}
