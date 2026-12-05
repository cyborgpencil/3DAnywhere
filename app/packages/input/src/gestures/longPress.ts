import type { InputModifiers, Point2D } from '@3da/core';
import type { RawPointerSample } from '../pointer/types';
import { DEFAULT_PALM_REJECTION_COOLDOWN_MS } from '../profiles/profiles';
import { distanceBetween } from './helpers';

export const LONG_PRESS_HOLD_MS = 450;
export const LONG_PRESS_FEEDBACK_DELAY_MS = 150;
export const LONG_PRESS_MAX_TRAVEL_PX = 8;
export const LONG_PRESS_CONTEXTMENU_SUPPRESS_MS = 1000;

export type LongPressFeedback = {
  readonly position: Point2D;
  readonly startedAtMs: number;
  readonly delayMs: number;
  readonly holdMs: number;
};

export type LongPressEvent = {
  readonly position: Point2D;
  readonly device: 'touch' | 'pen';
  readonly modifiers: InputModifiers;
  readonly timestampMs: number;
};

export type LongPressTimerApi = {
  readonly setTimeout: (fn: () => void, ms: number) => unknown;
  readonly clearTimeout: (id: unknown) => void;
  readonly now: () => number;
};

export type LongPressRecognizerOptions = {
  readonly holdMs?: number | undefined;
  readonly feedbackDelayMs?: number | undefined;
  readonly maxTravelPx?: number | undefined;
  readonly palmRejectionCooldownMs?: number | undefined;
  readonly isToolActive?: (() => boolean) | undefined;
  readonly onFeedbackChange?: ((feedback: LongPressFeedback | null) => void) | undefined;
  readonly onLongPress?: ((event: LongPressEvent) => void) | undefined;
  readonly timers?: LongPressTimerApi | undefined;
};

export type LongPressRecognizer = {
  readonly handlePointer: (sample: RawPointerSample) => boolean;
  readonly cancel: () => void;
  readonly shouldSuppressContextMenu: (pointerType: string | undefined, nowMs?: number) => boolean;
  readonly isPointerConsumed: (pointerId: number) => boolean;
  readonly getFeedback: () => LongPressFeedback | null;
  readonly reset: () => void;
};

type PendingHold = {
  readonly pointerId: number;
  readonly device: 'touch' | 'pen';
  readonly start: Point2D;
  readonly modifiers: InputModifiers;
  readonly startedAtMs: number;
};

type LongPressState = {
  readonly holdMs: number;
  readonly feedbackDelayMs: number;
  readonly maxTravelPx: number;
  readonly palmCooldownMs: number;
  readonly isToolActive: () => boolean;
  readonly onFeedbackChange?: ((feedback: LongPressFeedback | null) => void) | undefined;
  readonly onLongPress?: ((event: LongPressEvent) => void) | undefined;
  readonly timers: LongPressTimerApi;
  readonly activeContacts: Set<number>;
  pending: PendingHold | null;
  feedback: LongPressFeedback | null;
  feedbackTimer: unknown;
  holdTimer: unknown;
  consumedPointerId: number | null;
  lastFiredAtMs: number;
  penDown: boolean;
  penHovering: boolean;
  lastPenActivityMs: number;
};

const DEFAULT_TIMERS: LongPressTimerApi = {
  setTimeout: (fn, ms) => globalThis.setTimeout(fn, ms),
  clearTimeout: (id) => {
    globalThis.clearTimeout(id as ReturnType<typeof setTimeout>);
  },
  now: () => Date.now(),
};

function setFeedback(st: LongPressState, next: LongPressFeedback | null): void {
  if (st.feedback === next) return;
  st.feedback = next;
  st.onFeedbackChange?.(next);
}

function clearTimers(st: LongPressState): void {
  if (st.feedbackTimer !== null) {
    st.timers.clearTimeout(st.feedbackTimer);
    st.feedbackTimer = null;
  }
  if (st.holdTimer !== null) {
    st.timers.clearTimeout(st.holdTimer);
    st.holdTimer = null;
  }
}

function clearPending(st: LongPressState): void {
  clearTimers(st);
  st.pending = null;
  setFeedback(st, null);
}

function isPalmBlocked(st: LongPressState, sample: RawPointerSample): boolean {
  if (sample.device !== 'touch' || st.palmCooldownMs <= 0) return false;
  if (st.penDown || st.penHovering) return true;
  return sample.timestampMs - st.lastPenActivityMs <= st.palmCooldownMs;
}

function trackPenActivity(st: LongPressState, sample: RawPointerSample): void {
  if (sample.device !== 'pen') return;
  st.lastPenActivityMs = sample.timestampMs;
  if (sample.phase === 'down') {
    if (sample.button === 0) {
      st.penDown = true;
      st.penHovering = false;
    }
  } else if (sample.phase === 'move') {
    if (sample.buttons === 0 && !st.penDown) {
      st.penHovering = true;
    }
  } else if (sample.phase === 'up' || sample.phase === 'cancel') {
    st.penDown = false;
  } else {
    st.penDown = false;
    st.penHovering = false;
  }
}

