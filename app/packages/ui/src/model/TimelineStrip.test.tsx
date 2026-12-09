// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import type { Feature } from '@3da/core';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { TimelineStrip } from './TimelineStrip';
import { nameTooltip } from './timelineName';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

function byTestId(root: Element, testId: string): HTMLElement | null {
  for (const child of Array.from(root.children)) {
    if (child.getAttribute('data-testid') === testId) return child as HTMLElement;
    const nested = byTestId(child, testId);
    if (nested) return nested;
  }
  return null;
}

const feature = {
  id: 'f1',
  kind: 'revolve',
  name: 'Revolve 1',
  suppressed: false,
} as unknown as Feature;

describe('TimelineStrip row name', () => {
  let container: HTMLDivElement | null = null;
  let root: Root | null = null;

  afterEach(() => {
    act(() => {
      root?.unmount();
    });
    container?.remove();
    container = null;
    root = null;
  });

  function renderFeatures(
    features: Feature[],
    statusMessage?: string,
    editingFeatureId?: string | null,
  ): {
    el: HTMLDivElement;
    onEdit: ReturnType<typeof vi.fn<(featureId: string) => void>>;
  } {
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
    const onEdit = vi.fn<(featureId: string) => void>();
    const statuses = statusMessage
      ? { f1: { status: 'failed' as const, message: statusMessage } }
      : undefined;
    act(() => {
      root?.render(
        <TimelineStrip
          features={features}
          rollback={{ mode: 'end' }}
          selectedFeatureId={null}
          editingFeatureId={editingFeatureId}
          featureStatuses={statuses}
          onSelect={vi.fn()}
          onEdit={onEdit}
          onSuppress={vi.fn()}
          onRollbackAfter={vi.fn()}
          onMove={vi.fn()}
        />,
      );
    });
    return { el: container, onEdit };
  }

  function render(statusMessage?: string): HTMLDivElement {
    return renderFeatures([feature], statusMessage).el;
  }

  it('puts the full name in a tooltip and keeps the buttons in their own group after the name', () => {
    const el = render();
    const row = byTestId(el, 'timeline-item-f1');
    const name = byTestId(el, 'timeline-name-f1');
    const actions = byTestId(el, 'timeline-actions-f1');
    expect(name?.getAttribute('data-tooltip')).toBe('Revolve 1');
    expect(name?.textContent).toContain('Revolve 1');
    expect(Array.from(actions?.children ?? []).filter((c) => c.tagName === 'BUTTON').length).toBe(
      5,
    );
    expect(row?.firstElementChild).toBe(name);
    expect(row?.lastElementChild).toBe(actions);
  });

  it('adds the failure message to the name tooltip', () => {
    expect(nameTooltip('Revolve 1', 'Profile crosses the axis')).toBe(
      'Revolve 1: Profile crosses the axis',
    );
    const el = render('Profile crosses the axis');
    const name = byTestId(el, 'timeline-name-f1');
    expect(name?.getAttribute('data-tooltip')).toBe('Revolve 1: Profile crosses the axis');
  });

  it('re-edits all rows (including Move and Split) on double-click and Edit button, shows Editing badge, and ignores button dblclick', () => {
    const features = [
      { id: 'ex-1', kind: 'extrude', name: 'Extrude 1', suppressed: false },
      { id: 'cut-1', kind: 'cut', name: 'Cut 1', suppressed: false },
      { id: 'mv-1', kind: 'move', name: 'Move 1', suppressed: false },
      { id: 'sp-1', kind: 'split', name: 'Split 1', suppressed: false },
    ] as unknown as Feature[];
    const { el, onEdit } = renderFeatures(features, undefined, 'mv-1');
    expect(byTestId(el, 'timeline-editing-mv-1')?.textContent).toBe('Editing');
    const dblClick = (elTarget: HTMLElement | null) => {
      act(() => {
        elTarget?.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
      });
    };
    dblClick(byTestId(el, 'timeline-item-ex-1'));
    expect(onEdit).toHaveBeenCalledWith('ex-1');
    dblClick(byTestId(el, 'timeline-name-cut-1'));
    expect(onEdit).toHaveBeenCalledWith('cut-1');
    dblClick(byTestId(el, 'timeline-item-mv-1'));
    expect(onEdit).toHaveBeenCalledWith('mv-1');
    dblClick(byTestId(el, 'timeline-suppress-ex-1'));
    expect(onEdit).toHaveBeenCalledTimes(3);

    act(() => {
      byTestId(el, 'timeline-edit-mv-1')?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });
    expect(onEdit).toHaveBeenCalledTimes(4);

    dblClick(byTestId(el, 'timeline-item-sp-1'));
    expect(onEdit).toHaveBeenCalledWith('sp-1');
    expect(onEdit).toHaveBeenCalledTimes(5);
  });
});
