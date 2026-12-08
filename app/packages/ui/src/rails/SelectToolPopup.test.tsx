// @vitest-environment jsdom
import { act, type ReactElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { RightRail } from './RightRail';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

function findByTestId(root: Element, testId: string): Element | null {
  for (const child of Array.from(root.children)) {
    if (child.getAttribute('data-testid') === testId) {
      return child;
    }
    const nested = findByTestId(child, testId);
    if (nested) {
      return nested;
    }
  }
  return null;
}

describe('RightRail SelectToolPopup (B3)', () => {
  let container: HTMLDivElement | null = null;
  let root: Root | null = null;

  const unmount = (): void => {
    if (root) {
      act(() => {
        root?.unmount();
      });
    }
    container?.remove();
    root = null;
    container = null;
  };

  afterEach(unmount);

  function renderEl(el: ReactElement): HTMLDivElement {
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
    act(() => {
      root?.render(el);
    });
    return container;
  }

  it('opens on right-click and switches tool kind & modifier op while short click keeps active kind', () => {
    const onSelectIdle = vi.fn();
    const onChangeKind = vi.fn();
    const onChangeOp = vi.fn();
    const host = renderEl(
      <RightRail
        uiMode="sketch"
        activeToolId={null}
        snapEnabled
        snapMenuOpen={false}
        showMenuOpen={false}
        settingsMenuOpen={false}
        canUndo={false}
        canRedo={false}
        selectToolKind="lasso"
        selectModifierOp="replace"
        onSelectIdle={onSelectIdle}
        onSelectTool={vi.fn()}
        onToggleSnapMenu={vi.fn()}
        onToggleShowMenu={vi.fn()}
        onUndo={vi.fn()}
        onRedo={vi.fn()}
        onToggleSettingsMenu={vi.fn()}
        onChangeSelectToolKind={onChangeKind}
        onChangeSelectModifierOp={onChangeOp}
      />,
    );

    const selectBtn = findByTestId(host, 'rail-select') as HTMLButtonElement;
    expect(selectBtn.textContent).toContain('Lasso');

    act(() => {
      selectBtn.click();
    });
    expect(onSelectIdle).toHaveBeenCalledTimes(1);
    expect(onChangeKind).not.toHaveBeenCalled();

    act(() => {
      selectBtn.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true }));
    });
    const popup = findByTestId(host, 'select-tool-popup') as HTMLElement;
    expect(popup).not.toBeNull();
    expect(popup.textContent).not.toContain('SELECT TOOL');
    const lassoSvg = findByTestId(host, 'select-tool-lasso')?.firstElementChild?.firstElementChild;
    const circleSvg = findByTestId(host, 'select-tool-circle')?.firstElementChild
      ?.firstElementChild;
    expect(lassoSvg?.getAttribute('d')).toBeTruthy();
    expect(lassoSvg?.getAttribute('d')).not.toBe(circleSvg?.getAttribute('d'));

    act(() => {
      (findByTestId(host, 'select-op-add') as HTMLButtonElement).click();
    });
    expect(onChangeOp).toHaveBeenCalledWith('add');

    act(() => {
      (findByTestId(host, 'select-tool-paint') as HTMLButtonElement).click();
    });
    expect(onChangeKind).toHaveBeenCalledWith('paint');
    expect(findByTestId(host, 'select-tool-popup')).toBeNull();
  });
});
