// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { OutlinerPanel, type OutlinerPanelProps } from './OutlinerPanel';
import type { OutlinerRow } from './types';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const SAMPLE_ROWS: readonly OutlinerRow[] = [
  {
    id: 'comp-1',
    name: 'Part 1',
    kind: 'component',
    depth: 1,
    visible: true,
    ownVisible: true,
    hiddenByParent: false,
    locked: false,
    parentId: 'asm-1',
    hasChildren: true,
    collapsed: false,
    canMoveUp: false,
    canMoveDown: false,
    canDuplicate: true,
    canDelete: false,
    canReparent: false,
    constraints: [],
  },
  {
    id: 'body-1',
    name: 'Plate Body',
    kind: 'body',
    depth: 2,
    visible: true,
    ownVisible: true,
    hiddenByParent: false,
    locked: false,
    parentId: 'comp-1',
    hasChildren: false,
    collapsed: false,
    canMoveUp: false,
    canMoveDown: true,
    canDuplicate: false,
    canDelete: true,
    canReparent: true,
    constraints: [],
  },
];

function makeProps(overrides?: Partial<OutlinerPanelProps>): OutlinerPanelProps {
  return {
    rows: SAMPLE_ROWS,
    selectedId: null,
    search: '',
    filter: 'all',
    docked: true,
    floatLeft: 16,
    floatTop: 60,
    renamingId: null,
    renameValue: '',
    menuId: null,
    onSearch: vi.fn(),
    onFilter: vi.fn(),
    onToggleCollapse: vi.fn(),
    onCancelRename: vi.fn(),
    onReorder: vi.fn(),
    onSelect: vi.fn(),
    onToggleVisible: vi.fn(),
    onToggleLock: vi.fn(),
    onToggleMenu: vi.fn(),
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
    onShowAll: vi.fn(),
    onClose: vi.fn(),
    onToggleDock: vi.fn(),
    onHeaderPointerDown: vi.fn(),
    ...overrides,
  };
}

function findByTestId(root: Element, testId: string): HTMLElement | null {
  if (root.getAttribute('data-testid') === testId) return root as HTMLElement;
  for (const child of Array.from(root.children)) {
    const found = findByTestId(child, testId);
    if (found) return found;
  }
  return null;
}

