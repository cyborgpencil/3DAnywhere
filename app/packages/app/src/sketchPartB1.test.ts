// @vitest-environment jsdom
import { act } from 'react';
import type { Root } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { setActiveSketchCommand } from '@3da/core';
import { buildFileMenu } from './files/fileMenuBuilder';
import { startNewProject } from './files/projectFileActions';
import { createAppRuntime } from './runtime';
import {
  activatePartMode,
  buildBottomTabItems,
  resolveActiveContextName,
} from './sketchControllerHelpers';
import { buildViewportHint } from './sketchViewportHint';
import { resolveUiMode } from './split/splitControllerHelpers';
import type { ModelWorkspace } from './model/useModelWorkspace';
import type { SplitSession } from './split/useSplitSession';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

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

  it('clears sketch selection and stale "4 selected" hint when switching to Part mode', () => {
    const rt = createAppRuntime({ useFakeKernel: true });
    rt.sketchSelection.replace(['e1', 'e2', 'e3', 'e4']);
    expect(rt.sketchSelection.getSnapshot().entityIds).toHaveLength(4);
    expect(
      buildViewportHint(
        rt.toolManager.getSnapshot(),
        null,
        rt.idleNodeController.getSnapshot(),
        null,
        {
          selectedConstraintId: null,
          editContext: { editingDimId: null },
          sketchSelection: rt.sketchSelection.getSnapshot(),
        },
        null,
        null,
      ),
    ).toBe('4 selected');

    activatePartMode(rt);

    expect(rt.sketchSelection.getSnapshot().entityIds).toHaveLength(0);
    expect(
      buildViewportHint(
        rt.toolManager.getSnapshot(),
        null,
        rt.idleNodeController.getSnapshot(),
        null,
        {
          selectedConstraintId: null,
          editContext: { editingDimId: null },
          sketchSelection: rt.sketchSelection.getSnapshot(),
        },
        null,
        null,
      ),
    ).toBe('');
  });
});
