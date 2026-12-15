// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ApplyParametricObjectInput } from '@3da/core';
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

describe('ParamAddonPanel initialInstanceId edit targeting', () => {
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

  it('opens an existing instance directly in Configure edit mode when initialInstanceId is set', () => {
    const onApplyPlan = vi.fn();
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
    act(() => {
      root?.render(
        <ParamAddonPanel
          componentId="comp-1"
          initialDefinitionId="hook"
          initialInstanceId="inst-hook-1"
          instances={[
            {
              id: 'inst-hook-1',
              definitionId: 'hook',
              name: 'Parametric Hook',
              values: { stockShape: 'round', stockThickness: 6, endBAngleDeg: 90 },
              componentId: 'comp-1',
              ownedPlaneIds: ['pl-1'],
              ownedSketchIds: ['sk-1'],
              ownedFeatureIds: ['f-1'],
              updatedAt: 100,
            },
          ]}
          onApplyPlan={onApplyPlan}
          onRemoveInstance={vi.fn()}
          onClose={vi.fn()}
        />,
      );
    });
    const rootEl = container;
    expect(queryByTestId(rootEl, 'param-addon-editing-badge')).toBeTruthy();
    expect((queryByTestId(rootEl, 'param-addon-field-stockShape') as HTMLSelectElement).value).toBe(
      'round',
    );
    expect(
      (queryByTestId(rootEl, 'param-addon-field-endBAngleDeg') as HTMLInputElement).value,
    ).toBe('90');
    act(() => {
      queryByTestId(rootEl, 'param-addon-generate').click();
    });
    expect(onApplyPlan).toHaveBeenCalledTimes(1);
    const call = onApplyPlan.mock.calls[0] as [ApplyParametricObjectInput, boolean] | undefined;
    expect(call?.[1]).toBe(true);
    expect(call?.[0]?.instanceId).toBe('inst-hook-1');
  });
});
