// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import type { Feature } from '@3da/core';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { FeatureRepickBanner } from './FeatureRepickBanner';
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

  it('shows Re-pick action for any broken/warning feature kind and renders FeatureRepickBanner', () => {
    const brokenFillet = {
      id: 'fil-1',
      kind: 'fillet',
      name: 'Fillet 1',
      suppressed: false,
    } as unknown as Feature;
    const brokenDirect = {
      id: 'direct-edit-feat-1',
      kind: 'direct-edit',
      name: 'Push/Pull 1',
      suppressed: false,
    } as unknown as Feature;
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
    const onEdit = vi.fn();
    const onPre = vi.fn();
    act(() => {
      root?.render(
        <div>
          <TimelineStrip
            features={[brokenFillet, brokenDirect]}
            rollback={{ mode: 'end' }}
            selectedFeatureId={null}
            featureStatuses={{
              'fil-1': { status: 'warning', message: 'Edge missing' },
              'direct-edit-feat-1': { status: 'failed', message: 'Face gone' },
            }}
            onSelect={vi.fn()}
            onEdit={onEdit}
            onSuppress={vi.fn()}
            onRollbackAfter={vi.fn()}
            onMove={vi.fn()}
          />
          <FeatureRepickBanner
            featureName="Fillet 1"
            message="Edge missing"
            mode="full"
            onSwitchToPreFeature={onPre}
          />
        </div>,
      );
    });
    const filRepick = byTestId(container, 'timeline-repick-fil-1');
    const deRepick = byTestId(container, 'timeline-repick-direct-edit-feat-1');
    expect(filRepick?.textContent).toBe('Re-pick');
    expect(deRepick?.textContent).toBe('Re-pick face');
    const mountedEl = container;
    act(() => {
      filRepick?.click();
      byTestId(mountedEl, 'feature-repick-pre-btn')?.click();
    });
    expect(onEdit).toHaveBeenCalledWith('fil-1');
    expect(onPre).toHaveBeenCalledTimes(1);
    expect(byTestId(container, 'feature-repick-banner')?.textContent).toContain('Fillet 1');
  });

  it('opens feature menu via right-click, ... button, and 450 ms touch/pen hold, and triggers Delete/Backspace', () => {
    vi.useFakeTimers();
    try {
      container = document.createElement('div');
      document.body.appendChild(container);
      root = createRoot(container);
      const onSelect = vi.fn();
      const onOpenFeatureMenu = vi.fn();
      const onDelete = vi.fn();
      act(() => {
        root?.render(
          <TimelineStrip
            features={[feature]}
            rollback={{ mode: 'end' }}
            selectedFeatureId="f1"
            onSelect={onSelect}
            onEdit={vi.fn()}
            onSuppress={vi.fn()}
            onRollbackAfter={vi.fn()}
            onMove={vi.fn()}
            onOpenFeatureMenu={onOpenFeatureMenu}
            onDelete={onDelete}
          />,
        );
      });
      const row = byTestId(container, 'timeline-item-f1') as HTMLElement;
      const more = byTestId(container, 'timeline-more-f1') as HTMLButtonElement;
      expect(more).toBeTruthy();

      act(() => {
        row.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true }));
      });
      expect(onSelect).toHaveBeenCalledWith('f1');
      const firstCall = onOpenFeatureMenu.mock.calls[0];
      expect(firstCall?.[0]).toBe('f1');
      expect(typeof (firstCall?.[1] as { left?: number } | undefined)?.left).toBe('number');
      expect(firstCall?.[2]).toBe('right');
      expect(firstCall?.[3]).toBe(false);

      act(() => {
        more.click();
      });
      expect(onOpenFeatureMenu).toHaveBeenCalledTimes(2);

      act(() => {
        row.dispatchEvent(
          new PointerEvent('pointerdown', {
            bubbles: true,
            pointerId: 5,
            pointerType: 'touch',
            clientX: 20,
            clientY: 20,
          }),
        );
      });
      act(() => {
        vi.advanceTimersByTime(460);
      });
      expect(onOpenFeatureMenu).toHaveBeenLastCalledWith('f1', expect.any(Object), 'right', true);

      act(() => {
        row.dispatchEvent(new KeyboardEvent('keydown', { key: 'Delete', bubbles: true }));
        row.dispatchEvent(new KeyboardEvent('keydown', { key: 'Backspace', bubbles: true }));
      });
      expect(onDelete).toHaveBeenCalledTimes(2);
      expect(onDelete).toHaveBeenCalledWith('f1');
    } finally {
      vi.useRealTimers();
    }
  });

  it('renders dependency count pill, DAG relation attributes, broken-ref badge, and disabled reorder guard', () => {
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
    const exFeature: Feature = {
      id: 'ex-1',
      name: 'Extrude 1',
      kind: 'extrude',
      suppressed: false,
      sketchId: 'sk-1',
      profileId: null,
      distanceMm: 20,
      direction: 'positive',
    };
    const holeFeature: Feature = {
      id: 'hol-1',
      name: 'Hole 1',
      kind: 'hole',
      suppressed: false,
      face: { kind: 'face', featureId: 'ex-1', role: 'cap:end' },
      pointsMm: [{ x: 0, y: 0 }],
      holeType: 'simple',
      diameterMm: 6,
      depth: 8,
    };

    act(() => {
      root?.render(
        <TimelineStrip
          features={[exFeature, holeFeature]}
          rollback={{ mode: 'end' }}
          selectedFeatureId="ex-1"
          featureStatuses={{
            'ex-1': {
              status: 'ok',
              downstreamCount: 1,
              downstreamIds: ['hol-1'],
              canMoveUp: false,
              canMoveDown: false,
              moveDownBlockedReason: 'Cannot move past Hole 1',
            },
            'hol-1': {
              status: 'failed',
              message: 'Face plane missing',
              brokenRefKind: 'face',
              upstreamIds: ['ex-1'],
              canMoveUp: false,
              canMoveDown: false,
              moveUpBlockedReason: 'Cannot move before Extrude 1',
            },
          }}
          onSelect={vi.fn()}
          onEdit={vi.fn()}
          onSuppress={vi.fn()}
          onRollbackAfter={vi.fn()}
          onMove={vi.fn()}
        />,
      );
    });

    expect(byTestId(container, 'timeline-deps-ex-1')?.textContent).toBe('1 dep');
    expect(byTestId(container, 'timeline-broken-ref-hol-1')?.textContent).toBe('Broken face');
    expect(byTestId(container, 'timeline-repick-hol-1')?.textContent).toBe('Re-pick');
    expect(byTestId(container, 'timeline-item-hol-1')?.getAttribute('data-dag-relation')).toBe(
      'downstream',
    );
    const upBtn = byTestId(container, 'timeline-up-hol-1') as HTMLButtonElement | null;
    expect(upBtn?.disabled).toBe(true);
    expect(upBtn?.getAttribute('data-tooltip')).toBe('Cannot move before Extrude 1');
  });
});
