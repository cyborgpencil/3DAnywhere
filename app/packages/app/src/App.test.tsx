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
  handleDialogClosedFieldKeyDown,
  handleDialogContainerKeyDown,
  handleDialogFieldKeyDown,
} from '@3da/ui';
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

  const unmountApp = (): void => {
    if (root) {
      act(() => {
        root?.unmount();
      });
    }
    container?.remove();
    root = null;
    container = null;
  };

  afterEach(unmountApp);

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

  it('handles launch/persist, updates, recovery, quota errors, test hook, v2 UI, and empty-tap pill shrink', async () => {
    // 1. First launch renders canvas shell and requests persist once
    const persistence = createMemoryStoragePersistence();
    const storage = createMemoryProjectStorage({ persistence });
    const h1 = mountApp({ storage });
    await flushMicrotasks();

    expect(findByTestId(h1.rootEl, 'app-shell')).not.toBeNull();
    expect(findByTestId(h1.rootEl, 'app-canvas')).not.toBeNull();
    expect(findByTestId(h1.rootEl, 'update-prompt')).toBeNull();
    expect(findByTestId(h1.rootEl, 'recovery-prompt')).toBeNull();
    expect(persistence.getRequestCount()).toBe(1);
    unmountApp();

    // 2. Update available -> dismiss
    const h2 = mountApp();
    await flushMicrotasks();
    act(() => {
      h2.callbacks().onNeedRefresh?.();
    });
    const prompt2 = findByTestId(h2.rootEl, 'update-prompt');
    expect(prompt2).not.toBeNull();
    expect(prompt2?.textContent).toContain('Update available');
    const dismissBtn = findByTestId(h2.rootEl, 'update-prompt-dismiss');
    expect(dismissBtn).toBeInstanceOf(HTMLButtonElement);
    act(() => {
      if (dismissBtn instanceof HTMLElement) {
        dismissBtn.click();
      }
    });
    expect(findByTestId(h2.rootEl, 'update-prompt')).toBeNull();
    expect(h2.saveBeforeReload).not.toHaveBeenCalled();
    expect(h2.reload).not.toHaveBeenCalled();
    unmountApp();

    // 3. Saving state while saving -> reloads only after activation
    let resolveSave!: () => void;
    const h3 = mountApp({
      saveImpl: () =>
        new Promise<void>((resolve) => {
          resolveSave = resolve;
        }),
    });
    await flushMicrotasks();
    act(() => {
      h3.callbacks().onNeedRefresh?.();
    });
    const acceptBtn3 = findByTestId(h3.rootEl, 'update-prompt-accept') as HTMLButtonElement;
    act(() => {
      acceptBtn3.click();
    });
    expect(acceptBtn3.textContent).toBe('Saving…');
    expect(acceptBtn3.disabled).toBe(true);
    expect((findByTestId(h3.rootEl, 'update-prompt-dismiss') as HTMLButtonElement).disabled).toBe(
      true,
    );
    expect(h3.reload).not.toHaveBeenCalled();
    await act(async () => {
      resolveSave();
      await Promise.resolve();
    });
    expect(h3.updateSw).toHaveBeenCalledWith(true);
    expect(h3.reload).not.toHaveBeenCalled();
    act(() => {
      h3.callbacks().onNeedReload?.();
    });
    expect(h3.reload).toHaveBeenCalledTimes(1);
    unmountApp();

    // 4. Alert on save failure without reload
    const h4 = mountApp({ saveImpl: () => Promise.reject(new Error('save failed')) });
    await flushMicrotasks();
    act(() => {
      h4.callbacks().onNeedRefresh?.();
    });
    await act(async () => {
      (findByTestId(h4.rootEl, 'update-prompt-accept') as HTMLButtonElement).click();
      await Promise.resolve();
    });
    const errorEl4 = findByTestId(h4.rootEl, 'update-prompt-error');
    expect(errorEl4).not.toBeNull();
    expect(errorEl4?.getAttribute('role')).toBe('alert');
    expect(h4.reload).not.toHaveBeenCalled();
    unmountApp();

    // 5. Restore / Discard recovery prompt
    const recFiles = createMemoryFileBackend();
    const recIndex = createMemoryIndexBackend();
    const recPersist = createMemoryStoragePersistence();
    const baseDoc = createDocument({ name: 'Saved Bracket' });
    const seedStorage = createProjectStorage({
      files: recFiles,
      index: recIndex,
      persistence: recPersist,
    });
    await seedStorage.saveProject(baseDoc);
    await seedStorage.writeSnapshot(
      { ...baseDoc, name: 'Recovered Bracket' },
      'visibility-hidden',
      baseDoc,
    );

    const hRestore = mountApp({
      storage: createProjectStorage({ files: recFiles, index: recIndex, persistence: recPersist }),
    });
    await flushMicrotasks();
    const recPrompt = findByTestId(hRestore.rootEl, 'recovery-prompt');
    expect(recPrompt).not.toBeNull();
    expect(recPrompt?.textContent).toContain('Saved Bracket');
    expect(hRestore.runtime.store.getDocument().name).toBe('Saved Bracket');
    await act(async () => {
      (findByTestId(hRestore.rootEl, 'recovery-prompt-restore') as HTMLButtonElement).click();
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(findByTestId(hRestore.rootEl, 'recovery-prompt')).toBeNull();
    expect(hRestore.runtime.store.getDocument().name).toBe('Recovered Bracket');
    unmountApp();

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
    await act(async () => {
      (findByTestId(hDiscard.rootEl, 'recovery-prompt-discard') as HTMLButtonElement).click();
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(findByTestId(hDiscard.rootEl, 'recovery-prompt')).toBeNull();
    expect(hDiscard.runtime.store.getDocument().name).toBe('Saved Bracket');
    unmountApp();

    // 6. Save & reload + storage-full banner on quota error
    const qFiles = createMemoryFileBackend();
    const qStorage = createMemoryProjectStorage({ files: qFiles });
    const h6 = mountApp({ storage: qStorage, useRuntimeSaveBeforeReload: true });
    await flushMicrotasks();
    act(() => {
      h6.runtime.store.dispatch(renameProjectCommand('Before Update Reload'));
      h6.callbacks().onNeedRefresh?.();
    });
    await act(async () => {
      (findByTestId(h6.rootEl, 'update-prompt-accept') as HTMLButtonElement).click();
      await Promise.resolve();
      await Promise.resolve();
    });
    const saved = await qStorage.loadProject(h6.runtime.store.getDocument().id);
    expect(saved?.document.name).toBe('Before Update Reload');
    expect(h6.updateSw).toHaveBeenCalledWith(true);

    qFiles.setQuotaExceeded(true);
    act(() => {
      h6.callbacks().onNeedRefresh?.();
    });
    await act(async () => {
      (findByTestId(h6.rootEl, 'update-prompt-accept') as HTMLButtonElement).click();
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(findByTestId(h6.rootEl, 'storage-full-banner')).not.toBeNull();
    expect(findByTestId(h6.rootEl, 'update-prompt-error')).not.toBeNull();
    expect(h6.reload).not.toHaveBeenCalled();
    act(() => {
      (findByTestId(h6.rootEl, 'storage-full-dismiss') as HTMLButtonElement).click();
    });
    expect(findByTestId(h6.rootEl, 'storage-full-banner')).toBeNull();
    unmountApp();

    // 7. Test harness hook gated by enableTestHarness
    const prod = mountApp();
    await flushMicrotasks();
    expect(findByTestId(prod.rootEl, 'test-document-state')).toBeNull();
    window.dispatchEvent(new CustomEvent('3da:test-command', { detail: { type: 'reset' } }));
    expect(findByTestId(prod.rootEl, 'test-document-state')).toBeNull();
    unmountApp();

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
    unmountApp();

    // 8. v2 sketch UI & Apply/Discard leave prompt
    const h8 = mountApp();
    await flushMicrotasks();
    const pill = findByTestId(h8.rootEl, 'status-pill');
    expect(pill?.textContent).toBe('Untitled · Sketch 1 · Select');
    expect(pill?.lastElementChild?.className).toBe('status-pill__kw');
    expect(pill?.lastElementChild?.textContent).toBe('Select');
    expect(pill?.getAttribute('data-mode')).toBe('sketch');
    expect(findByTestId(h8.rootEl, 'axis-triad')).not.toBeNull();
    expect(findByTestId(h8.rootEl, 'view-cube-drag-handle')).toBeNull();
    expect(findByTestId(h8.rootEl, 'view-cube-sat-top')).toBeNull();
    for (const id of [
      'view-cube-projection',
      'view-cube-ortho',
      'view-cube-persp',
      'view-cube-roll-left',
      'view-cube-roll-right',
      'view-cube-fit',
      'view-cube-look-at',
    ]) {
      expect(findByTestId(h8.rootEl, id)).not.toBeNull();
    }
    for (const removedId of ['view-cube-home', 'view-cube-zoom-in', 'view-cube-iso']) {
      expect(findByTestId(h8.rootEl, removedId)).toBeNull();
    }
    const orthoBtn = findByTestId(h8.rootEl, 'view-cube-ortho') as HTMLButtonElement;
    const perspBtn = findByTestId(h8.rootEl, 'view-cube-persp') as HTMLButtonElement;
    expect(orthoBtn.getAttribute('aria-pressed')).toBe('true');
    expect(perspBtn.getAttribute('aria-pressed')).toBe('false');
    act(() => {
      perspBtn.click();
    });
    expect(h8.runtime.store.getCamera().projection).toBe('perspective');
    expect(perspBtn.getAttribute('aria-pressed')).toBe('true');
    act(() => {
      orthoBtn.click();
    });
    expect(h8.runtime.store.getCamera().projection).toBe('orthographic');
    expect(orthoBtn.getAttribute('aria-pressed')).toBe('true');

    // View-cube lock state: attributes, status pill, per-tab isolation, sketch-entry clear, Persp unlock
    const cubeCard = findByTestId(h8.rootEl, 'view-cube-card');
    expect(cubeCard?.getAttribute('data-view-locked')).toBe('none');
    expect(cubeCard?.getAttribute('data-projection')).toBe('ortho');
    expect(findByTestId(h8.rootEl, 'view-cube-face-top')?.textContent).toBe('TOP');
    expect(findByTestId(h8.rootEl, 'view-cube-face-front')).toBeNull();
    act(() => {
      findByTestId(h8.rootEl, 'view-cube-face-top')?.dispatchEvent(
        new MouseEvent('click', { bubbles: true }),
      );
    });
    expect(cubeCard?.getAttribute('data-view-locked')).toBe('top');
    expect(cubeCard?.getAttribute('data-projection')).toBe('ortho');
    expect(findByTestId(h8.rootEl, 'view-cube-lock-badge')).not.toBeNull();
    expect(pill?.textContent).toBe('Untitled · Top locked · Ortho');
    act(() => {
      perspBtn.click();
    });
    expect(cubeCard?.getAttribute('data-view-locked')).toBe('none');
    expect(cubeCard?.getAttribute('data-projection')).toBe('persp');
    act(() => {
      orthoBtn.click();
    });
    expect(findByTestId(h8.rootEl, 'app-shell')?.getAttribute('data-kernel-status')).toBe('ready');
    expect(findByTestId(h8.rootEl, 'snap-active-dot')).not.toBeNull();
    expect(findByTestId(h8.rootEl, 'bottom-tabs')).not.toBeNull();
    expect(findByTestId(h8.rootEl, 'bottom-files')?.textContent).toContain('Files');
    expect(findByTestId(h8.rootEl, 'bottom-files')?.textContent).toContain('Untitled');
    expect(findByTestId(h8.rootEl, 'rail-slider-size')).not.toBeNull();
    expect(findByTestId(h8.rootEl, 'rail-slider-str')).not.toBeNull();
    expect(findByTestId(h8.rootEl, 'rail-pull-left')).not.toBeNull();
    expect(findByTestId(h8.rootEl, 'rail-pull-right')).not.toBeNull();

    const pullRight = findByTestId(h8.rootEl, 'rail-pull-right') as HTMLButtonElement;
    act(() => {
      pullRight.click();
    });
    expect(findByTestId(h8.rootEl, 'outliner-panel')).not.toBeNull();
    expect(findByTestId(h8.rootEl, 'rail-slider-str')).toBeNull();
    const closeOutliner = findByTestId(h8.rootEl, 'outliner-close') as HTMLButtonElement;
    act(() => {
      closeOutliner.click();
    });
    expect(findByTestId(h8.rootEl, 'outliner-panel')).toBeNull();
    expect(findByTestId(h8.rootEl, 'rail-slider-str')).not.toBeNull();

    const partBtn = findByTestId(h8.rootEl, 'mode-part') as HTMLButtonElement;
    act(() => {
      partBtn.click();
    });
    expect(pill?.textContent).toBe('Untitled · Part 1 · Select');
    expect(cubeCard?.getAttribute('data-view-locked')).toBe('none');
    expect(findByTestId(h8.rootEl, 'view-cube-face-front')?.textContent).toBe('FRONT');
    expect(findByTestId(h8.rootEl, 'view-cube-face-right')?.textContent).toBe('RIGHT');
    expect(findByTestId(h8.rootEl, 'view-cube-face-top')?.textContent).toBe('TOP');
    expect(findByTestId(h8.rootEl, 'view-cube-face-back')).toBeNull();
    act(() => {
      findByTestId(h8.rootEl, 'view-cube-face-top')?.dispatchEvent(
        new MouseEvent('click', { bubbles: true }),
      );
    });
    expect(cubeCard?.getAttribute('data-view-locked')).toBe('top');
    expect(pill?.textContent).toBe('Untitled · Top locked · Ortho');
    expect(findByTestId(h8.rootEl, 'rail-select')?.getAttribute('aria-pressed')).toBe('true');
    expect(findByTestId(h8.rootEl, 'rail-part-extrude')?.hasAttribute('disabled')).toBe(true);

    const sketchBtn = findByTestId(h8.rootEl, 'mode-sketch') as HTMLButtonElement;
    act(() => {
      sketchBtn.click();
    });
    expect(cubeCard?.getAttribute('data-view-locked')).toBe('none');
    act(() => {
      partBtn.click();
    });
    expect(cubeCard?.getAttribute('data-view-locked')).toBe('top');
    act(() => {
      sketchBtn.click();
    });
    const rectBtn = findByTestId(h8.rootEl, 'rail-tool-sketch.rect') as HTMLButtonElement;
    expect(rectBtn.textContent).toContain('Rectangle');
    act(() => {
      rectBtn.click();
    });
    expect(findByTestId(h8.rootEl, 'tool-popup')).not.toBeNull();
    expect(pill?.textContent).toBe('Untitled · Sketch 1 · Rectangle');
    expect(pill?.lastElementChild?.className).toBe('status-pill__kw');
    expect(pill?.lastElementChild?.textContent).toBe('Rectangle');
    expect(findByTestId(h8.rootEl, 'rail-select')?.getAttribute('aria-pressed')).toBe('false');

    // Desktop mouse input: focusing a field hides NumberPad and shows keypad toggle button.
    act(() => {
      (findByTestId(h8.rootEl, 'popup-field-width') as HTMLButtonElement).click();
    });
    expect(findByTestId(h8.rootEl, 'popup-input-width')).not.toBeNull();
    expect(findByTestId(h8.rootEl, 'number-pad')).toBeNull();
    const keypadBtn = findByTestId(h8.rootEl, 'field-keypad-toggle') as HTMLButtonElement | null;
    expect(keypadBtn).not.toBeNull();
    expect(keypadBtn?.getAttribute('aria-label')).toBe('Show number pad');
    expect(keypadBtn?.getAttribute('data-tooltip')).toBe('Show number pad');
    expect(keypadBtn?.getAttribute('aria-pressed')).toBe('false');

    // Clicking keypad toggle opens and closes NumberPad while keeping field active.
    act(() => {
      keypadBtn?.click();
    });
    expect(findByTestId(h8.rootEl, 'number-pad')).not.toBeNull();
    expect(keypadBtn?.getAttribute('aria-pressed')).toBe('true');
    act(() => {
      keypadBtn?.click();
    });
    expect(findByTestId(h8.rootEl, 'number-pad')).toBeNull();
    expect(findByTestId(h8.rootEl, 'popup-input-width')).not.toBeNull();

    // Esc closes NumberPad without leaving field; second Esc exits field without closing dialog.
    act(() => {
      keypadBtn?.click();
    });
    expect(findByTestId(h8.rootEl, 'number-pad')).not.toBeNull();
    act(() => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', cancelable: true }));
    });
    expect(findByTestId(h8.rootEl, 'number-pad')).toBeNull();
    expect(findByTestId(h8.rootEl, 'popup-input-width')).not.toBeNull();
    act(() => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', cancelable: true }));
    });
    expect(findByTestId(h8.rootEl, 'popup-input-width')).toBeNull();
    expect(findByTestId(h8.rootEl, 'tool-popup')).not.toBeNull();

    // Once opened via keypad button, NumberPad stays visible across Next fields in the same dialog.
    act(() => {
      (findByTestId(h8.rootEl, 'popup-field-width') as HTMLButtonElement).click();
    });
    act(() => {
      (findByTestId(h8.rootEl, 'field-keypad-toggle') as HTMLButtonElement).click();
    });
    expect(findByTestId(h8.rootEl, 'number-pad')).not.toBeNull();
    act(() => {
      (findByTestId(h8.rootEl, 'numpad-next') as HTMLButtonElement).click();
    });
    expect(findByTestId(h8.rootEl, 'popup-input-height')).not.toBeNull();
    expect(findByTestId(h8.rootEl, 'number-pad')).not.toBeNull();
    act(() => {
      (findByTestId(h8.rootEl, 'tool-popup-cancel') as HTMLButtonElement).click();
    });
    act(() => {
      (findByTestId(h8.rootEl, 'popup-field-width') as HTMLButtonElement).click();
    });
    expect(findByTestId(h8.rootEl, 'number-pad')).toBeNull();
    act(() => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', cancelable: true }));
    });

    // Touch and pen keep opening NumberPad immediately without showing the desktop keypad button.
    for (const dev of ['touch', 'pen'] as const) {
      act(() => {
        h8.runtime.setLastInputDevice(dev);
      });
      act(() => {
        (findByTestId(h8.rootEl, 'popup-field-width') as HTMLButtonElement).click();
      });
      expect(findByTestId(h8.rootEl, 'number-pad')).not.toBeNull();
      expect(findByTestId(h8.rootEl, 'field-keypad-toggle')).toBeNull();
      act(() => {
        (findByTestId(h8.rootEl, 'popup-input-width') as HTMLElement).dispatchEvent(
          new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }),
        );
      });
      expect(findByTestId(h8.rootEl, 'tool-popup')).not.toBeNull();
    }
    act(() => {
      h8.runtime.setLastInputDevice('mouse');
    });

    // Desktop dialog Tab/Shift+Tab full-dialog walk, pad-open Tab Next, and single-Enter apply.
    const tabKey = (shiftKey = false) => {
      act(() => {
        document.activeElement?.dispatchEvent(
          new KeyboardEvent('keydown', { key: 'Tab', shiftKey, bubbles: true, cancelable: true }),
        );
      });
    };
    const enterKey = (target: Element | null = document.activeElement) => {
      act(() => {
        target?.dispatchEvent(
          new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }),
        );
      });
    };

    act(() => {
      (findByTestId(h8.rootEl, 'popup-field-width') as HTMLButtonElement).click();
    });
    expect(document.activeElement).toBe(findByTestId(h8.rootEl, 'popup-input-width'));
    for (const nextId of [
      'popup-input-height',
      'popup-input-startX',
      'popup-input-startY',
      'popup-option-type-2-point-corner',
      'tool-popup-cancel',
      'tool-popup-apply',
      'popup-field-width',
    ]) {
      tabKey();
      expect(document.activeElement).toBe(findByTestId(h8.rootEl, nextId));
    }
    for (const prevId of [
      'tool-popup-apply',
      'tool-popup-cancel',
      'popup-option-type-2-point-corner',
      'popup-field-startY',
    ]) {
      tabKey(true);
      expect(document.activeElement).toBe(findByTestId(h8.rootEl, prevId));
    }
    // With on-screen pad open, Tab keeps pad Next cycling inside numeric fields.
    act(() => {
      (findByTestId(h8.rootEl, 'popup-field-startY') as HTMLButtonElement).click();
    });
    act(() => {
      (findByTestId(h8.rootEl, 'field-keypad-toggle') as HTMLButtonElement).click();
    });
    tabKey();
    expect(document.activeElement).toBe(findByTestId(h8.rootEl, 'popup-input-width'));
    expect(findByTestId(h8.rootEl, 'number-pad')).not.toBeNull();
    act(() => {
      (findByTestId(h8.rootEl, 'field-keypad-toggle') as HTMLButtonElement).click();
    });
    // One Enter from an editing field commits and applies Rectangle in one shot; tool stays on.
    for (const ch of ['2', '5']) {
      act(() => {
        document.activeElement?.dispatchEvent(
          new KeyboardEvent('keydown', { key: ch, bubbles: true, cancelable: true }),
        );
      });
    }
    enterKey();
    expect(pill?.textContent).toContain('Applied');
    expect(findByTestId(h8.rootEl, 'tool-popup')).not.toBeNull();
    expect(document.activeElement).not.toBe(document.body);
    const activeSketchId = h8.runtime.store.getDocument().activeSketchId ?? '';
    const rectSketch = h8.runtime.store.getDocument().nodes[activeSketchId];
    expect(
      Object.values(rectSketch?.kind === 'sketch' ? rectSketch.dimensions : {}).some(
        (d) => d.locked && d.value === 25,
      ),
    ).toBe(true);
    // Enter on Cancel activates Cancel natively without applying; Enter on keypad only toggles pad.
    act(() => {
      (findByTestId(h8.rootEl, 'popup-field-width') as HTMLButtonElement).click();
    });
    const keypadFocus = findByTestId(h8.rootEl, 'field-keypad-toggle') as HTMLButtonElement;
    keypadFocus.focus();
    enterKey(keypadFocus);
    keypadFocus.click();
    expect(findByTestId(h8.rootEl, 'tool-popup')).not.toBeNull();
    act(() => {
      (findByTestId(h8.rootEl, 'tool-popup-cancel') as HTMLButtonElement).click();
    });
    // ExtrudePanel desktop Tab/Shift+Tab walk and single-Enter apply (editing & closed button).
    act(() => {
      partBtn.click();
    });
    act(() => {
      (findByTestId(h8.rootEl, 'rail-part-extrude') as HTMLButtonElement).click();
    });
    expect(findByTestId(h8.rootEl, 'extrude-panel')).not.toBeNull();
    expect(document.activeElement).toBe(findByTestId(h8.rootEl, 'extrude-distance'));
    for (const nextId of [
      'extrude-direction-one-side',
      'extrude-direction-both',
      'extrude-direction-flip',
      'extrude-cancel',
      'extrude-apply',
      'extrude-distance',
    ]) {
      tabKey();
      expect(document.activeElement).toBe(findByTestId(h8.rootEl, nextId));
    }
    tabKey(true);
    expect(document.activeElement).toBe(findByTestId(h8.rootEl, 'extrude-apply'));
    act(() => {
      (findByTestId(h8.rootEl, 'extrude-distance') as HTMLButtonElement).click();
    });
    for (const ch of ['2', '5']) {
      act(() => {
        document.activeElement?.dispatchEvent(
          new KeyboardEvent('keydown', { key: ch, bubbles: true, cancelable: true }),
        );
      });
    }
    enterKey();
    expect(findByTestId(h8.rootEl, 'extrude-panel')).toBeNull();
    const partComp =
      h8.runtime.store.getDocument().nodes[h8.runtime.store.getDocument().activeComponentId];
    expect(partComp?.kind === 'component' ? partComp.features[0]?.distanceMm : 0).toBe(25);
    act(() => {
      (findByTestId(h8.rootEl, 'rail-part-extrude') as HTMLButtonElement).click();
    });
    expect(document.activeElement).toBe(findByTestId(h8.rootEl, 'extrude-distance'));
    enterKey();
    expect(findByTestId(h8.rootEl, 'extrude-panel')).toBeNull();
    const partComp2 =
      h8.runtime.store.getDocument().nodes[h8.runtime.store.getDocument().activeComponentId];
    expect(partComp2?.kind === 'component' ? partComp2.features[1]?.distanceMm : 0).toBe(10);
    act(() => {
      sketchBtn.click();
    });
    await flushMicrotasks();
    act(() => {
      (findByTestId(h8.rootEl, 'rail-tool-sketch.rect') as HTMLButtonElement).click();
    });

    // Direct dialogHooks assertions (disabled OK commit-only, closed field Enter, container button pass-through).
    const doneFn = vi.fn();
    const applyFn = vi.fn();
    const preventFn = vi.fn();
    const makeKeyEv = (key: string, target: EventTarget) =>
      ({
        key,
        ctrlKey: false,
        metaKey: false,
        altKey: false,
        shiftKey: false,
        target,
        currentTarget: target,
        preventDefault: preventFn,
        stopPropagation: vi.fn(),
        nativeEvent: { stopPropagation: vi.fn() },
      }) as unknown as Parameters<typeof handleDialogFieldKeyDown>[0];
    const dummyInput = document.createElement('input');
    handleDialogFieldKeyDown(makeKeyEv('Enter', dummyInput), vi.fn(), vi.fn(), doneFn, {
      isDesktop: true,
      applyDisabled: true,
      onApply: applyFn,
    });
    expect(doneFn).toHaveBeenCalledTimes(1);
    expect(applyFn).not.toHaveBeenCalled();
    const dummyBtn = document.createElement('button');
    const closedEv = makeKeyEv('Enter', dummyBtn) as unknown as Parameters<
      typeof handleDialogClosedFieldKeyDown
    >[0];
    handleDialogClosedFieldKeyDown(closedEv, {
      fieldKey: 'width',
      readOnly: false,
      isDesktop: false,
      applyDisabled: false,
      onApply: applyFn,
      onOpenField: vi.fn(),
      onPadKey: vi.fn(),
    });
    expect(applyFn).not.toHaveBeenCalled();
    handleDialogClosedFieldKeyDown(closedEv, {
      fieldKey: 'width',
      readOnly: false,
      isDesktop: true,
      applyDisabled: false,
      onApply: applyFn,
      onOpenField: vi.fn(),
      onPadKey: vi.fn(),
    });
    expect(applyFn).toHaveBeenCalledTimes(1);
    const containerEv = makeKeyEv('Enter', dummyBtn) as unknown as Parameters<
      typeof handleDialogContainerKeyDown
    >[0];
    preventFn.mockClear();
    handleDialogContainerKeyDown(containerEv, false, applyFn);
    expect(preventFn).not.toHaveBeenCalled();
    expect(applyFn).toHaveBeenCalledTimes(1);

    act(() => {
      h8.runtime.toolManager.setParam('width', 25);
    });
    act(() => {
      (findByTestId(h8.rootEl, 'rail-tool-sketch.rect') as HTMLButtonElement).click();
    });
    expect(findByTestId(h8.rootEl, 'leave-tool-prompt')).not.toBeNull();
    act(() => {
      (findByTestId(h8.rootEl, 'leave-tool-discard') as HTMLButtonElement).click();
    });
    expect(findByTestId(h8.rootEl, 'leave-tool-prompt')).toBeNull();
    expect(findByTestId(h8.rootEl, 'tool-popup')).toBeNull();
    act(() => {
      (findByTestId(h8.rootEl, 'view-cube-look-at') as HTMLButtonElement).click();
    });
    expect(pill?.textContent).toBe('Looking at origin');
    unmountApp();

    // 9. canShrinkOnEmptyTap cases
    const shrinkCases = [
      {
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
        toolId: 'sketch.line',
        vals: {},
        preview: {
          points: [],
          segments: [{ startMm: { x: 0, y: 0 }, endMm: { x: 10, y: 0 }, dashed: false }],
        },
        expected: false,
      },
      {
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
        toolId: 'sketch.circle',
        vals: {},
        preview: null,
        expected: false,
      },
    ];
    for (const { toolId, vals, preview, expected } of shrinkCases) {
      expect(canShrinkOnEmptyTap(toolId, vals, preview as never)).toBe(expected);
    }
  });
});
