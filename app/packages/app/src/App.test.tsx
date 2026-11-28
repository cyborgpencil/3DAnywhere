// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { App } from './App';
import {
  createPwaUpdateController,
  type RegisterSwCallbacks,
  type RegisterSwFn,
} from './pwaUpdate';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

function findByTestId(root: Element, testId: string): HTMLElement | null {
  for (const child of Array.from(root.children)) {
    if (child instanceof HTMLElement) {
      if (child.getAttribute('data-testid') === testId) {
        return child;
      }
      const nested = findByTestId(child, testId);
      if (nested) {
        return nested;
      }
    }
  }
  return null;
}

describe('App shell and update prompt', () => {
  let container: HTMLDivElement | null = null;
  let root: Root | null = null;

  afterEach(() => {
    if (root) {
      act(() => {
        root?.unmount();
      });
    }
    container?.remove();
    root = null;
    container = null;
  });

  function mountApp(saveImpl?: () => Promise<void>) {
    let callbacks: RegisterSwCallbacks | undefined;
    const updateSw = vi.fn<() => Promise<void>>().mockResolvedValue(undefined);
    const registerSW = vi.fn<RegisterSwFn>((options) => {
      callbacks = options;
      return updateSw;
    });
    const saveBeforeReload = vi.fn<() => Promise<void>>(saveImpl ?? (() => Promise.resolve()));
    const reload = vi.fn<() => void>();
    const controller = createPwaUpdateController({ registerSW, saveBeforeReload, reload });

    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
    act(() => {
      root?.render(<App controller={controller} />);
    });

    return {
      rootEl: container,
      saveBeforeReload,
      updateSw,
      reload,
      callbacks: () => {
        if (!callbacks) {
          throw new Error('registerSW was not called');
        }
        return callbacks;
      },
    };
  }

  it('renders the full-screen canvas shell with no update prompt initially', () => {
    const h = mountApp();
    expect(findByTestId(h.rootEl, 'app-shell')).not.toBeNull();
    expect(findByTestId(h.rootEl, 'app-canvas')).not.toBeNull();
    expect(findByTestId(h.rootEl, 'update-prompt')).toBeNull();
  });

  it('shows Update available when an update arrives and lets the user dismiss it', () => {
    const h = mountApp();
    act(() => {
      h.callbacks().onNeedRefresh?.();
    });

    const prompt = findByTestId(h.rootEl, 'update-prompt');
    expect(prompt).not.toBeNull();
    expect(prompt?.textContent).toContain('Update available');

    const dismissBtn = findByTestId(h.rootEl, 'update-prompt-dismiss');
    expect(dismissBtn).toBeInstanceOf(HTMLButtonElement);
    act(() => {
      dismissBtn?.click();
    });

    expect(findByTestId(h.rootEl, 'update-prompt')).toBeNull();
    expect(h.saveBeforeReload).not.toHaveBeenCalled();
    expect(h.reload).not.toHaveBeenCalled();
  });

  it('shows Saving state while saving and reloads only after update activates', async () => {
    let resolveSave!: () => void;
    const h = mountApp(
      () =>
        new Promise<void>((resolve) => {
          resolveSave = resolve;
        }),
    );

    act(() => {
      h.callbacks().onNeedRefresh?.();
    });

    const acceptBtn = findByTestId(h.rootEl, 'update-prompt-accept') as HTMLButtonElement;
    act(() => {
      acceptBtn.click();
    });

    expect(acceptBtn.textContent).toBe('Saving…');
    expect(acceptBtn.disabled).toBe(true);
    expect((findByTestId(h.rootEl, 'update-prompt-dismiss') as HTMLButtonElement).disabled).toBe(
      true,
    );
    expect(h.reload).not.toHaveBeenCalled();

    await act(async () => {
      resolveSave();
      await Promise.resolve();
    });

    expect(h.updateSw).toHaveBeenCalledWith(true);
    expect(h.reload).not.toHaveBeenCalled();

    act(() => {
      h.callbacks().onNeedReload?.();
    });
    expect(h.reload).toHaveBeenCalledTimes(1);
  });

  it('renders an alert when saving fails and does not reload', async () => {
    const h = mountApp(() => Promise.reject(new Error('save failed')));
    act(() => {
      h.callbacks().onNeedRefresh?.();
    });

    const acceptBtn = findByTestId(h.rootEl, 'update-prompt-accept') as HTMLButtonElement;
    await act(async () => {
      acceptBtn.click();
      await Promise.resolve();
    });

    const errorEl = findByTestId(h.rootEl, 'update-prompt-error');
    expect(errorEl).not.toBeNull();
    expect(errorEl?.getAttribute('role')).toBe('alert');
    expect(h.reload).not.toHaveBeenCalled();
  });

  it('omits the test harness hook by default and exposes it when enableTestHarness is true', () => {
    const prod = mountApp();
    expect(findByTestId(prod.rootEl, 'test-document-state')).toBeNull();
    window.dispatchEvent(new CustomEvent('3da:test-command', { detail: { type: 'reset' } }));
    expect(findByTestId(prod.rootEl, 'test-document-state')).toBeNull();

    act(() => {
      root?.unmount();
    });
    container?.remove();
    root = null;
    container = null;

    const registerSW = vi.fn<RegisterSwFn>(() =>
      vi.fn<() => Promise<void>>().mockResolvedValue(undefined),
    );
    const controller = createPwaUpdateController({
      registerSW,
      saveBeforeReload: vi.fn<() => Promise<void>>(() => Promise.resolve()),
      reload: vi.fn<() => void>(),
    });

    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
    act(() => {
      root?.render(<App controller={controller} enableTestHarness />);
    });

    const docEl = findByTestId(container, 'test-document-state');
    expect(docEl).not.toBeNull();

    act(() => {
      window.dispatchEvent(
        new CustomEvent('3da:test-command', {
          detail: { type: 'reset', deterministicIds: true, withActiveSketch: true },
        }),
      );
      window.dispatchEvent(
        new CustomEvent('3da:test-command', {
          detail: { type: 'activateTool', toolId: 'test.point-placer' },
        }),
      );
    });

    const parsedDoc = JSON.parse(docEl?.textContent ?? '{}') as {
      activeSketchId?: string | null;
    };
    expect(parsedDoc.activeSketchId).toBe('id-7');
    const harnessEl = findByTestId(container, 'test-harness-state');
    const parsedHarness = JSON.parse(harnessEl?.textContent ?? '{}') as {
      tool?: { activeToolId?: string | null };
    };
    expect(parsedHarness.tool?.activeToolId).toBe('test.point-placer');
  });
});
