// @vitest-environment jsdom
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  addSketchEntitiesCommand,
  createDocument,
  createDocumentStore,
  createSketchCommand,
  findBasePlaneId,
  setNodeVisibilityCommand,
} from '@3da/core';
import { OutlinerPanel, type OutlinerRow } from '@3da/ui';
import { applyExtrudeDraft, defaultExtrudeDraft } from '../../features/extrude/src/applyExtrude';
import { applyRevolveDraft, defaultRevolveDraft } from '../../features/revolve/src/applyRevolve';
import { buildOutlinerRows } from '../../features/3d-view/src/outliner';
import { modeViewFor, ghostSketchLinework } from './modeView/modeViewScene';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

function findByTestId(root: Element, testId: string): Element | null {
  for (const child of Array.from(root.children)) {
    if (child.getAttribute('data-testid') === testId) return child;
    const nested = findByTestId(child, testId);
    if (nested) return nested;
  }
  return null;
}

function makeSketchWithRect(store: ReturnType<typeof createDocumentStore>, id: string) {
  const planeId = findBasePlaneId(store.getDocument(), 'XY');
  if (!planeId) throw new Error('expected XY plane');
  store.dispatch(createSketchCommand({ id, planeId }));
  store.dispatch(
    addSketchEntitiesCommand(id, [
      { id: `${id}-p1`, kind: 'point', xMm: 0, yMm: 0, construction: false },
      { id: `${id}-p2`, kind: 'point', xMm: 20, yMm: 0, construction: false },
      { id: `${id}-p3`, kind: 'point', xMm: 20, yMm: 20, construction: false },
      { id: `${id}-p4`, kind: 'point', xMm: 0, yMm: 20, construction: false },
      {
        id: `${id}-l1`,
        kind: 'line',
        startPointId: `${id}-p1`,
        endPointId: `${id}-p2`,
        construction: false,
      },
      {
        id: `${id}-l2`,
        kind: 'line',
        startPointId: `${id}-p2`,
        endPointId: `${id}-p3`,
        construction: false,
      },
      {
        id: `${id}-l3`,
        kind: 'line',
        startPointId: `${id}-p3`,
        endPointId: `${id}-p4`,
        construction: false,
      },
      {
        id: `${id}-l4`,
        kind: 'line',
        startPointId: `${id}-p4`,
        endPointId: `${id}-p1`,
        construction: false,
      },
    ]),
  );
}

