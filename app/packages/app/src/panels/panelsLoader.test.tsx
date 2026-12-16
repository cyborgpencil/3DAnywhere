// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { IdlePreloadHost } from '../world/worldViewLoader';
import { LazyCommandSearch } from './LazyPanels';
import {
  createPanelsLoader,
  getLoadedLazyPanels,
  loadLazyPanels,
  schedulePanelsPreload,
  type LazyPanelsModule,
} from './panelsLoader';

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

describe('panelsLoader and LazyPanels', () => {
  let container: HTMLDivElement | null = null;
  let root: Root | null = null;

  afterEach(() => {
    vi.useRealTimers();
    if (root) {
      act(() => {
        root?.unmount();
      });
    }
    container?.remove();
    root = null;
    container = null;
  });

  it('caches the dynamic import promise and clears it on failure for retry', async () => {
    const fakeMod = { CommandSearch: vi.fn() } as unknown as LazyPanelsModule;
    let resolveLoad!: (mod: LazyPanelsModule) => void;
    const pendingImporter = vi.fn(
      () =>
        new Promise<LazyPanelsModule>((resolve) => {
          resolveLoad = resolve;
        }),
    );

    const cached = createPanelsLoader(pendingImporter);
    expect(cached.getLoaded()).toBeNull();
    const p1 = cached.load();
    const p2 = cached.load();
    expect(p1).toBe(p2);
    expect(pendingImporter).toHaveBeenCalledTimes(1);
    resolveLoad(fakeMod);
    expect(await p1).toBe(fakeMod);
    expect(cached.getLoaded()).toBe(fakeMod);

    const retryImporter = vi
      .fn<() => Promise<LazyPanelsModule>>()
      .mockRejectedValueOnce(new Error('chunk failed'))
      .mockResolvedValueOnce(fakeMod);
    const retrier = createPanelsLoader(retryImporter);
    await expect(retrier.load()).rejects.toThrow('chunk failed');
    expect(retrier.getLoaded()).toBeNull();
    await expect(retrier.load()).resolves.toBe(fakeMod);
    expect(retrier.getLoaded()).toBe(fakeMod);
    expect(retryImporter).toHaveBeenCalledTimes(2);
  });

  it('schedules idle preload via requestIdleCallback with cleanup', () => {
    vi.useFakeTimers();
    const preload = vi.fn<() => Promise<unknown>>(() => Promise.resolve());
    const idleCallbacks: Array<() => void> = [];
    const requestIdleCallback = vi.fn((cb: () => void) => {
      idleCallbacks.push(cb);
      return 7;
    });
    const cancelIdleCallback = vi.fn();
    const host: IdlePreloadHost = { requestIdleCallback, cancelIdleCallback };

    const cancelTimer = schedulePanelsPreload(preload, 1200, host);
    vi.advanceTimersByTime(600);
    cancelTimer();
    vi.advanceTimersByTime(1000);
    expect(requestIdleCallback).not.toHaveBeenCalled();

    const cancelIdle = schedulePanelsPreload(preload, 1200, host);
    vi.advanceTimersByTime(1200);
    expect(requestIdleCallback).toHaveBeenCalledTimes(1);
    idleCallbacks[0]?.();
    expect(preload).toHaveBeenCalledTimes(1);
    cancelIdle();
  });

  it('renders LazyCommandSearch cold through Suspense with autofocus, then synchronously warm', async () => {
    expect(getLoadedLazyPanels()).toBeNull();
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);

    act(() => {
      root?.render(
        <LazyCommandSearch
          commands={[{ id: 'view.fitAll', label: 'Fit all', shortcut: 'F' }]}
          onRun={vi.fn()}
          onClose={vi.fn()}
        />,
      );
    });

    await act(async () => {
      await loadLazyPanels();
      await Promise.resolve();
    });

    const inputCold = findByTestId(container, 'command-search-input');
    expect(findByTestId(container, 'command-search')).not.toBeNull();
    expect(inputCold).not.toBeNull();
    expect(document.activeElement).toBe(inputCold);
    expect(getLoadedLazyPanels()).not.toBeNull();

    act(() => {
      root?.unmount();
    });
    root = createRoot(container);
    act(() => {
      root?.render(
        <LazyCommandSearch
          commands={[{ id: 'view.fitAll', label: 'Fit all', shortcut: 'F' }]}
          onRun={vi.fn()}
          onClose={vi.fn()}
        />,
      );
    });
    const inputWarm = findByTestId(container, 'command-search-input');
    expect(findByTestId(container, 'command-search')).not.toBeNull();
    expect(document.activeElement).toBe(inputWarm);
  }, 15_000);

  it('loads and caches all moved panels from the real lazyPanelsFeature module', async () => {
    const p1 = loadLazyPanels();
    const p2 = loadLazyPanels();
    expect(p1).toBe(p2);

    const mod = await p1;
    expect(getLoadedLazyPanels()).toBe(mod);
    expect(typeof mod.CommandSearch).toBe('function');
    expect(typeof mod.ShortcutHelp).toBe('function');
    expect(typeof mod.AboutDialog).toBe('function');
    expect(typeof mod.ExtrudePanel).toBe('function');
    expect(typeof mod.MovePanel).toBe('function');
    expect(typeof mod.FeaturesPanel).toBe('function');
    expect(typeof mod.OutlinerPanel).toBe('function');
    expect(typeof mod.OutlinerWorkspacePanel).toBe('function');
    expect(typeof mod.SettingsMenu).toBe('function');
    expect(typeof mod.ShareSheetDialog).toBe('function');
    expect(typeof mod.FilesMenu).toBe('function');
    expect(typeof mod.ShowMenu).toBe('function');
    expect(typeof mod.SnapMenu).toBe('function');
    expect(typeof mod.CanvasContextMenu).toBe('function');
    expect(typeof mod.ToolPopup).toBe('function');
    expect(typeof mod.NumberPad).toBe('function');
  });
});
