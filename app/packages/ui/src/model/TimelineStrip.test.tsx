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

  function render(statusMessage?: string): HTMLDivElement {
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
    const statuses = statusMessage
      ? { f1: { status: 'failed' as const, message: statusMessage } }
      : undefined;
    act(() => {
      root?.render(
        <TimelineStrip
          features={[feature]}
          rollback={{ mode: 'end' }}
          selectedFeatureId={null}
          featureStatuses={statuses}
          onSelect={vi.fn()}
          onEdit={vi.fn()}
          onSuppress={vi.fn()}
          onRollbackAfter={vi.fn()}
          onMove={vi.fn()}
        />,
      );
    });
    return container;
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
});
