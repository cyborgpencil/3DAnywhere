// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { FeaturesPanel } from './FeaturesPanel';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

describe('FeaturesPanel Escape', () => {
  let container: HTMLDivElement | null = null;
  let root: Root | null = null;

  afterEach(() => {
    act(() => {
      root?.unmount();
    });
    container?.remove();
    container = null;
    root = null;
  });

  function pressEscape(escapeCloses: boolean | undefined) {
    const onClose = vi.fn();
    const windowKey = vi.fn();
    window.addEventListener('keydown', windowKey);
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
    act(() => {
      root?.render(
        <FeaturesPanel
          features={[]}
          rollback={{ mode: 'end' }}
          selectedFeatureId={null}
          onSelect={vi.fn()}
          onEdit={vi.fn()}
          onSuppress={vi.fn()}
          onRollbackAfter={vi.fn()}
          onMove={vi.fn()}
          outlinerOpen={false}
          onToggleOutliner={vi.fn()}
          onClose={onClose}
          escapeCloses={escapeCloses}
        />,
      );
    });
    const panel = container.firstElementChild;
    act(() => {
      panel?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    });
    window.removeEventListener('keydown', windowKey);
    return { onClose, windowKey };
  }

  it('closes the panel on Escape when no tool panel is open', () => {
    const { onClose, windowKey } = pressEscape(undefined);
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(windowKey).not.toHaveBeenCalled();
  });

  it('lets Escape reach the app (to cancel the tool) while a tool panel is open', () => {
    const { onClose, windowKey } = pressEscape(false);
    expect(onClose).not.toHaveBeenCalled();
    expect(windowKey).toHaveBeenCalledTimes(1);
  });
});
