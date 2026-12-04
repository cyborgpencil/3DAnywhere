// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createMemoryProjectStorage } from '@3da/io';
import { MENU_TRANSPARENCY_KEY } from '@3da/ui';
import { App } from './App';
import { findByTestId } from './appTestChecks';
import { loadLazyPanels } from './panels/panelsLoader';
import { createPwaUpdateController, type RegisterSwFn } from './pwaUpdate';
import { createAppRuntime } from './runtime';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

async function flushMicrotasks(): Promise<void> {
  await act(async () => {
    await Promise.resolve();
    await Promise.resolve();
    await Promise.resolve();
  });
}

function setRangeValue(input: HTMLInputElement, value: string): void {
  const descriptor = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value');
  descriptor?.set?.call(input, value);
  input.dispatchEvent(new Event('input', { bubbles: true }));
  input.dispatchEvent(new Event('change', { bubbles: true }));
}

describe('App menu transparency persistence and live update', () => {
  let container: HTMLDivElement | null = null;
  let root: Root | null = null;

  const unmountApp = (): void => {
    if (root) {
      act(() => {
        root?.unmount();
      });
    }
    container?.remove();
    root = null;
    container = null;
    localStorage.removeItem(MENU_TRANSPARENCY_KEY);
  };

  afterEach(unmountApp);

  function mountApp(): HTMLDivElement {
    const registerSW = vi.fn<RegisterSwFn>(() =>
      vi.fn<() => Promise<void>>().mockResolvedValue(undefined),
    );
    const controller = createPwaUpdateController({
      registerSW,
      saveBeforeReload: vi.fn<() => Promise<void>>(() => Promise.resolve()),
      reload: vi.fn<() => void>(),
    });
    const runtime = createAppRuntime({ storage: createMemoryProjectStorage() });
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
    act(() => {
      root?.render(<App controller={controller} runtime={runtime} />);
    });
    return container;
  }

  it('restores saved transparency, updates --menu-opacity live, resets to 20, and clamps bad stored values', async () => {
    localStorage.setItem(MENU_TRANSPARENCY_KEY, '32');
    const rootEl = mountApp();
    await flushMicrotasks();

    const shell = findByTestId(rootEl, 'app-shell') as HTMLElement;
    expect(shell.style.getPropertyValue('--menu-opacity')).toBe('0.68');

    act(() => {
      (findByTestId(rootEl, 'rail-settings') as HTMLButtonElement).click();
    });
    await act(async () => {
      await loadLazyPanels();
      await Promise.resolve();
    });

    const slider = findByTestId(rootEl, 'settings-menu-transparency') as HTMLInputElement;
    const valueLabel = findByTestId(rootEl, 'settings-menu-transparency-value');
    expect(slider.value).toBe('32');
    expect(valueLabel?.textContent).toBe('32%');

    act(() => {
      setRangeValue(slider, '10');
    });
    expect(shell.style.getPropertyValue('--menu-opacity')).toBe('0.9');
    expect(slider.value).toBe('10');
    expect(valueLabel?.textContent).toBe('10%');
    expect(localStorage.getItem(MENU_TRANSPARENCY_KEY)).toBe('10');

    act(() => {
      (findByTestId(rootEl, 'settings-menu-transparency-reset') as HTMLButtonElement).click();
    });
    expect(shell.style.getPropertyValue('--menu-opacity')).toBe('0.8');
    expect(slider.value).toBe('20');
    expect(valueLabel?.textContent).toBe('20%');
    expect(localStorage.getItem(MENU_TRANSPARENCY_KEY)).toBe('20');

    unmountApp();

    localStorage.setItem(MENU_TRANSPARENCY_KEY, 'bad');
    const rootEl2 = mountApp();
    await flushMicrotasks();
    const shell2 = findByTestId(rootEl2, 'app-shell') as HTMLElement;
    expect(shell2.style.getPropertyValue('--menu-opacity')).toBe('0.8');
  });
});
