// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { resetFeatureFlags, setFeatureFlagOverride } from '@3da/core';
import { AboutDialog } from '../files/AboutDialog';
import { AppShell } from '../shell/AppShell';
import { UpdatePrompt } from '../shell/UpdatePrompt';
import { SettingsMenu } from './SettingsMenu';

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

function setRangeValue(input: HTMLInputElement, value: string): void {
  const descriptor = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value');
  descriptor?.set?.call(input, value);
  input.dispatchEvent(new Event('input', { bubbles: true }));
  input.dispatchEvent(new Event('change', { bubbles: true }));
}

describe('SettingsMenu Appearance and AppShell --menu-opacity', () => {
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

  afterEach(() => {
    resetFeatureFlags();
    unmount();
  });

  function renderIntoRoot(element: React.ReactElement): HTMLDivElement {
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
    act(() => {
      root?.render(element);
    });
    return container;
  }

  it('sets --menu-opacity on AppShell from default and updated menuTransparency', () => {
    const el = renderIntoRoot(<AppShell />);
    const shell = findByTestId(el, 'app-shell') as HTMLElement;
    expect(shell.style.getPropertyValue('--menu-opacity')).toBe('0.8');

    act(() => {
      root?.render(<AppShell menuTransparency={0} />);
    });
    expect(shell.style.getPropertyValue('--menu-opacity')).toBe('1');

    act(() => {
      root?.render(<AppShell menuTransparency={35} />);
    });
    expect(shell.style.getPropertyValue('--menu-opacity')).toBe('0.65');

    act(() => {
      root?.render(<AppShell menuTransparency={40} />);
    });
    expect(shell.style.getPropertyValue('--menu-opacity')).toBe('0.6');
  });

  it('renders Appearance slider and reset button under APP and handles changes', () => {
    const onChange = vi.fn<(percent: number) => void>();
    const el = renderIntoRoot(
      <SettingsMenu
        onCommandSearch={vi.fn()}
        onAbout={vi.fn()}
        menuTransparency={20}
        onChangeMenuTransparency={onChange}
      />,
    );

    const slider = findByTestId(el, 'settings-menu-transparency') as HTMLInputElement;
    const valueLabel = findByTestId(el, 'settings-menu-transparency-value');
    const resetBtn = findByTestId(el, 'settings-menu-transparency-reset') as HTMLButtonElement;

    expect(slider.type).toBe('range');
    expect(slider.min).toBe('0');
    expect(slider.max).toBe('40');
    expect(slider.step).toBe('1');
    expect(slider.value).toBe('20');
    expect(valueLabel?.textContent).toBe('20%');
    expect(resetBtn.textContent).toBe('Reset to default');

    act(() => {
      setRangeValue(slider, '34');
    });
    expect(onChange).toHaveBeenCalledWith(34);

    act(() => {
      resetBtn.click();
    });
    expect(onChange).toHaveBeenCalledWith(20);
  });

  it('does not swallow arrow, Home, or End keys on the range slider while keeping menu arrow navigation', () => {
    const el = renderIntoRoot(
      <SettingsMenu
        onNewProject={vi.fn()}
        onCommandSearch={vi.fn()}
        onAbout={vi.fn()}
        menuTransparency={20}
        onChangeMenuTransparency={vi.fn()}
      />,
    );

    const slider = findByTestId(el, 'settings-menu-transparency') as HTMLInputElement;
    act(() => {
      slider.focus();
    });
    expect(document.activeElement).toBe(slider);

    for (const key of ['ArrowRight', 'ArrowLeft', 'ArrowUp', 'ArrowDown', 'Home', 'End']) {
      const ev = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true });
      act(() => {
        slider.dispatchEvent(ev);
      });
      expect(ev.defaultPrevented).toBe(false);
      expect(document.activeElement).toBe(slider);
    }

    const cmdBtn = findByTestId(el, 'settings-command-search') as HTMLButtonElement;
    const aboutBtn = findByTestId(el, 'settings-about') as HTMLButtonElement;
    act(() => {
      cmdBtn.focus();
    });
    expect(document.activeElement).toBe(cmdBtn);

    const arrowDown = new KeyboardEvent('keydown', {
      key: 'ArrowDown',
      bubbles: true,
      cancelable: true,
    });
    act(() => {
      cmdBtn.dispatchEvent(arrowDown);
    });
    expect(arrowDown.defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(aboutBtn);
  });

  it('renders Show grid toggle and calls handler', () => {
    const onToggle = vi.fn();
    const el = renderIntoRoot(
      <SettingsMenu
        onCommandSearch={vi.fn()}
        onAbout={vi.fn()}
        showLockedViewGrid
        onToggleLockedViewGrid={onToggle}
      />,
    );
    const toggle = findByTestId(el, 'settings-locked-view-grid') as HTMLButtonElement;
    expect(toggle.textContent).toContain('Show grid');
    expect(toggle.textContent).toContain('ON');
    act(() => {
      toggle.click();
    });
    expect(onToggle).toHaveBeenCalledTimes(1);
  });

  it('closes when clicking Diagnostics, About, or Command search while keeping toggles open', () => {
    const onClose = vi.fn();
    const onDiagnostics = vi.fn();
    const onAbout = vi.fn();
    const onCommandSearch = vi.fn();
    const onToggleGrid = vi.fn();
    const el = renderIntoRoot(
      <SettingsMenu
        onClose={onClose}
        onDiagnostics={onDiagnostics}
        onAbout={onAbout}
        onCommandSearch={onCommandSearch}
        showLockedViewGrid
        onToggleLockedViewGrid={onToggleGrid}
      />,
    );

    act(() => {
      (findByTestId(el, 'settings-locked-view-grid') as HTMLButtonElement).click();
    });
    expect(onToggleGrid).toHaveBeenCalledTimes(1);
    expect(onClose).not.toHaveBeenCalled();

    act(() => {
      (findByTestId(el, 'settings-diagnostics') as HTMLButtonElement).click();
    });
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(onDiagnostics).toHaveBeenCalledTimes(1);

    act(() => {
      (findByTestId(el, 'settings-about') as HTMLButtonElement).click();
      (findByTestId(el, 'settings-command-search') as HTMLButtonElement).click();
    });
    expect(onClose).toHaveBeenCalledTimes(3);
    expect(onAbout).toHaveBeenCalledTimes(1);
    expect(onCommandSearch).toHaveBeenCalledTimes(1);
  });

  it('gates Storage & diagnostics behind storageDiagnosticsPanel flag and renders set-03 About/Update labels', () => {
    const onStorageDiagnostics = vi.fn();
    const elOff = renderIntoRoot(
      <SettingsMenu
        onCommandSearch={vi.fn()}
        onAbout={vi.fn()}
        onStorageDiagnostics={onStorageDiagnostics}
        storageUsageTag="14.2 MB"
      />,
    );
    expect(findByTestId(elOff, 'settings-storage-diagnostics')).toBeNull();
    unmount();

    setFeatureFlagOverride('storageDiagnosticsPanel', true);
    const onClose = vi.fn();
    const elOn = renderIntoRoot(
      <SettingsMenu
        onClose={onClose}
        onCommandSearch={vi.fn()}
        onAbout={vi.fn()}
        onStorageDiagnostics={onStorageDiagnostics}
        storageUsageTag="14.2 MB"
      />,
    );
    const storageItem = findByTestId(elOn, 'settings-storage-diagnostics') as HTMLButtonElement;
    expect(storageItem).not.toBeNull();
    expect(storageItem.textContent).toContain('Storage & diagnostics…');
    expect(storageItem.textContent).toContain('14.2 MB');
    act(() => {
      storageItem.click();
    });
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(onStorageDiagnostics).toHaveBeenCalledTimes(1);
    unmount();

    const onAccept = vi.fn();
    const onDismiss = vi.fn();
    const elSet03 = renderIntoRoot(
      <>
        <AboutDialog visible appVersion="0.1.0" onClose={vi.fn()} />
        <UpdatePrompt
          visible
          isApplying={false}
          errorMessage={null}
          onAccept={onAccept}
          onDismiss={onDismiss}
        />
      </>,
    );
    expect(findByTestId(elSet03, 'about-dialog')?.textContent).toContain('About 3DAnywhere');
    expect(findByTestId(elSet03, 'about-dialog')?.textContent).toContain('LGPL-2.1');
    expect(findByTestId(elSet03, 'update-prompt-accept')?.textContent).toBe('Save & update');
    expect(findByTestId(elSet03, 'update-prompt-dismiss')?.textContent).toBe('Later');
  });
});
