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
    expect(props.onSelect).not.toHaveBeenCalled();
  });

  it('shows Add here menu action when canAddHere returns true and invokes onAddHere without clearing selection', () => {
    const onAddHere = vi.fn();
    const props = makeProps({
      menuId: 'comp-1',
      selectedId: 'body-1',
      canAddHere: (row) => row.id === 'comp-1',
      onAddHere,
    });
    renderPanel(props);
    const addHere = findByTestId(document.body, 'outliner-menu-add-here-comp-1');
    expect(addHere).not.toBeNull();
    expect(addHere?.textContent).toBe('Add here');
    act(() => {
      addHere?.click();
    });
    expect(onAddHere).toHaveBeenCalledWith('comp-1');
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

  it('places collapse chevron directly to the left of the name, aligns non-collapsible rows, and marks parametric active selection', () => {
    const onSelect = vi.fn();
    const onToggleCollapse = vi.fn();
    const paramRow: OutlinerRow = {
      id: 'param:inst-1',
      name: 'Parametric Enclosure',
      kind: 'parametric',
      depth: 1,
      visible: true,
      ownVisible: true,
      hiddenByParent: false,
      locked: false,
      parentId: 'comp-1',
      hasChildren: true,
      collapsed: true,
      isCombo: true,
      parametricInstanceId: 'inst-1',
      canMoveUp: false,
      canMoveDown: false,
      canDuplicate: false,
      canDelete: true,
      canReparent: false,
      constraints: [],
      statusTag: { text: '9 bodies', tone: 'muted' },
    };
    const baseLeaf = SAMPLE_ROWS[1];
    if (!baseLeaf) throw new Error('Expected sample leaf row');
    const leafRow: OutlinerRow = { ...baseLeaf, depth: 1 };
    const props = makeProps({
      rows: [paramRow, leafRow],
      selectedId: 'param:inst-1',
      selectedIds: new Set(['param:inst-1']),
      viewportSelectedIds: new Set(['param:inst-1']),
      onSelect,
      onToggleCollapse,
    });
    renderPanel(props);

    const rowEl = findByTestId(document.body, 'outliner-row-param:inst-1');
    expect(rowEl?.getAttribute('data-selected')).toBe('true');
    expect(rowEl?.getAttribute('data-viewport-selected')).toBe('true');
    expect(rowEl?.getAttribute('data-collapsed')).toBe('true');
    expect(rowEl?.classList.contains('is-selected')).toBe(true);
    expect(findByTestId(document.body, 'outliner-selection-count')?.textContent).toBe('1 selected');

    // Verify DOM order inside row: visibility -> icon/lock -> caret -> dot -> name.
    const children = Array.from(rowEl?.children ?? []);
    const visIdx = children.findIndex(
      (c) => c.getAttribute('data-testid') === 'outliner-vis-param:inst-1',
    );
    const caretIdx = children.findIndex(
      (c) => c.getAttribute('data-testid') === 'outliner-toggle-param:inst-1',
    );
    const nameIdx = children.findIndex(
      (c) => c.getAttribute('data-testid') === 'outliner-name-param:inst-1',
    );
    expect(visIdx).toBeGreaterThanOrEqual(0);
    expect(caretIdx).toBeGreaterThan(visIdx);
    expect(nameIdx).toBeGreaterThan(caretIdx);

    // Non-collapsible row keeps a matching empty caret placeholder directly left of name.
    const leafEl = findByTestId(document.body, `outliner-row-${leafRow.id}`);
    const leafChildren = Array.from(leafEl?.children ?? []);
    const emptyCaretIdx = leafChildren.findIndex((c) =>
      c.classList.contains('outliner-row__caret--empty'),
    );
    const leafNameIdx = leafChildren.findIndex(
      (c) => c.getAttribute('data-testid') === `outliner-name-${leafRow.id}`,
    );
    expect(emptyCaretIdx).toBeGreaterThan(0);
    expect(leafNameIdx).toBeGreaterThan(emptyCaretIdx);

    // Clicking chevron toggles collapse without triggering row selection.
    const caretBtn = findByTestId(document.body, 'outliner-toggle-param:inst-1');
    expect(caretBtn?.textContent).toBe('▸');
    act(() => {
      caretBtn?.click();
    });
    expect(onToggleCollapse).toHaveBeenCalledWith('param:inst-1');
    expect(onSelect).not.toHaveBeenCalled();
  });

  it('isolates eye toggle from selection & collapse and uses hasHidden for Show all', () => {
    const onSelect = vi.fn();
    const onToggleCollapse = vi.fn();
    const onToggleVisible = vi.fn();
    const props = makeProps({
      rows: [
        {
          ...SAMPLE_ROWS[0],
          hasChildren: true,
          collapsed: true,
        } as OutlinerRow,
      ],
      hasHidden: true,
      onSelect,
      onToggleCollapse,
      onToggleVisible,
    });
    renderPanel(props);

    const visBtn = findByTestId(document.body, 'outliner-vis-comp-1');
    act(() => {
      visBtn?.click();
    });
    expect(onToggleVisible).toHaveBeenCalledWith('comp-1');
    expect(onSelect).not.toHaveBeenCalled();
    expect(onToggleCollapse).not.toHaveBeenCalled();

    // Show all stays enabled via hasHidden prop even though the hidden node is collapsed out of rows.
    const showAll = findByTestId(document.body, 'outliner-show-all') as HTMLButtonElement | null;
    expect(showAll?.disabled).toBe(false);
  });

  it('forwards Ctrl/Shift modifiers, fires single onDoubleSelect on dblclick or touch double-tap, and marks Ghost tag', () => {
    const onSelect = vi.fn();
    const onDoubleSelect = vi.fn();
    const props = makeProps({
      rows: [
        { ...SAMPLE_ROWS[0], id: 'comp-1', name: 'Group 1' } as OutlinerRow,
        {
          ...SAMPLE_ROWS[1],
          id: 'body-hidden',
          name: 'Hidden Part',
          visible: false,
          ownVisible: false,
        } as OutlinerRow,
      ],
      selectedId: 'body-hidden',
      selectedIds: new Set(['body-hidden']),
      ghostOutlinedIds: new Set(['body-hidden']),
      onSelect,
      onDoubleSelect,
    });
    renderPanel(props);

    const hiddenRow = findByTestId(document.body, 'outliner-row-body-hidden');
    expect(hiddenRow?.getAttribute('data-ghost-outlined')).toBe('true');
    expect(hiddenRow?.textContent).toContain('Ghost');

    // Ctrl / Shift modifier click forwards { additive, range } modifiers to onSelect
    const groupNameBtn = findByTestId(document.body, 'outliner-name-comp-1') as HTMLButtonElement;
    act(() => {
      groupNameBtn.dispatchEvent(new MouseEvent('click', { bubbles: true, ctrlKey: true }));
    });
    expect(onSelect).toHaveBeenLastCalledWith('comp-1', { additive: true, range: false });

    // Mouse double-click calls onDoubleSelect once with modifiers
    act(() => {
      groupNameBtn.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
    });
    expect(onDoubleSelect).toHaveBeenCalledTimes(1);
    expect(onDoubleSelect).toHaveBeenLastCalledWith('comp-1', {
      additive: false,
      range: false,
    });

    // Rapid double-tap (two clicks inside DOUBLE_TAP_MS) fires onDoubleSelect once even without dblclick
    vi.useFakeTimers();
    try {
      vi.setSystemTime(10_000);
      onDoubleSelect.mockClear();
      const hiddenNameBtn = findByTestId(
        document.body,
        'outliner-name-body-hidden',
      ) as HTMLButtonElement;
      act(() => {
        hiddenNameBtn.click();
        vi.advanceTimersByTime(120);
        hiddenNameBtn.click();
      });
      expect(onDoubleSelect).toHaveBeenCalledTimes(1);
      expect(onDoubleSelect).toHaveBeenLastCalledWith('body-hidden', {
        additive: false,
        range: false,
      });

      // Trailing native dblclick inside 150 ms dedupe window does not fire twice
      act(() => {
        hiddenNameBtn.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
      });
      expect(onDoubleSelect).toHaveBeenCalledTimes(1);
    } finally {
      vi.useRealTimers();
    }
  });

  it('shows Edit feature... in the row menu for editable body and boolean combo rows', () => {
    const onEditFeature = vi.fn();
    renderPanel(
      makeProps({
        menuId: 'body-bridge',
        onEditFeature,
        rows: [
          ...SAMPLE_ROWS,
          {
            ...SAMPLE_ROWS[1],
            id: 'body-bridge',
            name: 'Bridge 1',
            sourceFeatureId: 'bridge-feat-1',
            editableFeatureId: 'bridge-feat-1',
          } as OutlinerRow,
        ],
      }),
    );
    const editBtn = findByTestId(
      document.body,
      'outliner-edit-feature-body-bridge',
    ) as HTMLButtonElement;
    expect(editBtn.disabled).toBe(false);
    act(() => {
      editBtn.click();
    });
    expect(onEditFeature).toHaveBeenCalledWith('bridge-feat-1');
  });

  it('exposes ARIA tree roles and supports Arrow/Home/End/ArrowLeft/ArrowRight keyboard navigation', () => {
    const onSelect = vi.fn();
    const onToggleCollapse = vi.fn();
    renderPanel(makeProps({ selectedId: 'comp-1', onSelect, onToggleCollapse }));

    const tree = findByTestId(document.body, 'outliner-list');
    const panel = findByTestId(document.body, 'outliner-panel');
    const compRow = findByTestId(document.body, 'outliner-row-comp-1');
    const bodyRow = findByTestId(document.body, 'outliner-row-body-1');
    if (!tree || !panel || !compRow || !bodyRow) {
      throw new Error('Expected outliner tree and rows to render');
    }
    expect(tree.getAttribute('role')).toBe('tree');
    expect(tree.getAttribute('aria-activedescendant')).toBe('outliner-row-comp-1');
    expect(compRow.getAttribute('role')).toBe('treeitem');
    expect(compRow.getAttribute('aria-level')).toBe('2');
    expect(compRow.getAttribute('aria-expanded')).toBe('true');
    expect(bodyRow.getAttribute('role')).toBe('treeitem');
    expect(bodyRow.getAttribute('aria-level')).toBe('3');
    expect(bodyRow.getAttribute('aria-expanded')).toBeNull();

    act(() => {
      panel.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
    });
    expect(onSelect).toHaveBeenLastCalledWith('body-1');

    act(() => {
      panel.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true }));
    });
    expect(onToggleCollapse).toHaveBeenCalledWith('comp-1');

    act(() => {
      panel.dispatchEvent(new KeyboardEvent('keydown', { key: 'End', bubbles: true }));
      panel.dispatchEvent(new KeyboardEvent('keydown', { key: 'Home', bubbles: true }));
    });
    expect(onSelect).toHaveBeenNthCalledWith(2, 'body-1');
    expect(onSelect).toHaveBeenNthCalledWith(3, 'comp-1');
  });

  it('keeps a docked Outliner open when clicking inside boolean-panel or rail-part-boolean', () => {
    const onClose = vi.fn();
    renderPanel(makeProps({ docked: true, onClose }));

    const boolPanel = document.createElement('section');
    boolPanel.setAttribute('data-testid', 'boolean-panel');
    const boolButton = document.createElement('button');
    boolPanel.appendChild(boolButton);

    const railBoolBtn = document.createElement('button');
    railBoolBtn.setAttribute('data-testid', 'rail-part-boolean');

    const outsideOther = document.createElement('div');
    document.body.appendChild(boolPanel);
    document.body.appendChild(railBoolBtn);
    document.body.appendChild(outsideOther);

    try {
      act(() => {
        boolButton.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
        railBoolBtn.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
      });
      expect(onClose).not.toHaveBeenCalled();

      act(() => {
        outsideOther.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
      });
      expect(onClose).toHaveBeenCalledTimes(1);
    } finally {
      boolPanel.remove();
      railBoolBtn.remove();
      outsideOther.remove();
    }
  });
});
