// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  resetFeatureFlags,
  setFeatureFlagOverride,
  type DisplayUnit,
  type ParametricObjectInstance,
} from '@3da/core';
import { ParamAddonPanel } from './index';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

function walkByTestId(root: Element, testId: string): Element | null {
  if (root.getAttribute('data-testid') === testId) return root;
  for (const child of Array.from(root.children)) {
    const hit = walkByTestId(child, testId);
    if (hit) return hit;
  }
  return null;
}

function queryByTestId(root: HTMLElement, testId: string): HTMLElement {
  const el = walkByTestId(root, testId);
  if (!el) throw new Error(`Missing data-testid="${testId}"`);
  return el as HTMLElement;
}

function queryInput(root: HTMLElement, testId: string): HTMLInputElement {
  return queryByTestId(root, testId) as HTMLInputElement;
}

function setInputValue(input: HTMLInputElement, value: string): void {
  const proto = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value');
  proto?.set?.call(input, value);
  input.dispatchEvent(new Event('input', { bubbles: true }));
  input.dispatchEvent(new Event('change', { bubbles: true }));
}

describe('Parametric L-Bracket Separate Leg A & Leg B UI', () => {
  let container: HTMLDivElement | null = null;
  let root: Root | null = null;

  afterEach(() => {
    resetFeatureFlags();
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

  function renderLBracketPanel(opts?: {
    displayUnit?: DisplayUnit;
    instances?: readonly ParametricObjectInstance[];
    initialDefinitionId?: string | null;
  }) {
    const onPreviewPlanChange = vi.fn();
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
    const projectWorldToScreen = (pt: { x: number; y: number; z: number }) => ({
      x: 500 + pt.x * 2,
      y: 350 - pt.y * 1.5 - pt.z,
      visible: true,
    });
    const renderUnit = (unit: DisplayUnit) => {
      act(() => {
        root?.render(
          <ParamAddonPanel
            componentId="comp-1"
            instances={opts?.instances ?? []}
            initialDefinitionId={
              opts && 'initialDefinitionId' in opts ? opts.initialDefinitionId : 'l-bracket'
            }
            displayUnit={unit}
            viewport={{ width: 1280, height: 720 }}
            projectWorldToScreen={projectWorldToScreen}
            onApplyPlan={vi.fn()}
            onPreviewPlanChange={onPreviewPlanChange}
            onRemoveInstance={vi.fn()}
            onClose={vi.fn()}
          />,
        );
      });
    };
    renderUnit(opts?.displayUnit ?? 'mm');
    return { onPreviewPlanChange, renderUnit };
  }

  it('renders Leg A and Leg B sections, updates ghost labels/rings, supports Match Leg A and mm/in sync', () => {
    vi.useFakeTimers();
    try {
      const { onPreviewPlanChange, renderUnit } = renderLBracketPanel({ displayUnit: 'mm' });
      const rootEl = container;
      if (!rootEl) throw new Error('missing container');

      expect(rootEl.textContent).toContain('Shared Bracket Dimensions');
      expect(rootEl.textContent).toContain('Leg A (X Axis)');
      expect(rootEl.textContent).toContain('Leg B (Y Axis)');
      expect(queryByTestId(rootEl, 'lbracket-ghost-badge-a').textContent).toContain(
        'Leg A · 101.6 mm · 2× Ø9.53 mm',
      );
      expect(queryByTestId(rootEl, 'lbracket-ghost-badge-b').textContent).toContain(
        'Leg B · 101.6 mm · 2× Ø9.53 mm',
      );

      // Change Leg A independently
      act(() => {
        setInputValue(queryInput(rootEl, 'param-addon-field-legA'), '120');
        setInputValue(queryInput(rootEl, 'param-addon-field-legAHoles'), '3');
        setInputValue(queryInput(rootEl, 'param-addon-field-legAHoleDia'), '8');
        setInputValue(queryInput(rootEl, 'param-addon-field-legAHoleEdgeOffset'), '20');
        setInputValue(queryInput(rootEl, 'param-addon-field-legAHoleSpacing'), '32');
      });

      // Change Leg B independently to 0 holes -> hole fields disable
      act(() => {
        setInputValue(queryInput(rootEl, 'param-addon-field-legB'), '70');
        setInputValue(queryInput(rootEl, 'param-addon-field-legBHoles'), '0');
      });

      expect(queryInput(rootEl, 'param-addon-field-legBHoleDia').disabled).toBe(true);
      expect(queryByTestId(rootEl, 'lbracket-ghost-badge-a').textContent).toContain(
        'Leg A · 120 mm · 3× Ø8 mm',
      );
      expect(queryByTestId(rootEl, 'lbracket-ghost-badge-b').textContent).toContain(
        'Leg B · 70 mm · 0 holes',
      );
      expect(walkByTestId(rootEl, 'lbracket-ghost-hole-a-2')).not.toBeNull();
      expect(walkByTestId(rootEl, 'lbracket-ghost-hole-b-0')).toBeNull();

      // Open ? help on Leg A hole spacing and toggle mm -> in
      act(() => {
        queryByTestId(rootEl, 'param-help-legAHoleSpacing').click();
      });
      expect(queryByTestId(rootEl, 'opt-help-popover').textContent).toContain('Leg A');

      renderUnit('in');
      expect(queryByTestId(rootEl, 'lbracket-ghost-badge-a').textContent).toContain('4.72 in');
      expect(queryByTestId(rootEl, 'opt-help-popover').textContent).toContain('(in)');

      // Match Leg A copies Leg A values to Leg B and updates ghost preview
      renderUnit('mm');
      act(() => {
        queryByTestId(rootEl, 'param-addon-match-leg-a').click();
        vi.advanceTimersByTime(120);
      });
      expect(queryInput(rootEl, 'param-addon-field-legB').value).toBe('120');
      expect(queryInput(rootEl, 'param-addon-field-legBHoles').value).toBe('3');
      expect(queryInput(rootEl, 'param-addon-field-legBHoleDia').value).toBe('8');
      expect(queryByTestId(rootEl, 'lbracket-ghost-badge-b').textContent).toContain(
        'Leg B · 120 mm · 3× Ø8 mm',
      );
      expect(walkByTestId(rootEl, 'lbracket-ghost-hole-b-2')).not.toBeNull();
      expect(onPreviewPlanChange).toHaveBeenCalled();
    } finally {
      vi.useRealTimers();
    }
  });

  it('migrates legacy saved L-bracket instance values into Leg A and Leg B on edit', () => {
    const legacyInstance: ParametricObjectInstance = {
      id: 'inst-legacy-lb',
      definitionId: 'l-bracket',
      name: 'Legacy Bracket',
      values: {
        legA: 95,
        legB: 85,
        width: 40,
        thickness: 5,
        legAHoles: 2,
        legBHoles: 2,
        holeDia: 7,
        holeEdgeOffset: 18,
        holeSpacing: 26,
      },
      componentId: 'comp-1',
      ownedPlaneIds: [],
      ownedSketchIds: [],
      ownedFeatureIds: [],
      updatedAt: 1000,
    };

    renderLBracketPanel({
      displayUnit: 'mm',
      instances: [legacyInstance],
      initialDefinitionId: null,
    });
    const rootEl = container;
    if (!rootEl) throw new Error('missing container');

    act(() => {
      queryByTestId(rootEl, 'param-addon-tab-project').click();
    });
    act(() => {
      queryByTestId(rootEl, 'param-addon-instance-edit-inst-legacy-lb').click();
    });

    expect(queryInput(rootEl, 'param-addon-field-legAHoleDia').value).toBe('7');
    expect(queryInput(rootEl, 'param-addon-field-legBHoleDia').value).toBe('7');
    expect(queryInput(rootEl, 'param-addon-field-legAHoleEdgeOffset').value).toBe('18');
    expect(queryInput(rootEl, 'param-addon-field-legBHoleSpacing').value).toBe('26');
  });

  it('greys out Tapped / Threaded with an inline note when paramThreadsPlus is OFF, enables it when ON, and supports >2 holes + Auto-fit', () => {
    setFeatureFlagOverride('paramThreadsPlus', false);
    renderLBracketPanel({ displayUnit: 'mm' });
    const rootEl = container;
    if (!rootEl) throw new Error('missing container');

    const typeSel = queryByTestId(rootEl, 'param-addon-field-legAHoleType') as HTMLSelectElement;
    const tappedOpt = Array.from(typeSel.options).find((o) => o.value === 'threaded');
    expect(tappedOpt?.disabled).toBe(true);
    expect(queryByTestId(rootEl, 'param-addon-flag-note-legAHoleType').textContent).toContain(
      'paramThreadsPlus',
    );

    // Remove cap: enter 6 holes on Leg A -> overflow error -> click Auto-fit -> becomes valid
    act(() => {
      setInputValue(queryInput(rootEl, 'param-addon-field-legAHoles'), '6');
    });
    expect(queryByTestId(rootEl, 'param-addon-validation-error').textContent).toContain(
      'max 4 fit',
    );
    act(() => {
      queryByTestId(rootEl, 'param-addon-autofit-leg-a').click();
    });
    expect(walkByTestId(rootEl, 'param-addon-validation-error')).toBeNull();
    expect(queryByTestId(rootEl, 'lbracket-ghost-badge-a').textContent).toContain('6× Ø9.53 mm');

    // Enable paramThreadsPlus -> Tapped becomes selectable & exposes thread controls
    setFeatureFlagOverride('paramThreadsPlus', true);
    renderLBracketPanel({ displayUnit: 'mm' });
    const nextRoot = container;
    if (!nextRoot) throw new Error('missing container');
    const enabledSel = queryByTestId(
      nextRoot,
      'param-addon-field-legAHoleType',
    ) as HTMLSelectElement;
    const enabledOpt = Array.from(enabledSel.options).find((o) => o.value === 'threaded');
    expect(enabledOpt?.disabled).toBe(false);
    expect(walkByTestId(nextRoot, 'param-addon-flag-note-legAHoleType')).toBeNull();
    act(() => {
      enabledSel.value = 'threaded';
      enabledSel.dispatchEvent(new Event('change', { bubbles: true }));
    });
    expect(walkByTestId(nextRoot, 'param-addon-field-legAHoleThreadStandard')).not.toBeNull();
  });

  it('allows backspacing/clearing any parametric number field while typing and validates/clamps on blur or Enter', () => {
    renderLBracketPanel({ displayUnit: 'mm' });
    const rootEl = container;
    if (!rootEl) throw new Error('missing container');

    const legAHoles = queryInput(rootEl, 'param-addon-field-legAHoles');
    const legBHoles = queryInput(rootEl, 'param-addon-field-legBHoles');
    const legALength = queryInput(rootEl, 'param-addon-field-legA');
    expect(legAHoles.value).toBe('2');

    // Focus and clear "2" to "" — must stay empty instead of snapping back, keeping last valid ghost (2x)
    act(() => {
      legAHoles.focus();
      setInputValue(legAHoles, '');
    });
    expect(legAHoles.value).toBe('');
    expect(queryByTestId(rootEl, 'lbracket-ghost-badge-a').textContent).toContain('2×');

    // Blurring while still empty restores the last valid value ("2")
    act(() => {
      legAHoles.blur();
    });
    expect(legAHoles.value).toBe('2');

    // Clear and type "1", then commit with Enter -> updates model/ghost and enables/disables spacing cleanly
    act(() => {
      legAHoles.focus();
      setInputValue(legAHoles, '');
      setInputValue(legAHoles, '1');
      legAHoles.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }),
      );
    });
    expect(legAHoles.value).toBe('1');
    expect(queryByTestId(rootEl, 'lbracket-ghost-badge-a').textContent).toContain('1×');

    // Clear Leg B "2" -> type "0" -> blur -> 0 holes allowed cleanly
    act(() => {
      legBHoles.focus();
      setInputValue(legBHoles, '');
    });
    expect(legBHoles.value).toBe('');
    act(() => {
      setInputValue(legBHoles, '0');
      legBHoles.blur();
    });
    expect(legBHoles.value).toBe('0');
    expect(queryByTestId(rootEl, 'lbracket-ghost-badge-b').textContent).toContain('0 holes');

    // Negative hole count clamps to min (0) on Enter
    act(() => {
      legAHoles.focus();
      setInputValue(legAHoles, '-4');
      legAHoles.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }),
      );
    });
    expect(legAHoles.value).toBe('0');

    // Length fields allow clearing while typing and clamp below-min (5 -> 20) on blur
    act(() => {
      legALength.focus();
      setInputValue(legALength, '');
    });
    expect(legALength.value).toBe('');
    expect(queryByTestId(rootEl, 'lbracket-ghost-badge-a').textContent).toContain('101.6 mm');
    act(() => {
      setInputValue(legALength, '5');
      legALength.blur();
    });
    expect(legALength.value).toBe('20');
  });
});
