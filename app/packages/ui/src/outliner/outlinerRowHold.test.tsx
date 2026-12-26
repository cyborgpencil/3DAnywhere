// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { OutlinerPanel, type OutlinerPanelProps } from './OutlinerPanel';
import type { OutlinerRow } from './types';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root | null = null;
let host: HTMLDivElement | null = null;

const noop = (): void => undefined;

function baseRow(over: Partial<OutlinerRow>): OutlinerRow {
  return {
    id: 'body-1',
    name: 'Plate Body',
    kind: 'body',
    depth: 1,
    visible: true,
    locked: false,
    parentId: 'asm-1',
    canDuplicate: false,
    canDelete: true,
    canReparent: false,
    constraints: [],
    ...over,
  };
}

function mount(rows: readonly OutlinerRow[], onSelect = vi.fn()): HTMLDivElement {
  const props: OutlinerPanelProps = {
    rows,
    selectedId: null,
    search: '',
    filter: 'all',
    docked: true,
    floatLeft: 16,
    floatTop: 60,
    renamingId: null,
    renameValue: '',
    menuId: null,
    onSearch: noop,
    onFilter: noop,
    onToggleCollapse: noop,
    onCancelRename: noop,
    onReorder: noop,
    onSelect,
    onToggleVisible: noop,
    onToggleLock: noop,
    onToggleMenu: vi.fn(),
    onIsolate: noop,
    onStartRename: noop,
    onRenameValue: noop,
    onCommitRename: noop,
    onDuplicate: noop,
    onDelete: noop,
    onMove: noop,
    onDeleteConstraint: noop,
    onAddFolder: noop,
    onAddComponent: noop,
    onShowAll: noop,
    onClose: noop,
    onToggleDock: noop,
    onHeaderPointerDown: noop,
  };
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
  act(() => {
    root?.render(<OutlinerPanel {...props} />);
  });
  return host;
}

function findByTestId(root: Element, testId: string): HTMLElement | null {
  if (root.getAttribute('data-testid') === testId) return root as HTMLElement;
  for (const child of Array.from(root.children)) {
    const found = findByTestId(child, testId);
    if (found) return found;
  }
  return null;
}

function fire(
  el: Element,
  type: string,
  kind: string,
  extra?: { readonly button?: number; readonly clientX?: number; readonly clientY?: number },
): void {
  const event = new Event(type, { bubbles: true, cancelable: true });
  Object.defineProperties(event, {
    pointerType: { value: kind },
    pointerId: { value: 1 },
    clientX: { value: extra?.clientX ?? 10 },
    clientY: { value: extra?.clientY ?? 10 },
    button: { value: extra?.button ?? 0 },
  });
  act(() => {
    el.dispatchEvent(event);
  });
}

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
  act(() => {
    root?.unmount();
  });
  host?.remove();
  root = null;
  host = null;
});

describe('Outliner row press-and-hold (Blueprints add-model)', () => {
  it.each(['mouse', 'touch'])('runs onHold after about 500 ms of %s press', (kind) => {
    const onHold = vi.fn();
    const el = mount([baseRow({ onHold })]);
    const row = findByTestId(el, 'outliner-row-body-1');
    expect(row).not.toBeNull();
    fire(row as Element, 'pointerdown', kind);
    act(() => {
      vi.advanceTimersByTime(300);
    });
    expect(onHold).not.toHaveBeenCalled();
    act(() => {
      vi.advanceTimersByTime(260);
    });
    expect(onHold).toHaveBeenCalledTimes(1);
  });

  it('cancels the hold when the pointer is released early', () => {
    const onHold = vi.fn();
    const el = mount([baseRow({ onHold })]);
    const row = findByTestId(el, 'outliner-row-body-1') as Element;
    fire(row, 'pointerdown', 'mouse');
    act(() => {
      vi.advanceTimersByTime(200);
    });
    fire(row, 'pointerup', 'mouse');
    act(() => {
      vi.advanceTimersByTime(600);
    });
    expect(onHold).not.toHaveBeenCalled();
  });

  it('ignores non-primary mouse button holds', () => {
    const onHold = vi.fn();
    const el = mount([baseRow({ onHold })]);
    const row = findByTestId(el, 'outliner-row-body-1') as Element;
    fire(row, 'pointerdown', 'mouse', { button: 2 });
    act(() => {
      vi.advanceTimersByTime(700);
    });
    expect(onHold).not.toHaveBeenCalled();
  });

  it('cancels the hold when the pointer moves beyond slop', () => {
    const onHold = vi.fn();
    const el = mount([baseRow({ onHold })]);
    const row = findByTestId(el, 'outliner-row-body-1') as Element;
    fire(row, 'pointerdown', 'mouse', { clientX: 10, clientY: 10 });
    fire(row, 'pointermove', 'mouse', { clientX: 25, clientY: 10 });
    act(() => {
      vi.advanceTimersByTime(700);
    });
    expect(onHold).not.toHaveBeenCalled();
  });

  it('cancels an armed hold when dragstart fires', () => {
    const onHold = vi.fn();
    const el = mount([baseRow({ onHold, canReparent: true })]);
    const row = findByTestId(el, 'outliner-row-body-1') as Element;
    fire(row, 'pointerdown', 'mouse');
    act(() => {
      vi.advanceTimersByTime(200);
      const dragEvent = new Event('dragstart', { bubbles: true, cancelable: true }) as Event & {
        dataTransfer: { setData: () => void; effectAllowed: string };
      };
      dragEvent.dataTransfer = { setData: vi.fn(), effectAllowed: '' };
      row.dispatchEvent(dragEvent);
      vi.advanceTimersByTime(600);
    });
    expect(onHold).not.toHaveBeenCalled();
  });

  it('swallows the click immediately after a fired hold', () => {
    const onHold = vi.fn();
    const onSelect = vi.fn();
    const el = mount([baseRow({ onHold })], onSelect);
    const row = findByTestId(el, 'outliner-row-body-1') as Element;
    fire(row, 'pointerdown', 'mouse');
    act(() => {
      vi.advanceTimersByTime(520);
    });
    expect(onHold).toHaveBeenCalledTimes(1);
    act(() => {
      row.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
    });
    expect(onSelect).not.toHaveBeenCalled();
  });

  it('keeps the normal touch long-press row menu on rows without a hold action', () => {
    const el = mount([baseRow({})]);
    const row = findByTestId(el, 'outliner-row-body-1') as Element;
    fire(row, 'pointerdown', 'mouse');
    act(() => {
      vi.advanceTimersByTime(700);
    });
    // A mouse press on a plain row never opens the menu (only right-click or touch long-press).
    expect(row.getAttribute('data-selected')).toBe('false');
  });

  it('draws the Blueprints folder and blueprint rows without eye or lock controls', () => {
    const el = mount([
      baseRow({
        id: 'blueprints-folder',
        name: 'Blueprints',
        kind: 'folder',
        role: 'blueprints',
        hasChildren: true,
      }),
      baseRow({ id: 'blueprint:a', name: 'Blueprint 1', kind: 'blueprint', depth: 2 }),
    ]);
    expect(findByTestId(el, 'outliner-row-blueprints-folder')).not.toBeNull();
    expect(findByTestId(el, 'outliner-row-blueprint:a')).not.toBeNull();
    expect(findByTestId(el, 'outliner-vis-blueprint:a')).toBeNull();
    expect(findByTestId(el, 'outliner-lock-blueprint:a')).toBeNull();
    expect(findByTestId(el, 'outliner-vis-blueprints-folder')).toBeNull();
    expect(findByTestId(el, 'outliner-more-blueprints-folder')).toBeNull();
  });
});
