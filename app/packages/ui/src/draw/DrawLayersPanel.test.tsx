// @vitest-environment jsdom
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  DrawLayersPanel,
  type DrawLayerRowItem,
  type DrawLayerSketchItem,
  type DrawLayersPanelProps,
} from './DrawLayersPanel';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let container: HTMLDivElement | null = null;
let root: Root | null = null;

afterEach(() => {
  act(() => {
    root?.unmount();
  });
  root = null;
  container?.remove();
  container = null;
});

function renderPanel(overrides?: Partial<DrawLayersPanelProps>): HTMLDivElement {
  container = document.createElement('div');
  document.body.appendChild(container);
  const layers: DrawLayerRowItem[] = [
    {
      id: 'layer-1',
      name: 'Cut Paths',
      color: '#2ec4b6',
      visible: true,
      effectiveVisible: true,
      locked: false,
      sketchCount: 1,
    },
    {
      id: 'layer-2',
      name: 'Engrave',
      color: '#ff9f1c',
      visible: true,
      effectiveVisible: true,
      locked: false,
      sketchCount: 0,
    },
  ];
  const sketches: DrawLayerSketchItem[] = [
    {
      id: 'sk-1',
      name: 'Sketch 1',
      currentLayerId: 'layer-1',
      is3d: false,
      locked: false,
    },
    {
      id: 'sk-2',
      name: '3D Sketch 1',
      currentLayerId: null,
      is3d: true,
      locked: false,
    },
  ];
  const props: DrawLayersPanelProps = {
    layers,
    activeLayerId: 'layer-1',
    sketches,
    onAddLayer: vi.fn(),
    onSelectActiveLayer: vi.fn(),
    onRenameLayer: vi.fn(),
    onReorderLayer: vi.fn(),
    onToggleLayerVisible: vi.fn(),
    onToggleLayerLocked: vi.fn(),
    onDeleteLayer: vi.fn(),
    onAssignSketchLayer: vi.fn(),
    onRemoveSketchFromLayer: vi.fn(),
    onClose: vi.fn(),
    ...overrides,
  };
  root = createRoot(container);
  act(() => {
    root?.render(createElement(DrawLayersPanel, props));
  });
  return container;
}

function findTestIdNode(node: Element, id: string): HTMLElement | null {
  if (node.getAttribute('data-testid') === id) return node as HTMLElement;
  for (const child of Array.from(node.children)) {
    const found = findTestIdNode(child, id);
    if (found) return found;
  }
  return null;
}

function byTestId(el: HTMLElement, id: string): HTMLElement {
  const found = findTestIdNode(el, id);
  if (!found) throw new Error(`Missing testid: ${id}`);
  return found;
}

function setInputVal(input: HTMLInputElement, value: string): void {
  const desc = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value') as
    { readonly set?: (this: HTMLInputElement, v: string) => void } | undefined;
  const setter = desc?.set;
  if (setter) {
    setter.call(input, value);
  } else {
    input.value = value;
  }
}

describe('DrawLayersPanel', () => {
  it('renders layers and triggers add, select, reorder, visibility, lock, delete, and close', () => {
    const onAddLayer = vi.fn();
    const onSelectActiveLayer = vi.fn();
    const onReorderLayer = vi.fn();
    const onToggleLayerVisible = vi.fn();
    const onToggleLayerLocked = vi.fn();
    const onDeleteLayer = vi.fn();
    const onClose = vi.fn();

    const el = renderPanel({
      onAddLayer,
      onSelectActiveLayer,
      onReorderLayer,
      onToggleLayerVisible,
      onToggleLayerLocked,
      onDeleteLayer,
      onClose,
    });

    expect(byTestId(el, 'draw-layer-row-layer-1').dataset.active).toBe('true');
    byTestId(el, 'draw-layers-add').click();
    expect(onAddLayer).toHaveBeenCalledTimes(1);

    byTestId(el, 'draw-layer-select-layer-2').click();
    expect(onSelectActiveLayer).toHaveBeenCalledWith('layer-2');

    expect((byTestId(el, 'draw-layer-up-layer-1') as HTMLButtonElement).disabled).toBe(true);
    byTestId(el, 'draw-layer-down-layer-1').click();
    expect(onReorderLayer).toHaveBeenCalledWith('layer-1', 1);

    byTestId(el, 'draw-layer-vis-layer-1').click();
    expect(onToggleLayerVisible).toHaveBeenCalledWith('layer-1');

    byTestId(el, 'draw-layer-lock-layer-1').click();
    expect(onToggleLayerLocked).toHaveBeenCalledWith('layer-1');

    byTestId(el, 'draw-layer-delete-layer-2').click();
    expect(onDeleteLayer).toHaveBeenCalledWith('layer-2');

    act(() => {
      byTestId(el, 'draw-layers-panel').dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }),
      );
    });
    expect(onClose).toHaveBeenCalled();
  });

  it('supports inline layer rename and sketch layer assignment/removal', () => {
    const onRenameLayer = vi.fn();
    const onAssignSketchLayer = vi.fn();
    const onRemoveSketchFromLayer = vi.fn();
    const el = renderPanel({ onRenameLayer, onAssignSketchLayer, onRemoveSketchFromLayer });

    act(() => {
      byTestId(el, 'draw-layer-rename-layer-1').click();
    });
    const input = byTestId(el, 'draw-layer-rename-input-layer-1') as HTMLInputElement;
    act(() => {
      setInputVal(input, 'Score Lines');
      input.dispatchEvent(new Event('input', { bubbles: true }));
    });
    act(() => {
      input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    });
    expect(onRenameLayer).toHaveBeenCalledWith('layer-1', 'Score Lines');

    const sel = byTestId(el, 'draw-sketch-layer-select-sk-2') as HTMLSelectElement;
    act(() => {
      sel.value = 'layer-1';
      sel.dispatchEvent(new Event('change', { bubbles: true }));
    });
    expect(onAssignSketchLayer).toHaveBeenCalledWith('sk-2', 'layer-1');

    byTestId(el, 'draw-sketch-remove-layer-sk-1').click();
    expect(onRemoveSketchFromLayer).toHaveBeenCalledWith('sk-1');
  });
});
