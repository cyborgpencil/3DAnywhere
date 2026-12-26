import {
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent,
  type ReactElement,
} from 'react';
import type { NodeId } from '@3da/core';
import type { OutlinerFilter, OutlinerRow } from './types';
import { UiIcon } from '../components/Icons';
import { useDialogAutoFocus, useOutsideClickClose } from '../popups/dialogHooks';
import { OutlinerRowView } from './OutlinerRowView';
import { resolveOutlinerKeyAction } from './outlinerKeyboardNav';
import { createOutlinerTapTracker, type OutlinerTapTracker } from './outlinerTapTracker';
import './outliner.css';

const FILTER_OPTIONS: readonly { readonly id: OutlinerFilter; readonly label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'bodies', label: 'Bodies' },
  { id: 'sketches', label: 'Sketches' },
  { id: 'construct', label: 'Construct' },
  { id: 'hidden', label: 'Hidden' },
];

export type OutlinerSelectModifiers = {
  readonly additive?: boolean | undefined;
  readonly range?: boolean | undefined;
};

export type OutlinerPanelProps = {
  readonly rows: readonly OutlinerRow[];
  readonly hasHidden?: boolean | undefined;
  readonly selectedId: NodeId | null;
  readonly selectedIds?: ReadonlySet<NodeId> | undefined;
  readonly viewportSelectedIds?: ReadonlySet<NodeId> | undefined;
  readonly ghostOutlinedIds?: ReadonlySet<NodeId> | undefined;
  readonly scrollToId?: NodeId | null | undefined;
  readonly scrollVersion?: number | undefined;
  readonly search: string;
  readonly filter?: OutlinerFilter | undefined;
  readonly docked: boolean;
  readonly floatLeft: number;
  readonly floatTop: number;
  readonly renamingId: NodeId | null;
  readonly renameValue: string;
  readonly menuId: NodeId | null;
  readonly onSearch: (value: string) => void;
  readonly onFilter?: ((filter: OutlinerFilter) => void) | undefined;
  readonly onToggleCollapse?: ((id: NodeId) => void) | undefined;
  readonly onCancelRename?: (() => void) | undefined;
  readonly onReorder?:
    ((draggedId: NodeId, targetId: NodeId, position: 'before' | 'after') => void) | undefined;
  readonly onSelect: (id: NodeId, modifiers?: OutlinerSelectModifiers) => void;
  readonly onDoubleSelect?: ((id: NodeId, modifiers?: OutlinerSelectModifiers) => void) | undefined;
  readonly onToggleVisible: (id: NodeId) => void;
  readonly onToggleLock: (id: NodeId) => void;
  readonly onToggleMenu: (id: NodeId | null) => void;
  readonly onIsolate: (id: NodeId) => void;
  readonly onStartRename: (id: NodeId, name: string) => void;
  readonly onRenameValue: (value: string) => void;
  readonly onCommitRename: () => void;
  readonly onDuplicate: (id: NodeId) => void;
  readonly onDelete: (id: NodeId) => void;
  readonly onMove: (id: NodeId, direction: -1 | 1) => void;
  readonly onDeleteConstraint: (sketchId: NodeId, constraintId: NodeId) => void;
  readonly onAddFolder: () => void;
  readonly onAddComponent: () => void;
  readonly onOpenNewComponent?: ((parentId: NodeId) => void) | undefined;
  readonly onActivateComponent?: ((componentId: NodeId) => void) | undefined;
  readonly onReparent?: ((nodeId: NodeId, newParentId: NodeId) => void) | undefined;
  readonly onOpenAddPlane?: (() => void) | undefined;
  readonly onOpenAddAxis?: (() => void) | undefined;
  readonly onOpenAddPoint?: (() => void) | undefined;
  readonly onShowAll: () => void;
  readonly onEditSketch?: ((id: NodeId) => void) | undefined;
  readonly onEditFeature?: ((featureId: NodeId) => void) | undefined;
  readonly onChangeSketchPlane?: ((id: NodeId) => void) | undefined;
  readonly onEditConstructNode?: ((id: NodeId) => void) | undefined;
  readonly canAddHere?: ((row: OutlinerRow) => boolean) | undefined;
  readonly onAddHere?: ((id: NodeId) => void) | undefined;
  readonly onOpenDrawLayers?: (() => void) | undefined;
  readonly onOpenDrawDocument?: (() => void) | undefined;
  readonly onClose: () => void;
  readonly onToggleDock: () => void;
  readonly onHeaderPointerDown: (event: PointerEvent<HTMLDivElement>) => void;
};

