// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it } from 'vitest';
import { GripTilePreview } from './index';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

function walkByTestId(root: Element, testId: string): Element | null {
  if (root.getAttribute('data-testid') === testId) return root;
  for (const child of Array.from(root.children)) {
    const hit = walkByTestId(child, testId);
    if (hit) return hit;
  }
  return null;
}

function collectByTagName(root: Element, tagName: string): Element[] {
  const out: Element[] = [];
  if (root.tagName.toLowerCase() === tagName) out.push(root);
  for (const child of Array.from(root.children)) {
    out.push(...collectByTagName(child, tagName));
  }
  return out;
}

describe('GripTilePreview live 2D tile widget', () => {
  let container: HTMLDivElement | null = null;
  let root: Root | null = null;

  afterEach(() => {
    if (root) {
      act(() => {
        root?.unmount();
      });
    }
    container?.remove();
    root = null;
    container = null;
  });

  function renderPreview(values: Readonly<Record<string, number | string | boolean>>) {
    if (!container) {
      container = document.createElement('div');
      document.body.appendChild(container);
      root = createRoot(container);
    }
    act(() => {
      root?.render(<GripTilePreview values={values} displayUnit="mm" />);
    });
    const el = walkByTestId(container, 'param-addon-grip-tile-preview');
    if (!el) throw new Error('Missing grip tile preview element');
    return el as HTMLElement;
  }

  it('renders staggered SVG polygons across diamond, heart, ridges, dots, and smooth fallback for none', () => {
    for (const pattern of ['diamond', 'heart', 'ridges', 'dots'] as const) {
      const el = renderPreview({
        gripPattern: pattern,
        gripRelief: 'raised',
        gripPitchAround: 2.0,
        gripPitchAlong: 2.0,
        gripDepth: 0.5,
      });
      expect(el.getAttribute('data-grip-pattern')).toBe(pattern);
      expect(el.getAttribute('data-grip-relief')).toBe('raised');
      expect(collectByTagName(el, 'polygon').length, pattern).toBeGreaterThanOrEqual(4);
    }

    const heartCut = renderPreview({
      gripPattern: 'heart',
      gripRelief: 'cut',
      gripSpacingMode: 'count',
      gripCountAround: 80,
      gripRows: 10,
      gripDepth: 0.4,
    });
    expect(heartCut.getAttribute('data-grip-pattern')).toBe('heart');
    expect(heartCut.getAttribute('data-grip-relief')).toBe('cut');
    expect(heartCut.textContent).toContain('Raised hearts');
    expect(heartCut.textContent).toContain('Cut');
    expect(heartCut.textContent).toContain('Count 80 × 10');

    // Verify point-up heart tip vertex has smaller SVG Y (higher on screen) than bottom lobes.
    const firstPoly = collectByTagName(heartCut, 'polygon')[0];
    const pts = (firstPoly?.getAttribute('points') ?? '')
      .trim()
      .split(/\s+/)
      .map((pair) => pair.split(',').map(Number) as [number, number]);
    const tipY = pts[0]?.[1] ?? 999;
    const minY = Math.min(...pts.map(([, y]) => y));
    expect(tipY).toBeCloseTo(minY, 3);

    const smooth = renderPreview({ gripPattern: 'none' });
    expect(smooth.getAttribute('data-grip-pattern')).toBe('none');
    expect(collectByTagName(smooth, 'polygon')).toHaveLength(0);
    expect(smooth.textContent).toContain('Smooth');
  });
});
