// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { BottomTabs } from './BottomTabs';
import type { BottomTimelineData } from './bottomTimelineModel';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root | null = null;
let host: HTMLDivElement | null = null;

function mount(node: React.ReactElement): HTMLDivElement {
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
  act(() => {
    root?.render(node);
  });
  return host;
}

afterEach(() => {
  act(() => {
    root?.unmount();
  });
  host?.remove();
  root = null;
  host = null;
});

function queryByTestId(el: Element, testId: string): HTMLElement | null {
  for (const child of Array.from(el.children)) {
    if (child.getAttribute('data-testid') === testId) return child as HTMLElement;
    const nested = queryByTestId(child, testId);
    if (nested) return nested;
  }
  return null;
}

describe('BottomTabs Option A hybrid timeline', () => {
  it('collapses parametric groups, expands on click, steps rollback, and renders sticky Files', () => {
    const onSetRollback = vi.fn();
    const onSelectFeature = vi.fn();
    const onEditFeature = vi.fn();
    const onCtx = vi.fn();
    const onAddSketch = vi.fn();
    const onToggleFilesMenu = vi.fn();
    const onToggleSettingsMenu = vi.fn();
    const boxIds = Array.from({ length: 34 }, (_, i) => `box-${String(i + 1)}`);
    const timeline: BottomTimelineData = {
      features: [
        {
          id: 'ex-1',
          kind: 'extrude',
          name: 'Extrude 1',
          suppressed: false,
          sketchId: 'sk-1',
          profileId: null,
          operation: 'new-body',
          direction: 'positive',
          distanceMm: 10,
        },
        ...boxIds.map((id, idx) => ({
          id,
          kind: 'extrude' as const,
          name: `Box Op ${String(idx + 1)}`,
          suppressed: false,
          sketchId: `sk-${id}`,
          profileId: null,
          operation: 'new-body' as const,
          direction: 'positive' as const,
          distanceMm: 10,
        })),
      ],
      parametricObjects: [
        {
          id: 'inst-box',
          definitionId: 'rugged-box',
          name: 'Rugged Storage Box',
          values: {},
          componentId: 'comp-1',
          ownedPlaneIds: [],
          ownedSketchIds: [],
          ownedFeatureIds: boxIds,
          updatedAt: 1,
        },
      ],
      rollback: { mode: 'end' },
      selectedFeatureId: null,
      bodyCount: 17,
      contextActions: [
        { id: 'hole', label: '+ Hole on Face', shortLabel: '+ Hole', onAction: onCtx },
      ],
      onSelectFeature,
      onEditFeature,
      onSetRollback,
    };

    const el = mount(
      <BottomTabs
        tabs={[]}
        projectName="Rugged Box"
        newSketchOpen={false}
        filesMenuOpen={false}
        timeline={timeline}
        cursorReadout="X 104.2 Y 62.0 mm"
        onSelectTab={vi.fn()}
        onAddSketch={onAddSketch}
        onToggleFilesMenu={onToggleFilesMenu}
        settingsMenuOpen={false}
        onToggleSettingsMenu={onToggleSettingsMenu}
      />,
    );

    const groupBtn = queryByTestId(el, 'bottom-timeline-group-inst-box') as HTMLButtonElement;
    expect(groupBtn).not.toBeNull();
    expect(groupBtn.textContent).toContain('Rugged Storage Box (34 ops)');
    expect(queryByTestId(el, 'bottom-timeline-chip-box-1')).toBeNull();
    expect(queryByTestId(el, 'bottom-body-count')?.textContent).toBe('17 bodies');
    expect(queryByTestId(el, 'cursor-readout')?.textContent).toBe('X 104.2 Y 62.0 mm');
    expect(queryByTestId(el, 'bottom-files')?.textContent).toContain('Rugged Box');

    act(() => {
      groupBtn.click();
    });
    expect(queryByTestId(el, 'bottom-timeline-chip-box-1')).not.toBeNull();
    act(() => {
      groupBtn.click();
    });
    expect(queryByTestId(el, 'bottom-timeline-chip-box-1')).toBeNull();

    act(() => {
      (queryByTestId(el, 'timeline-step-back') as HTMLButtonElement).click();
    });
    expect(onSetRollback).toHaveBeenCalledWith({ mode: 'after', featureId: 'ex-1' });

    act(() => {
      (queryByTestId(el, 'timeline-step-start') as HTMLButtonElement).click();
    });
    expect(onSetRollback).toHaveBeenCalledWith({ mode: 'start' });

    const bar = queryByTestId(el, 'timeline-rollback-bar') as HTMLElement;
    act(() => {
      bar.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true }));
    });
    expect(onSetRollback).toHaveBeenCalledTimes(3);

    const rightRail = queryByTestId(el, 'bottom-timeline-right');
    expect(rightRail?.lastElementChild?.getAttribute('data-testid')).toBe('rail-settings');
    act(() => {
      (queryByTestId(el, 'bottom-ctx-action-0') as HTMLButtonElement).click();
      (queryByTestId(el, 'bottom-tab-add') as HTMLButtonElement).click();
      (queryByTestId(el, 'bottom-files') as HTMLButtonElement).click();
      (queryByTestId(el, 'rail-settings') as HTMLButtonElement).click();
    });
    expect(onCtx).toHaveBeenCalledTimes(1);
    expect(onAddSketch).toHaveBeenCalledTimes(1);
    expect(onToggleFilesMenu).toHaveBeenCalledTimes(1);
    expect(onToggleSettingsMenu).toHaveBeenCalledTimes(1);
  });
});