describe('OutlinerPanel options & menu', () => {
  let container: HTMLDivElement | null = null;
  let root: Root | null = null;

  afterEach(() => {
    vi.useRealTimers();
    act(() => {
      root?.unmount();
    });
    container?.remove();
    container = null;
    root = null;
  });

  function renderPanel(props: OutlinerPanelProps): void {
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
    act(() => {
      root?.render(<OutlinerPanel {...props} />);
    });
  }

  it('renders filter chips, search clear button, collapse caret, and empty state', () => {
    const props = makeProps({ search: 'bolt', rows: [] });
    renderPanel(props);

    const clearBtn = findByTestId(document.body, 'outliner-search-clear');
    expect(clearBtn).not.toBeNull();
    act(() => {
      clearBtn?.click();
    });
    expect(props.onSearch).toHaveBeenCalledWith('');

    const bodiesChip = findByTestId(document.body, 'outliner-filter-bodies');
    expect(bodiesChip).not.toBeNull();
    act(() => {
      bodiesChip?.click();
    });
    expect(props.onFilter).toHaveBeenCalledWith('bodies');

    expect(findByTestId(document.body, 'outliner-empty')).not.toBeNull();
  });

  it('toggles collapse caret and exposes Lock, disabled Move up, and danger Delete in portaled menu', () => {
    const props = makeProps({ menuId: 'body-1' });
    renderPanel(props);

    const toggle = findByTestId(document.body, 'outliner-toggle-comp-1');
    expect(toggle?.textContent).toBe('▾');
    act(() => {
      toggle?.click();
    });
    expect(props.onToggleCollapse).toHaveBeenCalledWith('comp-1');

    const menu = findByTestId(document.body, 'outliner-menu-body-1');
    expect(menu?.parentElement).toBe(document.body);
    const lockItem = findByTestId(document.body, 'outliner-menu-lock-body-1');
    const moveUpItem = findByTestId(
      document.body,
      'outliner-move-up-body-1',
    ) as HTMLButtonElement | null;
    const deleteItem = findByTestId(document.body, 'outliner-delete-body-1');
    expect(lockItem?.textContent).toBe('Lock');
    expect(moveUpItem?.disabled).toBe(true);
    expect(deleteItem?.classList.contains('is-danger')).toBe(true);

    act(() => {
      lockItem?.click();
    });
    expect(props.onToggleLock).toHaveBeenCalledWith('body-1');
  });

  it('cancels rename on Escape without closing the panel or committing on blur', () => {
    const props = makeProps({ renamingId: 'body-1', renameValue: 'Draft Name' });
    renderPanel(props);

    const input = findByTestId(document.body, 'outliner-rename-input-body-1');
    expect(input).not.toBeNull();
    act(() => {
      input?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      input?.dispatchEvent(new FocusEvent('blur', { bubbles: true }));
    });
    expect(props.onCancelRename).toHaveBeenCalledTimes(1);
    expect(props.onCommitRename).not.toHaveBeenCalled();
    expect(props.onClose).not.toHaveBeenCalled();
  });

  it('opens row menu after 450 ms touch hold', () => {
    vi.useFakeTimers();
    const props = makeProps();
    renderPanel(props);

    const row = findByTestId(document.body, 'outliner-row-body-1');
    expect(row).not.toBeNull();
    act(() => {
      row?.dispatchEvent(
        new PointerEvent('pointerdown', {
          bubbles: true,
          pointerType: 'touch',
          pointerId: 1,
          clientX: 480,
          clientY: 220,
        }),
      );
      vi.advanceTimersByTime(460);
    });
    expect(props.onToggleMenu).toHaveBeenCalledWith('body-1');
  });

  it('offers Edit… menu item and double-click editing on editable construction rows', () => {
    const onEditConstructNode = vi.fn();
    const constructRow: OutlinerRow = {
      id: 'pl-1',
      name: 'Offset Plane',
      kind: 'plane',
      depth: 2,
      visible: true,
      ownVisible: true,
      hiddenByParent: false,
      locked: false,
      parentId: 'comp-1',
      hasChildren: false,
      collapsed: false,
      canMoveUp: false,
      canMoveDown: false,
      canDuplicate: false,
      canDelete: true,
      canReparent: false,
      canEditConstruct: true,
      constraints: [],
    };
    const props = makeProps({
      rows: [constructRow],
      menuId: 'pl-1',
      onEditConstructNode,
    });
    renderPanel(props);

    const editMenuItem = findByTestId(document.body, 'outliner-edit-pl-1');
    expect(editMenuItem).not.toBeNull();
    act(() => {
      editMenuItem?.click();
      findByTestId(document.body, 'outliner-name-pl-1')?.dispatchEvent(
        new MouseEvent('dblclick', { bubbles: true }),
      );
    });
    expect(onEditConstructNode).toHaveBeenCalledTimes(2);
    expect(onEditConstructNode).toHaveBeenCalledWith('pl-1');
  });

  it('marks multi-selected viewport rows, shows count pill, clears when empty, and scrolls target into view', () => {
    const scrollSpy = vi.fn();
    Object.defineProperty(HTMLElement.prototype, 'scrollIntoView', {
      configurable: true,
      value: scrollSpy,
    });
    const secondBody: OutlinerRow = {
      id: 'body-2',
      name: 'Bracket Body',
      kind: 'body',
      depth: 2,
      visible: true,
      ownVisible: true,
      hiddenByParent: false,
      locked: false,
      parentId: 'comp-1',
      hasChildren: false,
      collapsed: false,
      canMoveUp: true,
      canMoveDown: false,
      canDuplicate: false,
      canDelete: true,
      canReparent: true,
      constraints: [],
    };
    const rows = [...SAMPLE_ROWS, secondBody];
    const props = makeProps({
      rows,
      selectedId: 'body-2',
      selectedIds: new Set(['body-1', 'body-2']),
      viewportSelectedIds: new Set(['body-1', 'body-2']),
      scrollToId: 'body-2',
      scrollVersion: 1,
    });
    renderPanel(props);

    expect(findByTestId(document.body, 'outliner-selection-count')?.textContent).toBe('2 selected');
    expect(findByTestId(document.body, 'outliner-row-body-1')?.getAttribute('data-selected')).toBe(
      'true',
    );
    expect(
      findByTestId(document.body, 'outliner-row-body-1')?.getAttribute('data-viewport-selected'),
    ).toBe('true');
    expect(findByTestId(document.body, 'outliner-row-body-2')?.getAttribute('data-selected')).toBe(
      'true',
    );
    expect(findByTestId(document.body, 'outliner-sel-dot-body-1')).not.toBeNull();
    expect(findByTestId(document.body, 'outliner-sel-dot-body-2')).not.toBeNull();
    expect(scrollSpy).toHaveBeenCalledTimes(1);

    act(() => {
      root?.render(
        <OutlinerPanel
          {...makeProps({
            rows,
            selectedId: null,
            selectedIds: new Set(),
            viewportSelectedIds: new Set(),
            scrollToId: null,
            scrollVersion: 1,
          })}
        />,
      );
    });
    expect(findByTestId(document.body, 'outliner-selection-count')).toBeNull();
    expect(findByTestId(document.body, 'outliner-row-body-1')?.getAttribute('data-selected')).toBe(
      'false',
    );
    expect(findByTestId(document.body, 'outliner-row-body-2')?.getAttribute('data-selected')).toBe(
      'false',
    );
  });
});