function trackContacts(st: LongPressState, sample: RawPointerSample): void {
  if (sample.device === 'mouse') return;
  if (sample.phase === 'down') {
    st.activeContacts.add(sample.pointerId);
  } else if (sample.phase === 'up' || sample.phase === 'cancel' || sample.phase === 'leave') {
    st.activeContacts.delete(sample.pointerId);
  }
}

function armHold(st: LongPressState, sample: RawPointerSample): void {
  if (sample.device === 'mouse' || sample.button !== 0) return;
  if (isPalmBlocked(st, sample)) return;
  if (st.activeContacts.size > 1 || st.isToolActive()) return;

  const startedAtMs = st.timers.now();
  const pending: PendingHold = {
    pointerId: sample.pointerId,
    device: sample.device,
    start: sample.position,
    modifiers: sample.modifiers,
    startedAtMs,
  };
  st.pending = pending;

  st.feedbackTimer = st.timers.setTimeout(() => {
    st.feedbackTimer = null;
    if (st.pending !== pending || st.activeContacts.size > 1 || st.isToolActive()) {
      clearPending(st);
      return;
    }
    setFeedback(st, {
      position: pending.start,
      startedAtMs,
      delayMs: st.feedbackDelayMs,
      holdMs: st.holdMs,
    });
  }, st.feedbackDelayMs);

  st.holdTimer = st.timers.setTimeout(() => {
    st.holdTimer = null;
    const current = st.pending;
    clearPending(st);
    if (!current || current !== pending || st.activeContacts.size > 1 || st.isToolActive()) {
      return;
    }
    st.consumedPointerId = current.pointerId;
    st.lastFiredAtMs = st.timers.now();
    st.onLongPress?.({
      position: current.start,
      device: current.device,
      modifiers: current.modifiers,
      timestampMs: st.lastFiredAtMs,
    });
  }, st.holdMs);
}

function processPointer(st: LongPressState, sample: RawPointerSample): boolean {
  if (st.consumedPointerId !== null && sample.pointerId === st.consumedPointerId) {
    trackPenActivity(st, sample);
    if (sample.phase === 'up' || sample.phase === 'cancel' || sample.phase === 'leave') {
      st.activeContacts.delete(sample.pointerId);
      st.consumedPointerId = null;
    }
    return true;
  }

  trackPenActivity(st, sample);
  trackContacts(st, sample);

  if (sample.phase === 'down') {
    if (st.pending !== null && sample.pointerId !== st.pending.pointerId) {
      clearPending(st);
      return false;
    }
    if (st.pending === null) {
      armHold(st, sample);
    }
    return false;
  }

  if (sample.phase === 'move') {
    if (st.pending && sample.pointerId === st.pending.pointerId) {
      if (
        st.isToolActive() ||
        distanceBetween(st.pending.start, sample.position) > st.maxTravelPx
      ) {
        clearPending(st);
      }
    }
    return false;
  }

  if (st.pending && sample.pointerId === st.pending.pointerId) {
    clearPending(st);
  }
  return false;
}

/** Recognizes touch and pen long-press gestures (450 ms hold, <= 8 px travel, single pointer). */
export function createLongPressRecognizer(
  options?: LongPressRecognizerOptions,
): LongPressRecognizer {
  const st: LongPressState = {
    holdMs: options?.holdMs ?? LONG_PRESS_HOLD_MS,
    feedbackDelayMs: options?.feedbackDelayMs ?? LONG_PRESS_FEEDBACK_DELAY_MS,
    maxTravelPx: options?.maxTravelPx ?? LONG_PRESS_MAX_TRAVEL_PX,
    palmCooldownMs: options?.palmRejectionCooldownMs ?? DEFAULT_PALM_REJECTION_COOLDOWN_MS,
    isToolActive: options?.isToolActive ?? (() => false),
    onFeedbackChange: options?.onFeedbackChange,
    onLongPress: options?.onLongPress,
    timers: options?.timers ?? DEFAULT_TIMERS,
    activeContacts: new Set(),
    pending: null,
    feedback: null,
    feedbackTimer: null,
    holdTimer: null,
    consumedPointerId: null,
    lastFiredAtMs: Number.NEGATIVE_INFINITY,
    penDown: false,
    penHovering: false,
    lastPenActivityMs: Number.NEGATIVE_INFINITY,
  };

  return {
    handlePointer: (sample) => processPointer(st, sample),
    cancel: () => {
      clearPending(st);
    },
    shouldSuppressContextMenu: (pointerType, nowMs = st.timers.now()) => {
      if (pointerType === 'mouse') return false;
      if (pointerType === 'touch' || pointerType === 'pen') return true;
      return (
        st.consumedPointerId !== null ||
        st.pending !== null ||
        nowMs - st.lastFiredAtMs <= LONG_PRESS_CONTEXTMENU_SUPPRESS_MS
      );
    },
    isPointerConsumed: (pointerId) =>
      st.consumedPointerId !== null && st.consumedPointerId === pointerId,
    getFeedback: () => st.feedback,
    reset: () => {
      clearPending(st);
      st.activeContacts.clear();
      st.consumedPointerId = null;
      st.lastFiredAtMs = Number.NEGATIVE_INFINITY;
      st.penDown = false;
      st.penHovering = false;
      st.lastPenActivityMs = Number.NEGATIVE_INFINITY;
    },
  };
}
