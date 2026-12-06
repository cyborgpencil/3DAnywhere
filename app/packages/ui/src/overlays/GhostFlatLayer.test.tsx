// @vitest-environment jsdom
import { act, type ReactElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it } from 'vitest';
import { GhostFlatLayer, type RenderGhostFlatBody } from './GhostFlatLayer';
import { SketchCanvas, type SketchSceneData } from './SketchCanvas';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

function findByTestId(root: Element, testId: string): Element | null {
  for (const child of Array.from(root.children)) {
    if (child.getAttribute('data-testid') === testId) return child;
    const nested = findByTestId(child, testId);
    if (nested) return nested;
  }
  return null;
}

const bodies: readonly RenderGhostFlatBody[] = [
  { bodyId: 'body-1', pathD: 'M0 0L30 0L30 20L0 20Z' },
  { bodyId: 'body-2', pathD: 'M5 5L15 5L15 15L5 15Z' },
];

const minimalScene: SketchSceneData = {
  viewport: { width: 1280, height: 720 },
  originPx: { x: 640, y: 360 },
  gridLines: [],
  closedRegionsPx: [],
  previewPolygonPx: null,
  ghostFlatBodies: bodies,
  ghostFlatTransform: 'matrix(4 0 0 -4 640 360)',
  appliedLines: [{ id: 'ln-1', startPx: { x: 640, y: 360 }, endPx: { x: 700, y: 360 } }],
  appliedCircles: [],
  appliedArcs: [],
  appliedPoints: [],
  previewLines: [],
  previewCircles: [],
  previewArcs: [],
  previewPoints: [],
  snap: null,
  loupeTargetPx: null,
};

describe('GhostFlatLayer', () => {
  let container: HTMLDivElement | null = null;
  let root: Root | null = null;

  afterEach(() => {
    if (root) act(() => root?.unmount());
    container?.remove();
    container = null;
    root = null;
  });

  function renderSvgContent(el: ReactElement): HTMLDivElement {
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
    act(() => root?.render(el));
    return container;
  }

  it('renders one non-interactive path per ghost body with 30% stroke, 6% fill, and no node dots', () => {
    const el = renderSvgContent(
      <svg width={1280} height={720}>
        <GhostFlatLayer bodies={bodies} transform="matrix(4 0 0 -4 640 360)" />
      </svg>,
    );
    const layer = findByTestId(el, 'ghost-flat-layer') as SVGGElement | null;
    expect(layer).not.toBeNull();
    expect(layer?.style.pointerEvents).toBe('none');
    expect(layer?.getAttribute('transform')).toBe('matrix(4 0 0 -4 640 360)');

    const paths = Array.from(el.getElementsByTagName('path'));
    expect(paths).toHaveLength(2);
    expect(paths[0]?.getAttribute('data-ghost-flat')).toBe('true');
    expect(paths[0]?.getAttribute('stroke-opacity')).toBe('0.3');
    expect(paths[0]?.getAttribute('fill-opacity')).toBe('0.06');
    expect(el.getElementsByTagName('circle')).toHaveLength(0);
  });

  it('renders nothing when no ghost bodies are present', () => {
    const el = renderSvgContent(
      <svg width={1280} height={720}>
        <GhostFlatLayer bodies={[]} />
      </svg>,
    );
    expect(findByTestId(el, 'ghost-flat-layer')).toBeNull();
  });

  it('renders inside SketchCanvas above the grid and below sketch lines', () => {
    const el = renderSvgContent(<SketchCanvas scene={minimalScene} />);
    const svg = findByTestId(el, 'sketch-svg');
    expect(svg).not.toBeNull();
    const children = Array.from(svg?.children ?? []);
    const gridIdx = children.findIndex((c) => c.getAttribute('mask') === 'url(#grid-fade)');
    const ghostIdx = children.findIndex(
      (c) => c.getAttribute('data-testid') === 'ghost-flat-layer',
    );
    const lineIdx = children.findIndex(
      (c) =>
        c.tagName.toLowerCase() === 'g' &&
        c.getAttribute('mask') !== 'url(#grid-fade)' &&
        c.getElementsByTagName('line').length > 0,
    );
    expect(gridIdx).toBeGreaterThanOrEqual(0);
    expect(ghostIdx).toBeGreaterThan(gridIdx);
    expect(lineIdx).toBeGreaterThan(ghostIdx);
  });
});
