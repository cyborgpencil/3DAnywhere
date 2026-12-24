// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ParamAddonPanel, type ParamAddonPanelProps } from './index';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

function walkByTestId(root: Element, testId: string): Element | null {
  if (root.getAttribute('data-testid') === testId) return root;
  for (const child of Array.from(root.children)) {
    const hit = walkByTestId(child, testId);
    if (hit) return hit;
  }
  return null;
}

function collectTestIdsWithPrefix(root: Element, prefix: string): string[] {
  const out: string[] = [];
  const tid = root.getAttribute('data-testid');
  if (tid && tid.startsWith(prefix)) out.push(tid);
  for (const child of Array.from(root.children)) {
    out.push(...collectTestIdsWithPrefix(child, prefix));
  }
  return out;
}

function queryByTestId(root: HTMLElement, testId: string): HTMLElement {
  const el = walkByTestId(root, testId);
  if (!el) {
    throw new Error(`Missing data-testid="${testId}"`);
  }
  return el as HTMLElement;
}

describe('ParamAddonPanel interactive ghost & help', () => {
  let container: HTMLDivElement | null = null;
  let root: Root | null = null;

  afterEach(() => {
    localStorage.clear();
    if (root) {
      act(() => {
        root?.unmount();
      });
    }
    container?.remove();
    root = null;
    container = null;
  });

  function renderPanel(overrides: Partial<ParamAddonPanelProps> = {}) {
    const onApplyPlan = vi.fn();
    const onRemoveInstance = vi.fn();
    const onClose = vi.fn();
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
    const renderAgain = (nextOverrides: Partial<ParamAddonPanelProps> = {}) => {
      const merged = { ...overrides, ...nextOverrides };
      act(() => {
        root?.render(
          <ParamAddonPanel
            componentId="comp-1"
            instances={merged.instances ?? []}
            initialDefinitionId={merged.initialDefinitionId}
            displayUnit={merged.displayUnit}
            onChangeDisplayUnit={merged.onChangeDisplayUnit}
            animatingInstanceId={merged.animatingInstanceId}
            onAnimateInstance={merged.onAnimateInstance}
            onAnimatePlan={merged.onAnimatePlan}
            onApplyPlan={merged.onApplyPlan ?? onApplyPlan}
            onPreviewPlanChange={merged.onPreviewPlanChange}
            ghostMeta={merged.ghostMeta}
            onRemoveInstance={merged.onRemoveInstance ?? onRemoveInstance}
            onExportJson={merged.onExportJson}
            onExportCsv={merged.onExportCsv}
            onClose={merged.onClose ?? onClose}
          />,
        );
      });
    };
    renderAgain();
    return { onApplyPlan, onRemoveInstance, onClose, renderAgain };
  }

  it('emits debounced ghost preview plans on open/edit, clears on Project tab, and renders unit-synced help popovers', () => {
    vi.useFakeTimers();
    try {
      const onPreviewPlanChange = vi.fn();
      const { renderAgain } = renderPanel({
        displayUnit: 'mm',
        onPreviewPlanChange,
      });
      const rootEl = container;
      if (!rootEl) throw new Error('missing container');

      const cardHelpBtn = walkByTestId(rootEl, 'param-card-help-bolt') as HTMLElement | null;
      expect(cardHelpBtn).toBeTruthy();
      act(() => {
        cardHelpBtn?.click();
      });
      expect(queryByTestId(rootEl, 'opt-help-popover').textContent).toContain('Bolt');

      act(() => {
        queryByTestId(rootEl, 'param-addon-def-bolt').click();
      });
      act(() => {
        queryByTestId(rootEl, 'param-addon-configure').click();
      });

      act(() => {
        vi.advanceTimersByTime(120);
      });
      expect(onPreviewPlanChange).toHaveBeenCalled();
      const firstNonNull = onPreviewPlanChange.mock.calls.find((c) => c[0] !== null);
      expect(firstNonNull?.[0]).toBeTruthy();

      const badge = queryByTestId(rootEl, 'param-addon-ghost-badge');
      expect(badge.textContent).toContain('Live ghost');

      const fieldHelpButtons = collectTestIdsWithPrefix(rootEl, 'param-help-');
      const firstHelpKey = fieldHelpButtons[0];
      expect(firstHelpKey).toBeDefined();
      if (!firstHelpKey) return;
      act(() => {
        queryByTestId(rootEl, firstHelpKey).click();
      });
      const popover = queryByTestId(rootEl, 'opt-help-popover');
      expect(popover.textContent.length).toBeGreaterThan(10);

      renderAgain({ displayUnit: 'in', onPreviewPlanChange });
      const popoverIn = queryByTestId(rootEl, 'opt-help-popover');
      expect(popoverIn.textContent.length).toBeGreaterThan(10);

      act(() => {
        queryByTestId(rootEl, 'opt-help-close').click();
      });
      expect(walkByTestId(rootEl, 'opt-help-popover')).toBeNull();

      act(() => {
        queryByTestId(rootEl, 'param-addon-back-library').click();
      });
      act(() => {
        queryByTestId(rootEl, 'param-addon-tab-project').click();
      });
      onPreviewPlanChange.mockClear();
      act(() => {
        vi.advanceTimersByTime(120);
      });
      expect(onPreviewPlanChange).toHaveBeenCalledWith(null);
    } finally {
      vi.useRealTimers();
    }
  });

  it('keeps last valid ghost visible during invalid intermediate edits and previews In Project instances', () => {
    vi.useFakeTimers();
    try {
      const onPreviewPlanChange = vi.fn();
      const firstInst = {
        id: 'p_inst_1',
        definitionId: 'nut',
        name: 'Hex Nut 1',
        values: { nutClearanceMm: 0.2, modelThreads: false },
        componentId: 'comp-1',
        ownedPlaneIds: [],
        ownedSketchIds: [],
        ownedFeatureIds: [],
        updatedAt: 1,
      };
      const secondInst = {
        id: 'p_inst_2',
        definitionId: 'l-bracket',
        name: 'L-Bracket 2',
        values: { legA: 140, legB: 100 },
        componentId: 'comp-1',
        ownedPlaneIds: [],
        ownedSketchIds: [],
        ownedFeatureIds: [],
        updatedAt: 2,
      };
      renderPanel({
        instances: [firstInst, secondInst],
        initialDefinitionId: 'parametric-enclosure',
        displayUnit: 'mm',
        ghostMeta: {
          revision: 1,
          fingerprint: 'a132:c848:deadbeef',
          addTriangles: 132,
          cutTriangles: 848,
        },
        onPreviewPlanChange,
      });
      const rootEl = container;
      if (!rootEl) throw new Error('missing container');

      act(() => {
        vi.advanceTimersByTime(120);
      });
      expect(onPreviewPlanChange).toHaveBeenCalled();
      onPreviewPlanChange.mockClear();

      // Enter an out-of-range invalid W (10 mm < min): ghost must NOT be cleared to null
      const wInput = queryByTestId(rootEl, 'param-addon-field-W') as HTMLInputElement;
      const descriptor = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value');
      act(() => {
        descriptor?.set?.call(wInput, '10');
        wInput.dispatchEvent(new Event('input', { bubbles: true }));
      });
      act(() => {
        vi.advanceTimersByTime(120);
      });
      expect(onPreviewPlanChange).not.toHaveBeenCalledWith(null);
      expect(queryByTestId(rootEl, 'param-addon-panel').getAttribute('data-ghost-stale')).toBe(
        'true',
      );
      expect(queryByTestId(rootEl, 'param-addon-ghost-badge').textContent).toContain('Live ghost');

      // Back to Library -> In Project previews existing instance instead of clearing to null
      act(() => {
        queryByTestId(rootEl, 'param-addon-back-library').click();
      });
      act(() => {
        queryByTestId(rootEl, 'param-addon-tab-project').click();
      });
      onPreviewPlanChange.mockClear();
      act(() => {
        vi.advanceTimersByTime(120);
      });
      const lastCall = onPreviewPlanChange.mock.calls.at(-1)?.[0] as
        { readonly definitionId?: string } | null | undefined;
      expect(lastCall?.definitionId).toBe('nut');
    } finally {
      vi.useRealTimers();
    }
  });
});
