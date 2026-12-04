// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it } from 'vitest';
import { MeasureOverlay, type MeasureOverlayModelUi } from './MeasureOverlay';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

function findByTestId(root: Element, testId: string): Element | null {
  for (const child of Array.from(root.children)) {
    if (child.getAttribute('data-testid') === testId) return child;
    const nested = findByTestId(child, testId);
    if (nested) return nested;
  }
  return null;
}

const readout = { distance: '80.62 mm', dx: '70.00 mm', dy: '40.00 mm', angle: '29.7°' };
const base: MeasureOverlayModelUi = {
  aPx: { x: 100, y: 400 },
  bPx: { x: 380, y: 240 },
  cornerPx: { x: 380, y: 400 },
  live: false,
  readout,
};

describe('MeasureOverlay', () => {
  let container: HTMLDivElement | null = null;
  let root: Root | null = null;

  afterEach(() => {
    if (root) act(() => root?.unmount());
    container?.remove();
    container = null;
    root = null;
  });

  function render(model: MeasureOverlayModelUi): HTMLDivElement {
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
    act(() => root?.render(<MeasureOverlay model={model} />));
    return container;
  }

  it('draws two nodes, the line, ΔX / ΔY legs, the angle arc and labels when done', () => {
    const el = render(base);
    expect(el.getElementsByTagName('circle')).toHaveLength(2);
    expect(el.getElementsByClassName('measure-legs')[0]?.getElementsByTagName('line')).toHaveLength(
      2,
    );
    expect(el.getElementsByClassName('measure-arc')).toHaveLength(1);
    expect(findByTestId(el, 'measure-label-distance')?.textContent).toBe('80.62 mm');
    expect(findByTestId(el, 'measure-label-angle')?.textContent).toBe('29.7°');
    const pill = findByTestId(el, 'measure-readout')?.textContent ?? '';
    expect(pill).toContain('ΔX 70.00 mm');
    expect(pill).toContain('∠ 29.7°');
    expect(pill).toContain('Esc clears');
  });

  it('shows a dashed live line with an open end node and no legs while waiting', () => {
    const el = render({ ...base, live: true });
    expect(findByTestId(el, 'measure-overlay')?.getAttribute('data-live')).toBe('true');
    expect(el.getElementsByClassName('measure-line--live')).toHaveLength(1);
    expect(el.getElementsByClassName('measure-node--open')).toHaveLength(1);
    expect(el.getElementsByClassName('measure-legs')).toHaveLength(0);
    expect(findByTestId(el, 'measure-label-angle')).toBeNull();
    expect(findByTestId(el, 'measure-readout')?.textContent).toContain('second point');
  });
});