describe('Sketch & Part batch B2 (unified visibility + consumed sketch hide)', () => {
  let host: HTMLDivElement | null = null;
  let root: Root | null = null;

  afterEach(() => {
    act(() => {
      root?.unmount();
    });
    host?.remove();
    host = null;
    root = null;
  });

  it('Extrude hides only its consumed sketch and restores visibility atomically on Undo', () => {
    const store = createDocumentStore(createDocument());
    let seq = 0;
    const nextId = () => `n-${String(++seq)}`;
    makeSketchWithRect(store, 'sk-1');
    makeSketchWithRect(store, 'sk-2');

    // Before Extrude: both unconsumed sketches render in Part mode.
    const beforePart = ghostSketchLinework(
      store.getDocument(),
      modeViewFor({ mode: 'part', shown: new Set() }, 'part'),
    );
    expect(beforePart?.lines.some((l) => l.sketchId === 'sk-1')).toBe(true);
    expect(beforePart?.lines.some((l) => l.sketchId === 'sk-2')).toBe(true);

    // Extrude sk-1: only sk-1 becomes hidden; sk-2 remains visible!
    const res = applyExtrudeDraft(store, defaultExtrudeDraft('sk-1'), nextId);
    expect(res).not.toBeNull();
    expect(store.getDocument().nodes['sk-1']?.visible).toBe(false);
    expect(store.getDocument().nodes['sk-2']?.visible).toBe(true);
    const afterPart = ghostSketchLinework(
      store.getDocument(),
      modeViewFor({ mode: 'part', shown: new Set() }, 'part'),
    );
    expect(afterPart?.lines.some((l) => l.sketchId === 'sk-1')).toBe(false);
    expect(afterPart?.lines.some((l) => l.sketchId === 'sk-2')).toBe(true);

    // Undo restores sk-1 visibility in the same step!
    store.undo();
    expect(store.getDocument().nodes['sk-1']?.visible).toBe(true);
    expect(store.getDocument().nodes['sk-2']?.visible).toBe(true);
  });

  it('Revolve hides only its consumed sketch and restores visibility on Undo', () => {
    const store = createDocumentStore(createDocument());
    let seq = 0;
    const nextId = () => `rev-${String(++seq)}`;
    const planeId = findBasePlaneId(store.getDocument(), 'XY');
    if (!planeId) throw new Error('expected XY plane');
    store.dispatch(createSketchCommand({ id: 'sk-r1', planeId }));
    store.dispatch(
      addSketchEntitiesCommand('sk-r1', [
        { id: 'c1', kind: 'point', xMm: 20, yMm: 0, construction: false },
        { id: 'cir-1', kind: 'circle', centerPointId: 'c1', diameterMm: 10, construction: false },
      ]),
    );
    makeSketchWithRect(store, 'sk-r2');

    const res = applyRevolveDraft(
      store,
      { ...defaultRevolveDraft(store.getDocument(), 'sk-r1'), axis: { kind: 'base', axis: 'y' } },
      nextId,
    );
    expect(res).not.toBeNull();
    expect(store.getDocument().nodes['sk-r1']?.visible).toBe(false);
    expect(store.getDocument().nodes['sk-r2']?.visible).toBe(true);
    store.undo();
    expect(store.getDocument().nodes['sk-r1']?.visible).toBe(true);
  });

  it('OutlinerPanel shows eye on folders/objects, parent override status, Show/Hide context menu, and Show all', () => {
    const store = createDocumentStore(createDocument());
    const doc0 = store.getDocument();
    const compId = doc0.activeComponentId;
    store.dispatch(setNodeVisibilityCommand(compId, false));
    const rows = buildOutlinerRows(store.getDocument(), '') as readonly OutlinerRow[];
    const firstChild = rows.find((r) => r.parentId === compId);
    if (!firstChild) throw new Error('expected firstChild');
    expect(firstChild.visible).toBe(false);
    expect(firstChild.hiddenByParent).toBe(true);

    const el = document.createElement('div');
    host = el;
    document.body.appendChild(el);
    root = createRoot(el);
    const onShowAll = vi.fn();
    const onToggleVisible = vi.fn();
    const onToggleMenu = vi.fn();
    act(() => {
      root?.render(
        createElement(OutlinerPanel, {
          rows,
          selectedId: null,
          search: '',
          docked: true,
          floatLeft: 0,
          floatTop: 0,
          renamingId: null,
          renameValue: '',
          menuId: firstChild.id,
          onSearch: vi.fn(),
          onSelect: vi.fn(),
          onToggleVisible,
          onToggleLock: vi.fn(),
          onToggleMenu,
          onIsolate: vi.fn(),
          onStartRename: vi.fn(),
          onRenameValue: vi.fn(),
          onCommitRename: vi.fn(),
          onDuplicate: vi.fn(),
          onDelete: vi.fn(),
          onMove: vi.fn(),
          onDeleteConstraint: vi.fn(),
          onAddFolder: vi.fn(),
          onAddComponent: vi.fn(),
          onShowAll,
          onClose: vi.fn(),
          onToggleDock: vi.fn(),
          onHeaderPointerDown: vi.fn(),
        }),
      );
    });

    const folderEye = findByTestId(el, `outliner-vis-${compId}`) as HTMLButtonElement | null;
    expect(folderEye).not.toBeNull();
    const childEye = findByTestId(el, `outliner-vis-${firstChild.id}`) as HTMLButtonElement | null;
    expect(childEye?.getAttribute('data-hidden-by-parent')).toBe('true');
    const menuVis = findByTestId(
      document.body,
      `outliner-menu-vis-${firstChild.id}`,
    ) as HTMLButtonElement | null;
    expect(menuVis?.textContent).toBe('Show');
    act(() => {
      menuVis?.click();
      (findByTestId(el, 'outliner-show-all') as HTMLButtonElement).click();
    });
    expect(onToggleVisible).toHaveBeenCalledWith(firstChild.id);
    expect(onShowAll).toHaveBeenCalledTimes(1);
  });
});
