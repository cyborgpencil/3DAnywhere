import { describe, expect, it, vi } from 'vitest';
import { ADAPTIVE_RESTORE_DELAY_MS, createAdaptiveQualityController } from './adaptiveQuality';
import {
  INTERACTIVE_WORLD_PIXEL_RATIO,
  MAX_WORLD_PIXEL_RATIO,
  resolveWorldPixelRatio,
} from './worldLook';

describe('resolveWorldPixelRatio', () => {
  it('caps resting DPR at 2 and lowers interactive DPR to 1.25 when above 1.25', () => {
    expect(MAX_WORLD_PIXEL_RATIO).toBe(2);
    expect(INTERACTIVE_WORLD_PIXEL_RATIO).toBe(1.25);

    expect(resolveWorldPixelRatio(1, false)).toBe(1);
    expect(resolveWorldPixelRatio(1, true)).toBe(1);
    expect(resolveWorldPixelRatio(1.25, false)).toBe(1.25);
    expect(resolveWorldPixelRatio(1.25, true)).toBe(1.25);
    expect(resolveWorldPixelRatio(1.5, false)).toBe(1.5);
    expect(resolveWorldPixelRatio(1.5, true)).toBe(1.25);
    expect(resolveWorldPixelRatio(2, false)).toBe(2);
    expect(resolveWorldPixelRatio(2, true)).toBe(1.25);
    expect(resolveWorldPixelRatio(3, false)).toBe(2);
    expect(resolveWorldPixelRatio(3, true)).toBe(1.25);
    expect(resolveWorldPixelRatio(0, true)).toBe(1);
    expect(resolveWorldPixelRatio(Number.NaN, false)).toBe(1);
  });
});

describe('createAdaptiveQualityController', () => {
  it('lowers on interaction start, restores after settle delay, and cancels settle on rapid re-drag', () => {
    vi.useFakeTimers();
    try {
      const changes: boolean[] = [];
      const controller = createAdaptiveQualityController({
        isEnabled: () => true,
        onInteractiveChange: (interactive) => changes.push(interactive),
      });

      controller.setPointerActive(true);
      controller.setPointerActive(true);
      expect(controller.isInteractive()).toBe(true);
      expect(changes).toEqual([true]);

      controller.setPointerActive(false);
      vi.advanceTimersByTime(ADAPTIVE_RESTORE_DELAY_MS - 10);
      expect(controller.isInteractive()).toBe(true);

      // Re-start drag before settle fires: must stay interactive without flapping
      controller.setPointerActive(true);
      vi.advanceTimersByTime(ADAPTIVE_RESTORE_DELAY_MS);
      expect(controller.isInteractive()).toBe(true);
      expect(changes).toEqual([true]);

      controller.setPointerActive(false);
      vi.advanceTimersByTime(ADAPTIVE_RESTORE_DELAY_MS);
      expect(controller.isInteractive()).toBe(false);
      expect(changes).toEqual([true, false]);
    } finally {
      vi.useRealTimers();
    }
  });

  it('supports pulse bursts, holds through active gizmo drags, and restores immediately for capture', () => {
    vi.useFakeTimers();
    try {
      const changes: boolean[] = [];
      const controller = createAdaptiveQualityController({
        isEnabled: () => true,
        onInteractiveChange: (interactive) => changes.push(interactive),
      });

      controller.pulse();
      expect(controller.isInteractive()).toBe(true);
      vi.advanceTimersByTime(ADAPTIVE_RESTORE_DELAY_MS);
      expect(controller.isInteractive()).toBe(false);

      controller.setGizmoActive(true);
      controller.setPointerActive(false);
      vi.advanceTimersByTime(ADAPTIVE_RESTORE_DELAY_MS * 2);
      expect(controller.isInteractive()).toBe(true);

      controller.setGizmoActive(false);
      controller.restoreImmediate();
      expect(controller.isInteractive()).toBe(false);
      expect(changes).toEqual([true, false, true, false]);
    } finally {
      vi.useRealTimers();
    }
  });

  it('stays inactive when adaptiveDpr flag is disabled', () => {
    const changes: boolean[] = [];
    const controller = createAdaptiveQualityController({
      isEnabled: () => false,
      onInteractiveChange: (interactive) => changes.push(interactive),
    });

    controller.setPointerActive(true);
    controller.setGizmoActive(true);
    controller.pulse();
    expect(controller.isInteractive()).toBe(false);
    expect(changes).toEqual([]);
    controller.dispose();
  });
});