function OutlinerConstructMenu(props: {
  readonly constructOpen: boolean;
  readonly onToggleConstruct: () => void;
  readonly onCloseConstruct: () => void;
  readonly onOpenAddPlane?: (() => void) | undefined;
  readonly onOpenAddAxis?: (() => void) | undefined;
  readonly onOpenAddPoint?: (() => void) | undefined;
}): ReactElement {
  return (
    <div className="outliner-construct-slot">
      <button
        type="button"
        data-testid="outliner-construct"
        aria-expanded={props.constructOpen}
        onClick={props.onToggleConstruct}
      >
        Construct ▾
      </button>
      {props.constructOpen ? (
        <div className="outliner-construct-menu" role="menu" data-testid="outliner-construct-menu">
          {props.onOpenAddPlane ? (
            <button
              type="button"
              role="menuitem"
              data-testid="outliner-add-plane"
              onClick={() => {
                props.onCloseConstruct();
                props.onOpenAddPlane?.();
              }}
            >
              Add plane…
            </button>
          ) : null}
          {props.onOpenAddAxis ? (
            <button
              type="button"
              role="menuitem"
              data-testid="outliner-add-axis"
              onClick={() => {
                props.onCloseConstruct();
                props.onOpenAddAxis?.();
              }}
            >
              Add axis…
            </button>
          ) : null}
          {props.onOpenAddPoint ? (
            <button
              type="button"
              role="menuitem"
              data-testid="outliner-add-point"
              onClick={() => {
                props.onCloseConstruct();
                props.onOpenAddPoint?.();
              }}
            >
              Add point…
            </button>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

function OutlinerToolbar(
  props: OutlinerPanelProps & {
    readonly hasHidden: boolean;
    readonly constructOpen: boolean;
    readonly onToggleConstruct: () => void;
    readonly onCloseConstruct: () => void;
  },
): ReactElement {
  const hasConstruct = Boolean(props.onOpenAddPlane || props.onOpenAddAxis || props.onOpenAddPoint);
  return (
    <div className="outliner-toolbar">
      <button type="button" data-testid="outliner-add-folder" onClick={props.onAddFolder}>
        Folder
      </button>
      <button type="button" data-testid="outliner-add-component" onClick={props.onAddComponent}>
        Component
      </button>
      {hasConstruct ? (
        <OutlinerConstructMenu
          constructOpen={props.constructOpen}
          onToggleConstruct={props.onToggleConstruct}
          onCloseConstruct={props.onCloseConstruct}
          onOpenAddPlane={props.onOpenAddPlane}
          onOpenAddAxis={props.onOpenAddAxis}
          onOpenAddPoint={props.onOpenAddPoint}
        />
      ) : null}
      <button
        type="button"
        data-testid="outliner-show-all"
        data-tooltip={props.hasHidden ? 'Show all hidden items' : 'All items are visible'}
        disabled={!props.hasHidden}
        onClick={props.onShowAll}
      >
        Show all
      </button>
      {props.onOpenDrawLayers ? (
        <button
          type="button"
          data-testid="outliner-draw-layers-btn"
          data-tooltip="Manage 2D layers"
          onClick={props.onOpenDrawLayers}
        >
          2D Layers
        </button>
      ) : null}
      {props.onOpenDrawDocument ? (
        <button
          type="button"
          data-testid="outliner-draw-doc-btn"
          data-tooltip="SVG Document settings"
          onClick={props.onOpenDrawDocument}
        >
          Document
        </button>
      ) : null}
    </div>
  );
}

function OutlinerPanelHeader(props: {
  readonly docked: boolean;
  readonly selectedCount: number;
  readonly onHeaderPointerDown: OutlinerPanelProps['onHeaderPointerDown'];
  readonly onToggleDock: () => void;
  readonly onClose: () => void;
}): ReactElement {
  return (
    <div
      className="outliner-header"
      onPointerDown={props.onHeaderPointerDown}
      data-testid="outliner-header"
    >
      <div className="outliner-header__title">Outliner</div>
      {props.selectedCount > 0 ? (
        <span className="outliner-header__sel-count" data-testid="outliner-selection-count">
          {props.selectedCount} selected
        </span>
      ) : null}
      <button
        type="button"
        data-testid="outliner-dock"
        data-tooltip={props.docked ? 'Undock Outliner' : 'Dock Outliner'}
        onPointerDown={(event) => {
          event.stopPropagation();
        }}
        onClick={props.onToggleDock}
        aria-label="Dock or undock"
      >
        <UiIcon name="dock" size={14} />
      </button>
      <button
        type="button"
        data-testid="outliner-close"
        data-tooltip="Close Outliner (Esc)"
        onPointerDown={(event) => {
          event.preventDefault();
          event.stopPropagation();
        }}
        onClick={props.onClose}
        aria-label="Close Outliner"
      >
        <UiIcon name="x" size={14} />
      </button>
    </div>
  );
}

function handlePanelKeyDown(
  event: ReactKeyboardEvent<HTMLElement>,
  props: OutlinerPanelProps,
): void {
  if (props.renamingId !== null || props.menuId !== null) return;
  const tag = (event.target as HTMLElement | null)?.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA') return;
  const action = resolveOutlinerKeyAction(event.key, props.rows, props.selectedId);
  if (!action) return;
  event.preventDefault();
  if (action.kind === 'select') {
    props.onSelect(action.id);
  } else if (action.kind === 'toggle-collapse') {
    props.onToggleCollapse?.(action.id);
  } else if (action.kind === 'rename') {
    props.onStartRename(action.id, action.name);
  } else {
    props.onDelete(action.id);
  }
}

function OutlinerSearchAndFilters(props: {
  readonly search: string;
  readonly activeFilter: OutlinerFilter;
  readonly onSearch: (value: string) => void;
  readonly onFilter?: ((filter: OutlinerFilter) => void) | undefined;
}): ReactElement {
  return (
    <>
      <div className="outliner-search">
        <UiIcon name="search" size={13} />
        <input
          data-testid="outliner-search"
          value={props.search}
          placeholder="Search"
          onChange={(event) => {
            props.onSearch(event.target.value);
          }}
        />
        {props.search.length > 0 ? (
          <button
            type="button"
            className="outliner-search__clear"
            data-testid="outliner-search-clear"
            aria-label="Clear search"
            onClick={() => {
              props.onSearch('');
            }}
          >
            <UiIcon name="x" size={11} />
          </button>
        ) : null}
      </div>
      {props.onFilter ? (
        <div className="outliner-filters" role="group" aria-label="Filter items">
          {FILTER_OPTIONS.map((item) => (
            <button
              key={item.id}
              type="button"
              className={`outliner-filter${props.activeFilter === item.id ? ' is-active' : ''}`}
              data-testid={`outliner-filter-${item.id}`}
              aria-pressed={props.activeFilter === item.id}
              onClick={() => {
                props.onFilter?.(item.id);
              }}
            >
              {item.label}
            </button>
          ))}
        </div>
      ) : null}
    </>
  );
}

const OUTSIDE_CLOSE_EXCEPTIONS = [
  'rail-pull-right',
  // Blueprints sheet: its rail and sheet keep the Outliner open so models can be held into boxes.
  'rail-blueprint-new',
  'rail-blueprint-add-box',
  'blueprint-sheet',
  'rail-part-boolean',
  'boolean-panel',
  'rail-undo',
  'rail-redo',
  'features-open-outliner',
  'new-component-card',
  'image-remove-dialog',
  'model-select-layer',
  'model-selection-bar',
  'draw-layers-panel',
  'outliner-draw-layers-btn',
  'outliner-open-draw-layers',
  'draw-document-panel',
  'outliner-draw-doc-btn',
] as const;

function OutlinerListSection(props: {
  readonly panel: OutlinerPanelProps;
  readonly activeFilter: OutlinerFilter;
}): ReactElement {
  const { panel, activeFilter } = props;
  const tapTrackerRef = useRef<OutlinerTapTracker>(createOutlinerTapTracker());
  const filtering = panel.search.trim().length > 0 || activeFilter !== 'all';
  const showEmpty =
    panel.rows.length === 0 || (filtering && !panel.rows.some((row) => row.kind !== 'assembly'));
  const activeDescendantId =
    panel.selectedId !== null && panel.rows.some((row) => row.id === panel.selectedId)
      ? `outliner-row-${panel.selectedId}`
      : undefined;
  return (
    <div
      className="outliner-list"
      data-testid="outliner-list"
      role="tree"
      aria-label="Model tree — keyboard path for 3D scene"
      aria-activedescendant={activeDescendantId}
    >
      {panel.rows.map((row) => (
        <OutlinerRowView key={row.id} row={row} panel={panel} tapTrackerRef={tapTrackerRef} />
      ))}
      {showEmpty ? (
        <div className="outliner-empty" data-testid="outliner-empty">
          <span>No matching items</span>
          {filtering ? (
            <button
              type="button"
              className="outliner-empty__clear"
              data-testid="outliner-clear-filter"
              onClick={() => {
                panel.onSearch('');
                panel.onFilter?.('all');
              }}
            >
              Clear filter
            </button>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

/** Dockable Outliner tree for assemblies, components, sketches, and bodies. */
export function OutlinerPanel(props: OutlinerPanelProps): ReactElement {
  const panelRef = useRef<HTMLElement>(null);
  const [constructOpen, setConstructOpen] = useState(false);
  const activeFilter: OutlinerFilter = props.filter ?? 'all';
  useDialogAutoFocus(panelRef, {
    onEscape: props.menuId === null && props.renamingId === null ? props.onClose : undefined,
  });
  useOutsideClickClose(
    panelRef,
    props.docked && props.renamingId === null && props.menuId === null,
    props.onClose,
    OUTSIDE_CLOSE_EXCEPTIONS,
  );
  const style = props.docked ? undefined : { left: props.floatLeft, top: props.floatTop };
  const hasHidden =
    props.hasHidden ?? props.rows.some((row) => !row.visible || row.ownVisible === false);
  const selectedCount = props.selectedIds
    ? props.selectedIds.size
    : props.selectedId !== null
      ? 1
      : 0;
  return (
    <section
      ref={panelRef}
      tabIndex={-1}
      className={`outliner-panel${props.docked ? '' : ' outliner-panel--floating'}`}
      style={style}
      data-testid="outliner-panel"
      data-docked={props.docked ? 'true' : 'false'}
      aria-label="Outliner"
      onKeyDown={(event) => {
        handlePanelKeyDown(event, props);
      }}
    >
      <OutlinerPanelHeader
        docked={props.docked}
        selectedCount={selectedCount}
        onHeaderPointerDown={props.onHeaderPointerDown}
        onToggleDock={props.onToggleDock}
        onClose={props.onClose}
      />
      <OutlinerToolbar
        {...props}
        hasHidden={hasHidden}
        constructOpen={constructOpen}
        onToggleConstruct={() => {
          setConstructOpen((open) => !open);
        }}
        onCloseConstruct={() => {
          setConstructOpen(false);
        }}
      />
      <OutlinerSearchAndFilters
        search={props.search}
        activeFilter={activeFilter}
        onSearch={props.onSearch}
        onFilter={props.onFilter}
      />
      <OutlinerListSection panel={props} activeFilter={activeFilter} />
    </section>
  );
}
