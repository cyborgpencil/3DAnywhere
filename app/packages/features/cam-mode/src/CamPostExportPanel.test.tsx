// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { CamStockBox, CamStockSetup } from '@3da/core';
import { CamPostExportPanel } from './CamPostExportPanel';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

function findByTestId(root: Element, testId: string): Element | null {
  for (const child of Array.from(root.children)) {
    if (child.getAttribute('data-testid') === testId) return child;
    const nested = findByTestId(child, testId);
    if (nested) return nested;
  }
  return null;
}

const SETUP: CamStockSetup = {
  mode: 'bbox-margin',
  marginXyMm: 2,
  marginZTopMm: 1,
  marginZBottomMm: 2,
  fixedSizeMm: { x: 100, y: 100, z: 20 },
  wcsOrigin: 'stock-top-center',
  wcsCode: 'G54',
  machine: 'carvera-air',
  safeZMm: 10,
};

const STOCK: CamStockBox = {
  min: { x: -50, y: -50, z: -20 },
  max: { x: 50, y: 50, z: 0 },
  wcsOriginMm: { x: 0, y: 0, z: 0 },
};

describe('CamPostExportPanel unified Share button', () => {
  let container: HTMLDivElement | null = null;
  let root: Root | null = null;
  const originalShare = Object.getOwnPropertyDescriptor(navigator, 'share');
  const originalCanShare = Object.getOwnPropertyDescriptor(navigator, 'canShare');

  afterEach(() => {
    if (root) {
      act(() => {
        root?.unmount();
      });
    }
    container?.remove();
    root = null;
    container = null;
    const restore = (key: string, desc: PropertyDescriptor | undefined): void => {
      if (desc) Object.defineProperty(navigator, key, desc);
      else Reflect.deleteProperty(navigator, key);
    };
    restore('share', originalShare);
    restore('canShare', originalCanShare);
  });

  it('keeps Share enabled without Web Share API, hides unsupported note, and delegates solely to onShareNc', () => {
    const inlineShare = vi.fn(() => Promise.resolve());
    Object.defineProperty(navigator, 'share', { configurable: true, value: undefined });
    Object.defineProperty(navigator, 'canShare', { configurable: true, value: undefined });

    const onShareNc = vi.fn();
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
    act(() => {
      root?.render(
        <CamPostExportPanel
          setup={SETUP}
          stock={STOCK}
          projectName="Fixture"
          tools={[]}
          operations={[]}
          ncText="G90\nG21\nG0 Z5\nM2\n"
          onChangeDialect={vi.fn()}
          onShareNc={onShareNc}
          onDownloadNc={vi.fn()}
          onClose={vi.fn()}
        />,
      );
    });

    const shareBtn = findByTestId(container, 'cam-post-share-nc') as HTMLButtonElement | null;
    expect(shareBtn).not.toBeNull();
    expect(shareBtn?.disabled).toBe(false);
    expect(findByTestId(container, 'cam-post-share-note')).toBeNull();

    act(() => {
      shareBtn?.click();
    });
    expect(onShareNc).toHaveBeenCalledTimes(1);

    // Even if navigator.share exists and onShareNc is omitted, never call inline navigator.share.
    Object.defineProperty(navigator, 'share', { configurable: true, value: inlineShare });
    act(() => {
      root?.render(
        <CamPostExportPanel
          setup={SETUP}
          stock={STOCK}
          projectName="Fixture"
          tools={[]}
          operations={[]}
          ncText="G90\nG21\nG0 Z5\nM2\n"
          onChangeDialect={vi.fn()}
          onDownloadNc={vi.fn()}
          onClose={vi.fn()}
        />,
      );
    });
    const disabledShareBtn = findByTestId(
      container,
      'cam-post-share-nc',
    ) as HTMLButtonElement | null;
    expect(disabledShareBtn?.disabled).toBe(true);
    act(() => {
      disabledShareBtn?.click();
    });
    expect(inlineShare).not.toHaveBeenCalled();
  });
});
