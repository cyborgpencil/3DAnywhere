// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createDocument, renameProjectCommand } from '@3da/core';
import {
  createMemoryFileBackend,
  createMemoryIndexBackend,
  createMemoryProjectStorage,
  createMemoryStoragePersistence,
  createProjectStorage,
  type ProjectStorage,
} from '@3da/io';
import { App } from './App';
import {
  createPwaUpdateController,
  type RegisterSwCallbacks,
  type RegisterSwFn,
} from './pwaUpdate';
import { createAppRuntime } from './runtime';
import { canShrinkOnEmptyTap } from './sketchViewModel';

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

async function flushMicrotasks(): Promise<void> {
  await act(async () => {
    await Promise.resolve();
    await Promise.resolve();
    await Promise.resolve();
  });
}

describe('App shell, storage recovery, and update prompt', () => {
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

  function mountApp(options?: {
    readonly saveImpl?: () => Promise<void>;
    readonly storage?: ProjectStorage;
    readonly useRuntimeSaveBeforeReload?: boolean;
  }) {
    let callbacks: RegisterSwCallbacks | undefined;
    const updateSw = vi.fn<() => Promise<void>>().mockResolvedValue(undefined);
    const registerSW = vi.fn<RegisterSwFn>((opts) => {
      callbacks = opts;
      return updateSw;
    });
    const runtime = createAppRuntime({
      storage: options?.storage ?? createMemoryProjectStorage(),
    });
    const saveBeforeReload = vi.fn<() => Promise<void>>(
      options?.useRuntimeSaveBeforeReload
        ? () => runtime.launch.saveBeforeReload()
        : (options?.saveImpl ?? (() => Promise.resolve())),
    );
    const reload = vi.fn<() => void>();
    const controller = createPwaUpdateController({ registerSW, saveBeforeReload, reload });

    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
    act(() => {
      root?.render(<App controller={controller} runtime={runtime} />);
    });

    return {
      rootEl: container,
      runtime,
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

  it('renders the full-screen canvas shell with no prompts on first launch and requests persist', async () => {
    const persistence = createMemoryStoragePersistence();
    const storage = createMemoryProjectStorage({ persistence });
    const h = mountApp({ storage });
    await flushMicrotasks();

    expect(findByTestId(h.rootEl, 'app-shell')).not.toBeNull();
    expect(findByTestId(h.rootEl, 'app-canvas')).not.toBeNull();
    expect(findByTestId(h.rootEl, 'update-prompt')).toBeNull();
    expect(findByTestId(h.rootEl, 'recovery-prompt')).toBeNull();
    expect(persistence.getRequestCount()).toBe(1);
  });

  it('shows Update available when an update arrives and lets the user dismiss it', async () => {
    const h = mountApp();
    await flushMicrotasks();
    act(() => {
      h.callbacks().onNeedRefresh?.();
    });

    const prompt = findByTestId(h.rootEl, 'update-prompt');
    expect(prompt).not.toBeNull();
    expect(prompt?.textContent).toContain('Update available');

    const dismissBtn = findByTestId(h.rootEl, 'update-prompt-dismiss');
    expect(dismissBtn).toBeInstanceOf(HTMLButtonElement);
    act(() => {
      if (dismissBtn instanceof HTMLElement) {
        dismissBtn.click();
      }
    });

    expect(findByTestId(h.rootEl, 'update-prompt')).toBeNull();
    expect(h.saveBeforeReload).not.toHaveBeenCalled();
    expect(h.reload).not.toHaveBeenCalled();
  });

  it('shows Saving state while saving and reloads only after update activates', async () => {
    let resolveSave!: () => void;
    const h = mountApp({
      saveImpl: () =>
        new Promise<void>((resolve) => {
          resolveSave = resolve;
        }),
    });
    await flushMicrotasks();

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
    const h = mountApp({ saveImpl: () => Promise.reject(new Error('save failed')) });
    await flushMicrotasks();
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

  it('shows Restore / Discard prompt when a newer snapshot exists and handles Restore and Discard', async () => {
    const files = createMemoryFileBackend();
    const index = createMemoryIndexBackend();
    const persistence = createMemoryStoragePersistence();
    const baseDoc = createDocument({ name: 'Saved Bracket' });
    const seedStorage = createProjectStorage({ files, index, persistence });
    await seedStorage.saveProject(baseDoc);
    await seedStorage.writeSnapshot(
      { ...baseDoc, name: 'Recovered Bracket' },
      'visibility-hidden',
      baseDoc,
    );

    const hRestore = mountApp({
      storage: createProjectStorage({ files, index, persistence }),
    });
    await flushMicrotasks();

    const prompt = findByTestId(hRestore.rootEl, 'recovery-prompt');
    expect(prompt).not.toBeNull();
    expect(prompt?.textContent).toContain('Saved Bracket');
    expect(hRestore.runtime.store.getDocument().name).toBe('Saved Bracket');

    const restoreBtn = findByTestId(
      hRestore.rootEl,
      'recovery-prompt-restore',
    ) as HTMLButtonElement;
    await act(async () => {
      restoreBtn.click();
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(findByTestId(hRestore.rootEl, 'recovery-prompt')).toBeNull();
    expect(hRestore.runtime.store.getDocument().name).toBe('Recovered Bracket');

    // Unmount and verify Discard flow on a fresh planted snapshot.
    act(() => {
      root?.unmount();
    });
    container?.remove();
    root = null;
    container = null;

    const files2 = createMemoryFileBackend();
    const index2 = createMemoryIndexBackend();
    const storage2 = createProjectStorage({
      files: files2,
      index: index2,
      persistence: createMemoryStoragePersistence(),
    });
    await storage2.saveProject(baseDoc);
    await storage2.writeSnapshot(
      { ...baseDoc, name: 'Discarded Bracket' },
      'visibility-hidden',
      baseDoc,
    );

    const hDiscard = mountApp({ storage: storage2 });
    await flushMicrotasks();
    expect(findByTestId(hDiscard.rootEl, 'recovery-prompt')).not.toBeNull();

    const discardBtn = findByTestId(
      hDiscard.rootEl,
      'recovery-prompt-discard',
    ) as HTMLButtonElement;
    await act(async () => {
      discardBtn.click();
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(findByTestId(hDiscard.rootEl, 'recovery-prompt')).toBeNull();
    expect(hDiscard.runtime.store.getDocument().name).toBe('Saved Bracket');
  });

  it('persists current document on Save & reload and surfaces storage-full banner on quota error', async () => {
    const files = createMemoryFileBackend();
    const storage = createMemoryProjectStorage({ files });
    const h = mountApp({ storage, useRuntimeSaveBeforeReload: true });
    await flushMicrotasks();

    act(() => {
      h.runtime.store.dispatch(renameProjectCommand('Before Update Reload'));
      h.callbacks().onNeedRefresh?.();
    });

    const acceptBtn = findByTestId(h.rootEl, 'update-prompt-accept') as HTMLButtonElement;
    await act(async () => {
      acceptBtn.click();
      await Promise.resolve();
      await Promise.resolve();
    });

    const saved = await storage.loadProject(h.runtime.store.getDocument().id);
    expect(saved?.document.name).toBe('Before Update Reload');
    expect(h.updateSw).toHaveBeenCalledWith(true);

    // Now simulate quota exceeded during a second Save & reload attempt.
    files.setQuotaExceeded(true);
    act(() => {
      h.callbacks().onNeedRefresh?.();
    });
    await act(async () => {
      (findByTestId(h.rootEl, 'update-prompt-accept') as HTMLButtonElement).click();
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(findByTestId(h.rootEl, 'storage-full-banner')).not.toBeNull();
    expect(findByTestId(h.rootEl, 'update-prompt-error')).not.toBeNull();
    expect(h.reload).not.toHaveBeenCalled();

    act(() => {
      (findByTestId(h.rootEl, 'storage-full-dismiss') as HTMLButtonElement).click();
    });
    expect(findByTestId(h.rootEl, 'storage-full-banner')).toBeNull();
  });

  it('omits the test harness hook by default and exposes it when enableTestHarness is true', async () => {
    const prod = mountApp();
    await flushMicrotasks();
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
    await flushMicrotasks();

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

  it('renders v2 sketch UI on first launch and prompts Apply/Discard when leaving with unapplied work', async () => {
    const h = mountApp();
    await flushMicrotasks();

    const pill = findByTestId(h.rootEl, 'status-pill');
    expect(pill?.textContent).toBe('Untitled · Sketch 1 · Select');
    expect(pill?.lastElementChild?.className).toBe('status-pill__kw');
    expect(pill?.lastElementChild?.textContent).toBe('Select');
    expect(pill?.getAttribute('data-mode')).toBe('sketch');
    expect(findByTestId(h.rootEl, 'axis-triad')).not.toBeNull();
    expect(findByTestId(h.rootEl, 'view-cube-drag-handle')).toBeNull();
    expect(findByTestId(h.rootEl, 'view-cube-sat-top')).toBeNull();
    for (const id of [
      'view-cube-look-at',
      'view-cube-home',
      'view-cube-fit',
      'view-cube-zoom-in',
      'view-cube-iso',
      'view-cube-roll-right',
    ]) {
      expect(findByTestId(h.rootEl, id)).not.toBeNull();
    }
    expect(findByTestId(h.rootEl, 'app-shell')?.getAttribute('data-kernel-status')).toBe('ready');
    expect(findByTestId(h.rootEl, 'snap-active-dot')).not.toBeNull();
    expect(findByTestId(h.rootEl, 'bottom-tabs')).not.toBeNull();
    expect(findByTestId(h.rootEl, 'bottom-files')?.textContent).toContain('Files');
    expect(findByTestId(h.rootEl, 'bottom-files')?.textContent).toContain('Untitled');
    expect(findByTestId(h.rootEl, 'rail-slider-size')).not.toBeNull();
    expect(findByTestId(h.rootEl, 'rail-slider-str')).not.toBeNull();
    expect(findByTestId(h.rootEl, 'rail-pull-left')).not.toBeNull();
    expect(findByTestId(h.rootEl, 'rail-pull-right')).not.toBeNull();

    // Opening Outliner via right pull tab hides the STR slider; closing restores it.
    const pullRight = findByTestId(h.rootEl, 'rail-pull-right') as HTMLButtonElement;
    act(() => {
      pullRight.click();
    });
    expect(findByTestId(h.rootEl, 'outliner-panel')).not.toBeNull();
    expect(findByTestId(h.rootEl, 'rail-slider-str')).toBeNull();
    const closeOutliner = findByTestId(h.rootEl, 'outliner-close') as HTMLButtonElement;
    act(() => {
      closeOutliner.click();
    });
    expect(findByTestId(h.rootEl, 'outliner-panel')).toBeNull();
    expect(findByTestId(h.rootEl, 'rail-slider-str')).not.toBeNull();

    // Switching to Part mode keeps Select active on the right rail and shows Part 1 in the pill.
    const partBtn = findByTestId(h.rootEl, 'mode-part') as HTMLButtonElement;
    act(() => {
      partBtn.click();
    });
    expect(pill?.textContent).toBe('Untitled · Part 1 · Select');
    expect(findByTestId(h.rootEl, 'rail-select')?.getAttribute('aria-pressed')).toBe('true');
    expect(findByTestId(h.rootEl, 'rail-part-extrude')?.hasAttribute('disabled')).toBe(true);

    // Switch back to Sketch mode via bottom tab / mode-sketch (reopens Sketch 1).
    const sketchBtn = findByTestId(h.rootEl, 'mode-sketch') as HTMLButtonElement;
    act(() => {
      sketchBtn.click();
    });

    const rectBtn = findByTestId(h.rootEl, 'rail-tool-sketch.rect') as HTMLButtonElement;
    expect(rectBtn.textContent).toContain('Rectangle');
    act(() => {
      rectBtn.click();
    });
    expect(findByTestId(h.rootEl, 'tool-popup')).not.toBeNull();
    expect(pill?.textContent).toBe('Untitled · Sketch 1 · Rectangle');
    expect(pill?.lastElementChild?.className).toBe('status-pill__kw');
    expect(pill?.lastElementChild?.textContent).toBe('Rectangle');
    expect(findByTestId(h.rootEl, 'rail-select')?.getAttribute('aria-pressed')).toBe('false');

    // Seed unapplied rectangle corner via runtime tool manager, then click Rectangle button to leave.
    act(() => {
      h.runtime.toolManager.setParam('width', 25);
    });
    act(() => {
      rectBtn.click();
    });

    expect(findByTestId(h.rootEl, 'leave-tool-prompt')).not.toBeNull();
    const discardBtn = findByTestId(h.rootEl, 'leave-tool-discard') as HTMLButtonElement;
    act(() => {
      discardBtn.click();
    });
    expect(findByTestId(h.rootEl, 'leave-tool-prompt')).toBeNull();
    expect(findByTestId(h.rootEl, 'tool-popup')).toBeNull();
  });

  it.each([
    {
      name: 'rect rubber band -> false',
      toolId: 'sketch.rect',
      vals: { width: { value: 40, locked: false }, height: { value: 20, locked: false } },
      preview: {
        points: [],
        segments: Array.from({ length: 4 }, () => ({
          startMm: { x: 0, y: 0 },
          endMm: { x: 10, y: 0 },
          dashed: true,
        })),
      },
      expected: false,
    },
    {
      name: 'rect placed -> true',
      toolId: 'sketch.rect',
      vals: { width: { value: 40, locked: false }, height: { value: 20, locked: false } },
      preview: {
        points: [],
        segments: Array.from({ length: 4 }, () => ({
          startMm: { x: 0, y: 0 },
          endMm: { x: 10, y: 0 },
          dashed: false,
        })),
      },
      expected: true,
    },
    {
      name: 'line open -> false',
      toolId: 'sketch.line',
      vals: {},
      preview: {
        points: [],
        segments: [{ startMm: { x: 0, y: 0 }, endMm: { x: 10, y: 0 }, dashed: false }],
      },
      expected: false,
    },
    {
      name: 'line closed -> true',
      toolId: 'sketch.line',
      vals: {},
      preview: {
        points: [],
        segments: [{ startMm: { x: 0, y: 0 }, endMm: { x: 10, y: 0 }, dashed: false }],
        closedPolygonMm: [{ x: 0, y: 0 }],
      },
      expected: true,
    },
    {
      name: 'circle dashed -> false',
      toolId: 'sketch.circle',
      vals: { diameter: { value: 20, locked: false } },
      preview: {
        points: [],
        segments: [],
        circles: [{ centerMm: { x: 0, y: 0 }, diameterMm: 20, dashed: true }],
      },
      expected: false,
    },
    {
      name: 'circle placed -> true',
      toolId: 'sketch.circle',
      vals: { diameter: { value: 20, locked: false } },
      preview: {
        points: [],
        segments: [],
        circles: [{ centerMm: { x: 0, y: 0 }, diameterMm: 20, dashed: false }],
      },
      expected: true,
    },
    {
      name: 'null preview -> false',
      toolId: 'sketch.circle',
      vals: {},
      preview: null,
      expected: false,
    },
  ])('canShrinkOnEmptyTap ($name)', ({ toolId, vals, preview, expected }) => {
    expect(canShrinkOnEmptyTap(toolId, vals, preview as never)).toBe(expected);
  });
});
