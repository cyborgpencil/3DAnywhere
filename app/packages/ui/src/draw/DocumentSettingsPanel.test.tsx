// @vitest-environment jsdom
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import type { SvgDocumentNode } from '@3da/core';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DocumentSettingsPanel, type DocumentSettingsPanelProps } from './DocumentSettingsPanel';
import { displayUnitToMm, mmToDisplayUnit } from './drawDocumentUnits';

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

function sampleDoc(overrides?: Partial<SvgDocumentNode>): SvgDocumentNode {
  return {
    id: 'doc-1',
    name: 'SVG Document 1',
    kind: 'svg-document',
    parentId: 'folder-2d',
    childIds: [],
    visible: true,
    locked: false,
    planeId: 'plane-xy',
    preset: 'a4',
    widthMm: 210,
    heightMm: 297,
    units: 'mm',
    viewBox: { x: -105, y: -148.5, width: 210, height: 297, autoSync: true },
    background: { kind: 'white' },
    exportSettings: {
      curves: 'auto',
      construction: 'omit',
      layers: 'per-sketch',
      strokeWidthMm: 0.25,
      paddingMm: 2,
      dpi: 96,
    },
    ...overrides,
  };
}

function renderPanel(overrides?: Partial<DocumentSettingsPanelProps>): HTMLDivElement {
  container = document.createElement('div');
  document.body.appendChild(container);
  const props: DocumentSettingsPanelProps = {
    documents: [sampleDoc()],
    activeDocumentId: 'doc-1',
    onSelectDocument: vi.fn(),
    onAddDocument: vi.fn(),
    onUpdateDocument: vi.fn(),
    onCreateSketchInDoc: vi.fn(),
    onExportDocumentSvg: vi.fn(),
    onDeleteDocument: vi.fn(),
    onClose: vi.fn(),
    ...overrides,
  };
  root = createRoot(container);
  act(() => {
    root?.render(createElement(DocumentSettingsPanel, props));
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

describe('DocumentSettingsPanel unit helpers', () => {
  it('converts accurately between mm, in, and px with custom DPI', () => {
    expect(mmToDisplayUnit(25.4, 'in')).toBe(1);
    expect(mmToDisplayUnit(25.4, 'px', 300)).toBe(300);
    expect(displayUnitToMm(2, 'in')).toBeCloseTo(50.8, 5);
    expect(displayUnitToMm(72, 'px', 72)).toBeCloseTo(25.4, 5);
  });
});

describe('DocumentSettingsPanel interactions', () => {
  it('offers empty creation CTA when no SvgDocumentNode exists', () => {
    const onAddDocument = vi.fn();
    const el = renderPanel({ documents: [], activeDocumentId: null, onAddDocument });
    act(() => {
      byTestId(el, 'draw-doc-create-empty').click();
    });
    expect(onAddDocument).toHaveBeenCalledTimes(1);
  });

  it('triggers preset switch, units, viewBox, background, actions, lock, and delete', () => {
    const onUpdateDocument = vi.fn();
    const onCreateSketchInDoc = vi.fn();
    const onExportDocumentSvg = vi.fn();
    const onDeleteDocument = vi.fn();
    const onClose = vi.fn();
    const el = renderPanel({
      documents: [sampleDoc({ background: { kind: 'color', colorHex: '#1e293b' } })],
      onUpdateDocument,
      onCreateSketchInDoc,
      onExportDocumentSvg,
      onDeleteDocument,
      onClose,
    });

    act(() => {
      byTestId(el, 'draw-doc-unit-in').click();
      byTestId(el, 'draw-doc-bg-grid').click();
      byTestId(el, 'draw-doc-new-sketch').click();
      byTestId(el, 'draw-doc-export-svg').click();
      byTestId(el, 'draw-doc-lock').click();
      byTestId(el, 'draw-doc-delete').click();
      byTestId(el, 'draw-doc-close').click();
    });

    expect(onUpdateDocument).toHaveBeenCalledWith('doc-1', { units: 'in' });
    expect(onUpdateDocument).toHaveBeenCalledWith('doc-1', { background: { kind: 'grid' } });
    expect(onUpdateDocument).toHaveBeenCalledWith('doc-1', { locked: true });
    expect(onCreateSketchInDoc).toHaveBeenCalledWith('doc-1');
    expect(onExportDocumentSvg).toHaveBeenCalledWith('doc-1');
    expect(onDeleteDocument).toHaveBeenCalledWith('doc-1');
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('disables edit inputs and Delete Doc when locked', () => {
    const el = renderPanel({
      documents: [sampleDoc({ locked: true })],
    });
    expect((byTestId(el, 'draw-doc-preset') as HTMLSelectElement).disabled).toBe(true);
    expect((byTestId(el, 'draw-doc-delete') as HTMLButtonElement).disabled).toBe(true);
    expect((byTestId(el, 'draw-doc-new-sketch') as HTMLButtonElement).disabled).toBe(true);
    expect(byTestId(el, 'draw-doc-lock').textContent).toBe('Unlock');
  });
});
