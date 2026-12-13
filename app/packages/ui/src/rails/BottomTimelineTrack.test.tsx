// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import type { Feature } from '@3da/core';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { BottomTimelineEntry } from './bottomTimelineModel';
import { BottomTimelineTrack } from './BottomTimelineTrack';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const feature = {
  id: 'ex-1',
  kind: 'extrude',
  name: 'Extrude 1',
  suppressed: false,
} as unknown as Feature;

const entry: BottomTimelineEntry = {
  kind: 'feature',
  id: 'ex-1',
  feature,
  label: 'Ex1',
  shortLabel: 'Ex1',
  tooltip: 'Extrude 1',
  rolled: false,
  selected: true,
  editing: false,
  suppressed: false,
  failed: false,
  warning: false,
};

function findByTestId(root: Element, testId: string): HTMLElement | null {
  for (const child of Array.from(root.children)) {
    if (child.getAttribute('data-testid') === testId) return child as HTMLElement;
    const nested = findByTestId(child, testId);
    if (nested) return nested;
  }
  return null;
}

function byTestId(root: Element, testId: string): HTMLElement {
  const hit = findByTestId(root, testId);
  if (!hit) throw new Error(`Missing testId=${testId}`);
  return hit;
}

describe('BottomTimelineTrack feature popup & delete triggers', () => {
  let container: HTMLDivElement | null = null;
  let root: Root | null = null;

  afterEach(() => {
    vi.useRealTimers();
    act(() => {
      root?.unmount();
    });
    container?.remove();
    container = null;
    root = null;
  });

  it('opens feature menu on right-click, ... button, and 450 ms touch/pen long-press, and deletes on Delete/Backspace', () => {
    vi.useFakeTimers();
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
    const onSelectFeature = vi.fn();
    const onOpenFeatureMenu = vi.fn();
    const onDeleteFeature = vi.fn();
    const slotRefs = { current: new Map<number, HTMLElement>() };

    act(() => {
      root?.render(
        <BottomTimelineTrack
          entries={[entry]}
          barIndex={1}
          slotRefs={slotRefs}
          onToggleGroup={vi.fn()}
          timeline={{
            features: [feature],
            parametricObjects: [],
            rollback: { mode: 'end' },
            selectedFeatureId: 'ex-1',
            bodyCount: 1,
            contextActions: [],
            onSelectFeature,
            onEditFeature: vi.fn(),
            onSetRollback: vi.fn(),
            onOpenFeatureMenu,
            onDeleteFeature,
          }}
        />,
      );
    });

    const chip = byTestId(container, 'bottom-timeline-chip-ex-1');
    const more = byTestId(container, 'bottom-timeline-more-ex-1') as HTMLButtonElement;
    expect(chip).toBeTruthy();
    expect(more).toBeTruthy();

    act(() => {
      chip.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true }));
    });
    expect(onSelectFeature).toHaveBeenCalledWith('ex-1');
    const firstCall = onOpenFeatureMenu.mock.calls[0];
    expect(firstCall?.[0]).toBe('ex-1');
    expect(typeof (firstCall?.[1] as { left?: number } | undefined)?.left).toBe('number');
    expect(firstCall?.[2]).toBe('above');
    expect(firstCall?.[3]).toBe(false);

    act(() => {
      more.click();
    });
    expect(onOpenFeatureMenu).toHaveBeenCalledTimes(2);

    // 450 ms touch long-press
    act(() => {
      chip.dispatchEvent(
        new PointerEvent('pointerdown', {
          bubbles: true,
          pointerId: 11,
          pointerType: 'touch',
          clientX: 40,
          clientY: 700,
        }),
      );
    });
    act(() => {
      vi.advanceTimersByTime(460);
    });
    expect(onOpenFeatureMenu).toHaveBeenLastCalledWith('ex-1', expect.any(Object), 'above', true);

    // 450 ms stylus (pen) long-press
    act(() => {
      chip.dispatchEvent(
        new PointerEvent('pointerdown', {
          bubbles: true,
          pointerId: 12,
          pointerType: 'pen',
          clientX: 40,
          clientY: 700,
        }),
      );
    });
    act(() => {
      vi.advanceTimersByTime(460);
    });
    expect(onOpenFeatureMenu).toHaveBeenCalledTimes(4);

    // Delete & Backspace
    act(() => {
      chip.dispatchEvent(new KeyboardEvent('keydown', { key: 'Delete', bubbles: true }));
      chip.dispatchEvent(new KeyboardEvent('keydown', { key: 'Backspace', bubbles: true }));
    });
    expect(onDeleteFeature).toHaveBeenCalledTimes(2);
    expect(onDeleteFeature).toHaveBeenCalledWith('ex-1');
  });
});
