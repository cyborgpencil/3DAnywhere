// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { resetFeatureFlags, setFeatureFlagOverride, type DisplayUnit } from '@3da/core';
import { HOOK_DEFINITION } from './hookDefinition';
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

function hasByTestId(root: HTMLElement, testId: string): boolean {
  return walkByTestId(root, testId) !== null;
}

describe('Parametric Hook Callouts & Plain-Language Tooltips UI', () => {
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

  function renderHookPanel(unit: DisplayUnit = 'mm') {
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
    const projectWorldToScreen = (pt: { x: number; y: number; z: number }) => ({
      x: 760 + pt.x * 2,
      y: 360 - pt.y * 2 - pt.z * 0.4,
      visible: true,
    });
    const renderWith = (nextUnit: DisplayUnit) => {
      act(() => {
        root?.render(
          <ParamAddonPanel
            componentId="comp-1"
            instances={[]}
            initialDefinitionId="hook"
            displayUnit={nextUnit}
            viewport={{ width: 1280, height: 720 }}
            projectWorldToScreen={projectWorldToScreen}
            onApplyPlan={vi.fn()}
            onPreviewPlanChange={vi.fn()}
            onRemoveInstance={vi.fn()}
            onClose={vi.fn()}
          />,
        );
      });
    };
    renderWith(unit);
    return { rootEl: container, renderWith };
  }

  it('defaults Show callouts ON, toggles ghost callouts immediately, and highlights matching callout on field focus/help', () => {
    setFeatureFlagOverride('paramHooks', true);
    const { rootEl } = renderHookPanel('mm');

    const toggle = queryByTestId(rootEl, 'hook-show-callouts') as HTMLInputElement;
    expect(toggle.checked).toBe(true);
    expect(hasByTestId(rootEl, 'hook-ghost-callout-overlay')).toBe(true);
    expect(queryByTestId(rootEl, 'hook-callout-endA-radius').textContent).toContain('End A R:');

    // Focus End A inner radius -> matching callout highlighted
    const endARadius = queryByTestId(rootEl, 'param-addon-field-endARadius');
    act(() => {
      endARadius.dispatchEvent(new FocusEvent('focusin', { bubbles: true }));
      endARadius.dispatchEvent(new FocusEvent('focus', { bubbles: true }));
    });
    expect(queryByTestId(rootEl, 'hook-callout-endA-radius').getAttribute('data-active')).toBe(
      'true',
    );

    // Click ? help badge on End A mouth opening -> plain-language popover + pinned highlight
    act(() => {
      queryByTestId(rootEl, 'param-help-endAOpening').click();
    });
    const popover = queryByTestId(rootEl, 'opt-help-popover');
    expect(popover.textContent).toContain('Open gap between the End A hook tip');
    expect(popover.textContent).not.toMatch(/mouth gap\./i);
    expect(queryByTestId(rootEl, 'hook-callout-endA-mouth').getAttribute('data-active')).toBe(
      'true',
    );

    // Toggle Show callouts OFF -> overlay disappears cleanly
    act(() => {
      toggle.click();
    });
    expect(toggle.checked).toBe(false);
    expect(hasByTestId(rootEl, 'hook-ghost-callout-overlay')).toBe(false);

    // Toggle ON again -> overlay returns
    act(() => {
      toggle.click();
    });
    expect(hasByTestId(rootEl, 'hook-ghost-callout-overlay')).toBe(true);
  });

  it('gives all 7 presets plain-language tooltips, updates units live, and keeps Round wire disabled reason', () => {
    setFeatureFlagOverride('paramHooks', true);
    const { rootEl, renderWith } = renderHookPanel('mm');

    for (const preset of HOOK_DEFINITION.presets ?? []) {
      const chip = queryByTestId(rootEl, `param-addon-preset-${preset.id}`);
      const tip = chip.getAttribute('data-tooltip') ?? '';
      expect(tip.length, `empty tooltip for ${preset.id}`).toBeGreaterThan(30);
      expect(tip).not.toMatch(/apply .* preset values/i);
    }

    // Switch to Round Wire S-Hook -> Wire dia shown, Width hidden, disabled reason preserved
    act(() => {
      queryByTestId(rootEl, 'param-addon-preset-round-s-hook').click();
    });
    expect(hasByTestId(rootEl, 'hook-callout-stock-width')).toBe(false);
    expect(queryByTestId(rootEl, 'hook-callout-stock-thickness').textContent).toContain('Wire Ø');

    const widthField = queryByTestId(rootEl, 'param-addon-field-stockWidth').closest(
      '.paddon-field',
    );
    const widthTip = widthField?.getAttribute('data-tooltip') ?? '';
    expect(widthTip).toContain('Not used for round wire.');
    expect(widthTip).toContain('Depth of the flat bar');

    // Switch display unit to inches -> callouts and preset tooltips update live
    renderWith('in');
    expect(queryByTestId(rootEl, 'hook-callout-spine').textContent).toContain('3.15 in');
    expect(
      queryByTestId(rootEl, 'param-addon-preset-square-shelf-s').getAttribute('data-tooltip'),
    ).toContain('in');
  });
});
