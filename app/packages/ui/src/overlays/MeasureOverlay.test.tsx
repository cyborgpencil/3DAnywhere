// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it } from 'vitest';
import { MeasureCard, type MeasureCardHoverTarget } from './MeasureCard';
import {
  MeasureOverlay,
  type MeasureElementOverlayModelUi,
  type MeasureOverlayModelUi,
} from './MeasureOverlay';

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

  it('draws amber edge hover without readout, and edge/face readouts once measured', () => {
    const edgeHover: MeasureElementOverlayModelUi = {
      kind: 'edge',
      hoverOnly: true,
      segmentsPx: [{ x1: 100, y1: 200, x2: 280, y2: 200 }],
      polygonsPx: [],
      endNodesPx: [
        { x: 100, y: 200 },
        { x: 280, y: 200 },
      ],
      anchorPx: null,
      labelText: null,
      readout: null,
    };
    const elHover = render(edgeHover);
    expect(elHover.getElementsByClassName('measure-edge-line')).toHaveLength(1);
    expect(elHover.getElementsByClassName('measure-node')).toHaveLength(2);
    expect(findByTestId(elHover, 'measure-readout')).toBeNull();
    act(() => root?.unmount());

    const edgeDone: MeasureElementOverlayModelUi = {
      ...edgeHover,
      hoverOnly: false,
      anchorPx: { x: 190, y: 200 },
      labelText: 'Edge 60.00 mm',
      readout: { kind: 'edge', lengthText: '60.00 mm' },
    };
    const elEdge = render(edgeDone);
    expect(findByTestId(elEdge, 'measure-label-element')?.textContent).toBe('Edge 60.00 mm');
    const edgePill = findByTestId(elEdge, 'measure-readout')?.textContent ?? '';
    expect(edgePill).toContain('Edge length');
    expect(edgePill).toContain('60.00 mm');
    expect(edgePill).toContain('Esc clears');
    act(() => root?.unmount());

    const faceDone: MeasureElementOverlayModelUi = {
      kind: 'face',
      hoverOnly: false,
      segmentsPx: [
        { x1: 100, y1: 100, x2: 200, y2: 100 },
        { x1: 200, y1: 100, x2: 200, y2: 200 },
      ],
      polygonsPx: ['100,100 200,100 200,200'],
      endNodesPx: [],
      anchorPx: { x: 150, y: 150 },
      labelText: 'Face 2,400.00 mm²',
      readout: { kind: 'face', areaText: '2,400.00 mm²', perimeterText: '200.00 mm' },
    };
    const elFace = render(faceDone);
    expect(elFace.getElementsByClassName('measure-face-outline')).toHaveLength(2);
    expect(elFace.getElementsByClassName('measure-face-tint')).toHaveLength(1);
    expect(findByTestId(elFace, 'measure-label-element')?.textContent).toBe('Face 2,400.00 mm²');
    const facePill = findByTestId(elFace, 'measure-readout')?.textContent ?? '';
    expect(facePill).toContain('Area');
    expect(facePill).toContain('2,400.00 mm²');
    expect(facePill).toContain('Perimeter');
    expect(facePill).toContain('200.00 mm');
    act(() => root?.unmount());

    const angleDone: MeasureOverlayModelUi = {
      kind: 'angle',
      live: false,
      line1Px: { x1: 100, y1: 200, x2: 260, y2: 200 },
      line2Px: { x1: 100, y1: 200, x2: 200, y2: 100 },
      apexPx: { x: 100, y: 200 },
      arcPath: 'M 128 200 A 28 28 0 0 0 119.8 180.2',
      labelAtPx: { x: 142, y: 182 },
      readout: { acuteText: '45.0°', obtuseText: '135.0°', parallel: false },
    };
    const elAngle = render(angleDone);
    expect(elAngle.getElementsByClassName('measure-arc')).toHaveLength(1);
    expect(findByTestId(elAngle, 'measure-label-angle')?.textContent).toBe('45.0°');
    const anglePill = findByTestId(elAngle, 'measure-readout')?.textContent ?? '';
    expect(anglePill).toContain('Measure · angle');
    expect(anglePill).toContain('45.0°');
    expect(anglePill).toContain('135.0°');
  });

  it('syncs MeasureCard Hover Target dynamically across active snap matches and resets to None', () => {
    const renderCard = (hoverTarget: MeasureCardHoverTarget | null) => {
      container = document.createElement('div');
      document.body.appendChild(container);
      root = createRoot(container);
      act(() =>
        root?.render(
          <MeasureCard
            mode="two-point"
            snap={{ enabled: true, vertex: true, midpoint: true, edge: true, grid: true }}
            readout={null}
            prompt="Click point A"
            hoverTarget={hoverTarget}
            canSave={false}
            rows={[]}
            onMode={() => undefined}
            onToggleSnap={() => undefined}
            onToggleChip={() => undefined}
            onSave={() => undefined}
            onToggleRow={() => undefined}
            onDeleteRow={() => undefined}
            onClearAll={() => undefined}
          />,
        ),
      );
      return container;
    };

    const elIdle = renderCard(null);
    expect(findByTestId(elIdle, 'measure-hover-target-value')?.textContent).toBe('None');
    act(() => root?.unmount());

    const elRect = renderCard({ label: 'Midpoint (Top)', coords: '0.00, 20.00, 20.00 mm' });
    expect(findByTestId(elRect, 'measure-hover-target-value')?.textContent).toBe('Midpoint (Top)');
    expect(findByTestId(elRect, 'measure-hover-target-coords')?.textContent).toBe(
      '0.00, 20.00, 20.00 mm',
    );
    act(() => root?.unmount());

    const elFace = renderCard({ label: 'Face Center', coords: '0.00, 0.00, 20.00 mm' });
    expect(findByTestId(elFace, 'measure-hover-target-value')?.textContent).toBe('Face Center');
  });
});
