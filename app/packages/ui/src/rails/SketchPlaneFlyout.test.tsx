// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createRoot, type Root } from 'react-dom/client';
import { act } from 'react';
import { SketchPlaneFlyout, type SketchPlaneMenuState } from './SketchPlaneFlyout';

let root: Root | null = null;
let container: HTMLDivElement | null = null;

afterEach(() => {
  if (root) {
    act(() => {
      root?.unmount();
    });
    root = null;
  }
  container?.remove();
  container = null;
});

function findByTestId(
  host: HTMLElement,
  tag: 'button' | 'div',
  testId: string,
): HTMLElement | null {
  return (
    Array.from(host.getElementsByTagName(tag)).find((el) => el.dataset.testid === testId) ?? null
  );
}

function renderFlyout(
  overrides: Partial<SketchPlaneMenuState> = {},
  onButtonHint?: (hint: string | null) => void,
): { host: HTMLElement; trigger: HTMLButtonElement } {
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  const menu: SketchPlaneMenuState = {
    shortLabel: 'Auto',
    fullLabel: 'Auto (tap any face or plane)',
    activeKind: 'auto',
    hasActiveSketch: false,
    canLookAtPlane: false,
    canChangePlane: false,
    onChooseAuto: vi.fn(),
    onPickOrChangePlane: vi.fn(),
    onChooseQuickPlane: vi.fn(),
    onChoose3DSketch: vi.fn(),
    ...overrides,
  };
  act(() => {
    root?.render(<SketchPlaneFlyout menu={menu} onButtonHint={onButtonHint} />);
  });
  const trigger = findByTestId(
    container,
    'button',
    'rail-sketch-plane',
  ) as HTMLButtonElement | null;
  if (!trigger) throw new Error('Expected rail-sketch-plane trigger');
  return { host: container, trigger };
}

describe('SketchPlaneFlyout', () => {
  it('shows short label on the rail button and omits active-only items in Auto mode', () => {
    const { host, trigger } = renderFlyout();
    expect(trigger.textContent).toContain('Auto');
    expect(trigger.dataset.planeLabel).toBe('Auto (tap any face or plane)');
    expect(trigger.dataset.tooltip).toBe('Sketch plane · Auto (tap any face or plane)');
    expect(findByTestId(host, 'div', 'sketch-plane-flyout')).toBeNull();

    act(() => {
      trigger.click();
    });
    expect(findByTestId(host, 'div', 'sketch-plane-flyout')).not.toBeNull();
    expect(findByTestId(host, 'button', 'sketch-anywhere-pick-plane')).not.toBeNull();
    expect(findByTestId(host, 'button', 'sketch-plane-change')).toBeNull();
    expect(findByTestId(host, 'button', 'sketch-plane-3d')).not.toBeNull();
    expect(findByTestId(host, 'button', 'sketch-plane-look-at')).toBeNull();
    expect(findByTestId(host, 'button', 'sketch-plane-finish')).toBeNull();
  });

  it('exposes Auto, Change…, XY/XZ/YZ, 3D Sketch, Look at plane, and Finish when a sketch is active and closes after picking', () => {
    const onChooseAuto = vi.fn();
    const onPickOrChangePlane = vi.fn();
    const onChooseQuickPlane = vi.fn();
    const onChoose3DSketch = vi.fn();
    const onLookAtPlane = vi.fn();
    const onFinishSketch = vi.fn();

    const { host, trigger } = renderFlyout({
      shortLabel: 'XZ',
      fullLabel: 'XZ Plane',
      activeKind: 'XZ',
      hasActiveSketch: true,
      canLookAtPlane: true,
      canChangePlane: true,
      onChooseAuto,
      onPickOrChangePlane,
      onChooseQuickPlane,
      onChoose3DSketch,
      onLookAtPlane,
      onFinishSketch,
    });
    expect(trigger.textContent).toContain('XZ');

    const openAndClick = (testId: string) => {
      act(() => {
        trigger.click();
      });
      const el = findByTestId(host, 'button', testId) as HTMLButtonElement | null;
      expect(el).not.toBeNull();
      act(() => {
        el?.click();
      });
      expect(findByTestId(host, 'div', 'sketch-plane-flyout')).toBeNull();
    };

    openAndClick('sketch-plane-auto');
    expect(onChooseAuto).toHaveBeenCalledTimes(1);

    openAndClick('sketch-plane-change');
    expect(onPickOrChangePlane).toHaveBeenCalledTimes(1);

    openAndClick('sketch-plane-quick-xy');
    expect(onChooseQuickPlane).toHaveBeenCalledWith('XY');

    openAndClick('sketch-plane-quick-yz');
    expect(onChooseQuickPlane).toHaveBeenCalledWith('YZ');

    openAndClick('sketch-plane-3d');
    expect(onChoose3DSketch).toHaveBeenCalledTimes(1);

    openAndClick('sketch-plane-look-at');
    expect(onLookAtPlane).toHaveBeenCalledTimes(1);

    openAndClick('sketch-plane-finish');
    expect(onFinishSketch).toHaveBeenCalledTimes(1);
  });

  it('closes cleanly on Escape and outside pointerdown', () => {
    const { host, trigger } = renderFlyout({
      shortLabel: 'Face',
      fullLabel: 'Extrude 1 · top face',
      activeKind: 'face',
      hasActiveSketch: true,
      canLookAtPlane: true,
      canChangePlane: true,
      onLookAtPlane: vi.fn(),
      onFinishSketch: vi.fn(),
    });

    act(() => {
      trigger.click();
    });
    const menu = findByTestId(host, 'div', 'sketch-plane-flyout');
    expect(menu).not.toBeNull();

    act(() => {
      menu?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    });
    expect(findByTestId(host, 'div', 'sketch-plane-flyout')).toBeNull();
    expect(document.activeElement).toBe(trigger);

    act(() => {
      trigger.click();
    });
    expect(findByTestId(host, 'div', 'sketch-plane-flyout')).not.toBeNull();

    act(() => {
      document.body.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
    });
    expect(findByTestId(host, 'div', 'sketch-plane-flyout')).toBeNull();
  });
});
