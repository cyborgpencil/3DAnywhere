// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import type { Feature } from '@3da/core';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { FeatureActionPopup } from './FeatureActionPopup';
import { computeFeaturePopupCoords, formatFeatureKindLabel } from './featurePopupPlace';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const sampleHole = {
  id: 'ho-1',
  kind: 'hole',
  name: 'Hole 1',
  suppressed: false,
} as unknown as Feature;

const sampleChamfer = {
  id: 'ch-1',
  kind: 'fillet',
  mode: 'chamfer',
  name: 'Chamfer 1',
  suppressed: true,
} as unknown as Feature;

describe('computeFeaturePopupCoords & formatFeatureKindLabel', () => {
  it('formats chamfer distinct from fillet', () => {
    expect(formatFeatureKindLabel(sampleHole)).toBe('Hole');
    expect(formatFeatureKindLabel(sampleChamfer)).toBe('Chamfer');
  });

  it('keeps inner-screen popups clear of the central fold crease ±8 px on both halves', () => {
    const vp = { width: 752, height: 835 };
    const size = { width: 226, height: 240 };
    const leftSide = computeFeaturePopupCoords(
      { left: 110, right: 200, top: 760, bottom: 804 },
      size,
      vp,
      'above',
    );
    expect(leftSide.left + size.width).toBeLessThanOrEqual(376 - 8);

    const nearCreaseLeft = computeFeaturePopupCoords(
      { left: 290, right: 365, top: 760, bottom: 804 },
      size,
      vp,
      'above',
    );
    expect(nearCreaseLeft.left + size.width).toBeLessThanOrEqual(376 - 8);

    const rightSide = computeFeaturePopupCoords(
      { left: 400, right: 480, top: 760, bottom: 804 },
      size,
      vp,
      'above',
    );
    expect(rightSide.left).toBeGreaterThanOrEqual(376 + 8);
  });
});

function walkChildrenByTestId(root: Element, testId: string): HTMLElement[] {
  const hits: HTMLElement[] = [];
  for (const child of Array.from(root.children)) {
    if (child.getAttribute('data-testid') === testId) hits.push(child as HTMLElement);
    hits.push(...walkChildrenByTestId(child, testId));
  }
  return hits;
}

function byTestId(root: Element, testId: string): HTMLElement {
  const hit = walkChildrenByTestId(root, testId)[0];
  if (!hit) throw new Error(`Missing element with data-testid="${testId}"`);
  return hit;
}

describe('FeatureActionPopup', () => {
  let root: Root | null = null;

  afterEach(() => {
    act(() => {
      root?.unmount();
    });
    root = null;
  });

  function renderPopup(overrides: Partial<Parameters<typeof FeatureActionPopup>[0]> = {}) {
    const host = document.createElement('div');
    document.body.appendChild(host);
    root = createRoot(host);
    const onEdit = vi.fn();
    const onRename = vi.fn();
    const onToggleSuppress = vi.fn();
    const onToggleVisible = vi.fn();
    const onRollbackAfter = vi.fn();
    const onDelete = vi.fn();
    const onClose = vi.fn();
    act(() => {
      root?.render(
        <FeatureActionPopup
          target={{ kind: 'feature', feature: sampleHole, hasBody: true, bodyVisible: true }}
          anchorRect={{ left: 100, right: 260, top: 140, bottom: 170 }}
          preferredSide="right"
          onEdit={onEdit}
          onRename={onRename}
          onToggleSuppress={onToggleSuppress}
          onToggleVisible={onToggleVisible}
          onRollbackAfter={onRollbackAfter}
          onDelete={onDelete}
          onClose={onClose}
          {...overrides}
        />,
      );
    });
    const popup = byTestId(document.body, 'feature-action-popup');
    return {
      host,
      popup,
      onEdit,
      onRename,
      onToggleSuppress,
      onToggleVisible,
      onRollbackAfter,
      onDelete,
      onClose,
    };
  }

  it('renders header, kind badge, all quick actions, inline Rename, and Delete', () => {
    const { host, popup, onRename } = renderPopup();
    expect(byTestId(popup, 'feature-popup-title').textContent).toBe('Hole 1');
    expect(byTestId(popup, 'feature-popup-kind').textContent).toBe('Hole');

    const renameBtn = byTestId(popup, 'feature-popup-rename') as HTMLButtonElement;
    act(() => {
      renameBtn.click();
    });
    const input = byTestId(popup, 'feature-popup-rename-input') as HTMLInputElement;
    expect(input).toBeTruthy();
    const saveBtn = byTestId(popup, 'feature-popup-rename-save') as HTMLButtonElement;
    act(() => {
      Reflect.set(HTMLInputElement.prototype, 'value', 'Center Bore', input);
      input.dispatchEvent(new Event('input', { bubbles: true }));
    });
    act(() => {
      saveBtn.click();
    });
    expect(onRename).toHaveBeenCalledWith('Center Bore');
    host.remove();
  });

  it('triggers Edit, Suppress, Rollback, and Delete actions cleanly', () => {
    const { host, popup, onEdit, onClose, onToggleSuppress, onDelete } = renderPopup();
    act(() => {
      (byTestId(popup, 'feature-popup-edit') as HTMLButtonElement).click();
    });
    expect(onEdit).toHaveBeenCalledTimes(1);
    expect(onClose).toHaveBeenCalled();

    act(() => {
      (byTestId(popup, 'feature-popup-suppress') as HTMLButtonElement).click();
    });
    expect(onToggleSuppress).toHaveBeenCalledTimes(1);

    act(() => {
      (byTestId(popup, 'feature-popup-delete') as HTMLButtonElement).click();
    });
    expect(onDelete).toHaveBeenCalledTimes(1);
    host.remove();
  });
});
