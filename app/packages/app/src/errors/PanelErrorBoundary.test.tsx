// @vitest-environment jsdom
import { act, useState } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { resetFeatureFlags, setFeatureFlagOverride } from '@3da/core';
import { getAppCrashLog } from '@3da/io';
import { PanelErrorBoundary } from './PanelErrorBoundary';
import {
  attachGlobalCrashListeners,
  copyCrashErrorReport,
  getCrashDiagnosticsState,
  resetCrashDiagnosticsStateForTest,
} from './crashLogService';
import { clearAllForcedPanelCrashes, triggerPanelCrash } from './panelCrashTrigger';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const SAMPLE_PATH = ['C:', 'Users', 'demo', 'part.ts'].join('\\');
const SAMPLE_WIN_PREFIX = ['C:', 'Users'].join('\\');
const SAMPLE_EMAIL = ['dev', 'example.com'].join('@');
const SAMPLE_IP = ['192', '168', '0', '10'].join('.');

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

function BrokenChild({ shouldThrow }: { readonly shouldThrow: boolean }) {
  if (shouldThrow) {
    throw new Error(`Crash inside ${SAMPLE_PATH} for ${SAMPLE_EMAIL}`);
  }
  return <div data-testid="healthy-panel">Panel OK</div>;
}

describe('PanelErrorBoundary and crashLogService', () => {
  let container: HTMLDivElement | null = null;
  let root: Root | null = null;

  afterEach(async () => {
    clearAllForcedPanelCrashes();
    resetCrashDiagnosticsStateForTest();
    resetFeatureFlags();
    await getAppCrashLog().clear();
    if (root) {
      act(() => {
        root?.unmount();
      });
    }
    container?.remove();
    root = null;
    container = null;
  });

  function renderTree(element: React.ReactElement): HTMLDivElement {
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
    act(() => {
      root?.render(element);
    });
    return container;
  }

  it('contains a panel crash, keeps sibling controls working, flushes autosave before reload, and logs scrubbed report', async () => {
    setFeatureFlagOverride('crashContainment', true);
    const consoleErr = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const onFlushAutosave = vi.fn(() => Promise.resolve());
    const onResetPanel = vi.fn();

    function Harness() {
      const [clicks, setClicks] = useState(0);
      return (
        <div>
          <button
            type="button"
            data-testid="sibling-action"
            onClick={() => {
              setClicks((c) => c + 1);
            }}
          >
            Clicks:{clicks}
          </button>
          <PanelErrorBoundary
            boundaryId="outliner"
            panelLabel="Outliner"
            onFlushAutosave={onFlushAutosave}
            onResetPanel={onResetPanel}
          >
            <BrokenChild shouldThrow={false} />
          </PanelErrorBoundary>
        </div>
      );
    }

    try {
      const el = renderTree(<Harness />);
      expect(findByTestId(el, 'healthy-panel')?.textContent).toBe('Panel OK');

      act(() => {
        triggerPanelCrash('outliner', `Failure in ${SAMPLE_PATH} ${SAMPLE_EMAIL}`);
      });

      const card = findByTestId(el, 'panel-error-card');
      expect(card).not.toBeNull();
      const msg = findByTestId(el, 'panel-error-message')?.textContent ?? '';
      expect(msg).not.toContain(SAMPLE_WIN_PREFIX);
      expect(msg).not.toContain(SAMPLE_EMAIL);
      expect(msg).toContain('<path>');

      // Sibling controls outside the failed boundary remain usable.
      const sibling = findByTestId(el, 'sibling-action') as HTMLButtonElement;
      act(() => {
        sibling.click();
      });
      expect(sibling.textContent).toBe('Clicks:1');

      await act(async () => {
        (findByTestId(el, 'panel-error-reload') as HTMLButtonElement).click();
        await Promise.resolve();
      });

      expect(onFlushAutosave).toHaveBeenCalledTimes(1);
      expect(onResetPanel).toHaveBeenCalledTimes(1);
      expect(findByTestId(el, 'panel-error-card')).toBeNull();
      expect(findByTestId(el, 'healthy-panel')?.textContent).toBe('Panel OK');

      const diag = await getCrashDiagnosticsState();
      expect(diag.count).toBeGreaterThanOrEqual(1);
      expect(diag.lastAutosaveFlushAt).not.toBeNull();

      const { report } = await copyCrashErrorReport({ mode: 'part' });
      expect(report).toContain('[boundary:outliner]');
      expect(report).not.toContain(SAMPLE_WIN_PREFIX);
      expect(report).not.toContain(SAMPLE_EMAIL);
    } finally {
      consoleErr.mockRestore();
    }
  });

  it('captures window error and unhandledrejection events when enabled', async () => {
    setFeatureFlagOverride('crashContainment', true);
    const detach = attachGlobalCrashListeners();
    try {
      window.dispatchEvent(
        new ErrorEvent('error', {
          message: `Window crash at ${SAMPLE_PATH}`,
        }),
      );
      const rejEvent = new Event('unhandledrejection') as Event & { reason?: unknown };
      Object.defineProperty(rejEvent, 'reason', {
        value: new Error(`Async failure ${SAMPLE_IP}`),
      });
      window.dispatchEvent(rejEvent);

      await act(async () => {
        await Promise.resolve();
        await Promise.resolve();
      });

      const diag = await getCrashDiagnosticsState();
      expect(diag.entries.some((e) => e.source === 'window-error')).toBe(true);
      expect(diag.entries.some((e) => e.source === 'unhandledrejection')).toBe(true);
    } finally {
      detach();
    }
  });
});
