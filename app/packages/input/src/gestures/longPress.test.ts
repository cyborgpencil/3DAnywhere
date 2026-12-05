import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { InputModifiers } from '@3da/core';
import type { RawPointerDevice, RawPointerPhase, RawPointerSample } from '../pointer/types';
import {
  LONG_PRESS_FEEDBACK_DELAY_MS,
  LONG_PRESS_HOLD_MS,
  createLongPressRecognizer,
  type LongPressEvent,
  type LongPressFeedback,
} from './longPress';

const NO_MODS: InputModifiers = { shift: false, ctrl: false, alt: false, meta: false };

function ptr(
  device: RawPointerDevice,
  phase: RawPointerPhase,
  x: number,
  y: number,
  timestampMs: number,
  extra?: Partial<RawPointerSample>,
): RawPointerSample {
  return {
    pointerId: 1,
    device,
    phase,
    position: { x, y },
    button: phase === 'move' || phase === 'leave' ? -1 : 0,
    buttons: phase === 'down' || phase === 'move' ? 1 : 0,
    modifiers: NO_MODS,
    timestampMs,
    ...extra,
  };
}

describe('createLongPressRecognizer', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(10_000);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('shows feedback at 150 ms, fires at 450 ms, clears feedback, and consumes lift for touch and pen', () => {
    for (const device of ['touch', 'pen'] as const) {
      const feedbacks: (LongPressFeedback | null)[] = [];
      const fired: LongPressEvent[] = [];
      const rec = createLongPressRecognizer({
        onFeedbackChange: (fb) => feedbacks.push(fb),
        onLongPress: (ev) => fired.push(ev),
      });

      expect(rec.handlePointer(ptr(device, 'down', 200, 300, 100))).toBe(false);
      vi.advanceTimersByTime(LONG_PRESS_FEEDBACK_DELAY_MS - 1);
      expect(feedbacks).toEqual([]);

      vi.advanceTimersByTime(1);
      expect(feedbacks).toHaveLength(1);
      expect(feedbacks[0]).toMatchObject({
        position: { x: 200, y: 300 },
        delayMs: LONG_PRESS_FEEDBACK_DELAY_MS,
        holdMs: LONG_PRESS_HOLD_MS,
      });
      expect(fired).toEqual([]);

      vi.advanceTimersByTime(LONG_PRESS_HOLD_MS - LONG_PRESS_FEEDBACK_DELAY_MS);
      expect(fired).toHaveLength(1);
      expect(fired[0]).toMatchObject({
        position: { x: 200, y: 300 },
        device,
      });
      expect(feedbacks[feedbacks.length - 1]).toBeNull();
      expect(rec.getFeedback()).toBeNull();
      expect(rec.isPointerConsumed(1)).toBe(true);

      expect(rec.handlePointer(ptr(device, 'move', 202, 302, 600))).toBe(true);
      expect(rec.handlePointer(ptr(device, 'up', 202, 302, 610, { buttons: 0 }))).toBe(true);
      expect(rec.isPointerConsumed(1)).toBe(false);

      // Next fresh press works normally.
      expect(rec.handlePointer(ptr(device, 'down', 150, 250, 700, { pointerId: 2 }))).toBe(false);
      vi.advanceTimersByTime(LONG_PRESS_HOLD_MS);
      expect(fired).toHaveLength(2);
      expect(
        rec.handlePointer(ptr(device, 'up', 150, 250, 1200, { pointerId: 2, buttons: 0 })),
      ).toBe(true);
    }
  });

  it('does not fire on a short press (< 450 ms) and clears feedback on lift', () => {
    const feedbacks: (LongPressFeedback | null)[] = [];
    const fired: LongPressEvent[] = [];
    const rec = createLongPressRecognizer({
      onFeedbackChange: (fb) => feedbacks.push(fb),
      onLongPress: (ev) => fired.push(ev),
    });

    rec.handlePointer(ptr('touch', 'down', 120, 180, 10));
    vi.advanceTimersByTime(200);
    expect(rec.getFeedback()).not.toBeNull();

    expect(rec.handlePointer(ptr('touch', 'up', 120, 180, 210, { buttons: 0 }))).toBe(false);
    expect(rec.getFeedback()).toBeNull();
    vi.advanceTimersByTime(500);
    expect(fired).toEqual([]);
    expect(feedbacks[feedbacks.length - 1]).toBeNull();
  });

  it('allows travel <= 8 px and cancels when travel exceeds 8 px before 450 ms', () => {
    const fired: LongPressEvent[] = [];
    const rec = createLongPressRecognizer({
      onLongPress: (ev) => fired.push(ev),
    });

    // Exactly 8 px stays armed.
    rec.handlePointer(ptr('touch', 'down', 100, 100, 10));
    rec.handlePointer(ptr('touch', 'move', 108, 100, 100));
    vi.advanceTimersByTime(LONG_PRESS_HOLD_MS);
    expect(fired).toHaveLength(1);
    rec.handlePointer(ptr('touch', 'up', 108, 100, 500, { buttons: 0 }));

    // 9 px (> 8 px) cancels hold and clears feedback.
    rec.handlePointer(ptr('touch', 'down', 100, 100, 600, { pointerId: 2 }));
    vi.advanceTimersByTime(200);
    expect(rec.getFeedback()).not.toBeNull();
    rec.handlePointer(ptr('touch', 'move', 109, 100, 810, { pointerId: 2 }));
    expect(rec.getFeedback()).toBeNull();
    vi.advanceTimersByTime(500);
    expect(fired).toHaveLength(1);
    expect(
      rec.handlePointer(ptr('touch', 'up', 109, 100, 1300, { pointerId: 2, buttons: 0 })),
    ).toBe(false);
  });

  it('cancels when a second finger touches down', () => {
    const fired: LongPressEvent[] = [];
    const rec = createLongPressRecognizer({
      onLongPress: (ev) => fired.push(ev),
    });

    rec.handlePointer(ptr('touch', 'down', 100, 100, 10, { pointerId: 1 }));
    vi.advanceTimersByTime(200);
    expect(rec.getFeedback()).not.toBeNull();

    rec.handlePointer(ptr('touch', 'down', 180, 100, 210, { pointerId: 2 }));
    expect(rec.getFeedback()).toBeNull();
    vi.advanceTimersByTime(500);
    expect(fired).toEqual([]);
  });

  it('is a no-op when a drawing tool is active or activates mid-hold, and ignores mouse', () => {
    let toolActive = true;
    const fired: LongPressEvent[] = [];
    const rec = createLongPressRecognizer({
      isToolActive: () => toolActive,
      onLongPress: (ev) => fired.push(ev),
    });

    rec.handlePointer(ptr('touch', 'down', 100, 100, 10));
    vi.advanceTimersByTime(500);
    expect(rec.getFeedback()).toBeNull();
    expect(fired).toEqual([]);
    rec.handlePointer(ptr('touch', 'up', 100, 100, 510, { buttons: 0 }));

    // Tool activates mid-hold -> cancels before firing.
    toolActive = false;
    rec.handlePointer(ptr('touch', 'down', 100, 100, 600, { pointerId: 2 }));
    vi.advanceTimersByTime(200);
    expect(rec.getFeedback()).not.toBeNull();
    toolActive = true;
    vi.advanceTimersByTime(300);
    expect(rec.getFeedback()).toBeNull();
    expect(fired).toEqual([]);
    rec.handlePointer(ptr('touch', 'up', 100, 100, 1100, { pointerId: 2, buttons: 0 }));

    // Mouse is ignored completely.
    toolActive = false;
    rec.handlePointer(ptr('mouse', 'down', 100, 100, 1200, { pointerId: 3 }));
    vi.advanceTimersByTime(500);
    expect(rec.getFeedback()).toBeNull();
    expect(fired).toEqual([]);
  });

  it('suppresses touch/pen contextmenu and never suppresses mouse right-click', () => {
    const rec = createLongPressRecognizer();
    expect(rec.shouldSuppressContextMenu('mouse')).toBe(false);
    expect(rec.shouldSuppressContextMenu('touch')).toBe(true);
    expect(rec.shouldSuppressContextMenu('pen')).toBe(true);
    expect(rec.shouldSuppressContextMenu('')).toBe(false);

    rec.handlePointer(ptr('touch', 'down', 120, 120, 10));
    expect(rec.shouldSuppressContextMenu('')).toBe(true);
    vi.advanceTimersByTime(LONG_PRESS_HOLD_MS);
    expect(rec.shouldSuppressContextMenu('')).toBe(true);
    expect(rec.shouldSuppressContextMenu('mouse')).toBe(false);
    rec.handlePointer(ptr('touch', 'up', 120, 120, 500, { buttons: 0 }));
    expect(rec.shouldSuppressContextMenu('')).toBe(true);

    vi.advanceTimersByTime(1100);
    expect(rec.shouldSuppressContextMenu('')).toBe(false);
  });
});
