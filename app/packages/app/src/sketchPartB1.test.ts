// @vitest-environment jsdom
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { setActiveSketchCommand } from '@3da/core';
import { PartEmptyState } from '@3da/ui';
import { buildFileMenu } from './files/fileMenuBuilder';
import { startNewProject } from './files/projectFileActions';
import { createAppRuntime } from './runtime';
import { buildBottomTabItems, resolveActiveContextName } from './sketchControllerHelpers';
import { resolveUiMode } from './split/splitControllerHelpers';
import type { ModelWorkspace } from './model/useModelWorkspace';
import type { SplitSession } from './split/useSplitSession';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

function findByTestId(root: Element, testId: string): Element | null {
  for (const child of Array.from(root.children)) {
    if (child.getAttribute('data-testid') === testId) return child;
    const nested = findByTestId(child, testId);
    if (nested) return nested;
  }
  return null;
}

describe('Sketch & Part batch B1 behaviours', () => {
  let host: HTMLDivElement | null = null;
  let root: Root | null = null;

  afterEach(() => {
    act(() => {
      root?.unmount();
    });
    host?.remove();
    root = null;
    host = null;
  });

  it('keeps uiMode in sketch and lists existing sketch tabs when activeSketchId is null', () => {
    const rt = createAppRuntime({ useFakeKernel: true });
    const doc = rt.store.getDocument();
    const firstSketchId = Object.values(doc.nodes).find((n) => n.kind === 'sketch')?.id ?? null;
    expect(firstSketchId).not.toBeNull();
    rt.store.dispatch(setActiveSketchCommand(null));

    const fakeModelUi = {
      extrudeOpen: false,
      revolveOpen: false,
      booleanSession: { open: false },
      holeOpen: false,
      fillet: { draft: null },
      appMode: 'sketch',
    } as unknown as ModelWorkspace;
    const fakeSplit = { open: false } as unknown as SplitSession;

    expect(resolveUiMode(null, fakeModelUi, fakeSplit)).toBe('sketch');
    expect(resolveActiveContextName(rt.store.getDocument(), 'sketch', '')).toBe('Sketch');
    const tabs = buildBottomTabItems(rt.store.getDocument(), 'sketch');
    expect(tabs.some((t) => t.kind === 'sketch' && t.id === firstSketchId)).toBe(true);
  });

  it('clears stale toast instead of showing a New project toast', async () => {
    const rt = createAppRuntime({ useFakeKernel: true });
    const showToast = vi.fn();
    const clearToast = vi.fn();
    const menu = buildFileMenu({
      runtime: rt,
      showToast,
      clearToast,
      run: (work) => {
        void work();
      },
      recent: [],
      snapshots: [],
      onOpenImport: vi.fn(),
      onRenameProject: vi.fn(),
      onDeleteProject: vi.fn(),
      onRestoreSnapshot: vi.fn(),
      onAbout: vi.fn(),
    });
    await startNewProject(rt);
    menu.onNewProject?.();
    await new Promise((r) => setTimeout(r, 20));
    expect(showToast).not.toHaveBeenCalledWith('New project');
    expect(clearToast).toHaveBeenCalled();
  });

  it('renders PartEmptyState with non-blocking wrapper and actions', () => {
    host = document.createElement('div');
    document.body.appendChild(host);
    root = createRoot(host);
    const onSwitch = vi.fn();
    const onImport = vi.fn();
    act(() => {
      root?.render(
        createElement(PartEmptyState, {
          visible: true,
          onSwitchToSketch: onSwitch,
          onOpenImport: onImport,
        }),
      );
    });
    const card = findByTestId(host, 'part-empty-state');
    expect(card?.textContent).toContain('No bodies yet');
    (findByTestId(host, 'part-empty-switch-sketch') as HTMLButtonElement).click();
    (findByTestId(host, 'part-empty-import') as HTMLButtonElement).click();
    expect(onSwitch).toHaveBeenCalledTimes(1);
    expect(onImport).toHaveBeenCalledTimes(1);
  });
});
